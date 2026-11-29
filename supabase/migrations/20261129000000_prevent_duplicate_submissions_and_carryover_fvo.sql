-- Prevent duplicate active location submissions and carry verified field checks over safe resubmissions.
BEGIN;
CREATE OR REPLACE FUNCTION public.submit_property_from_draft(p_operation_id uuid, p_draft_id uuid, p_expected_revision bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_owner uuid := auth.uid();
  v_draft public.property_drafts%ROWTYPE;
  v_previous public.property_submissions%ROWTYPE;
  v_active_sub public.property_submissions%ROWTYPE;
  v_existing_prop public.properties%ROWTYPE;
  v_property uuid;
  v_p jsonb;
  v_u jsonb;
  v_units jsonb;
  v_unit_elem jsonb;
  v_media jsonb;
  v_has_units boolean;
  v_location_unchanged boolean;
  v_carry_fvo boolean;
BEGIN
  IF v_owner IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_owner AND p.role = 'landlord' AND NOT p.is_suspended) THEN
    RAISE EXCEPTION 'active landlord required' USING ERRCODE = '42501';
  END IF;
  IF p_operation_id IS NULL OR p_draft_id IS NULL OR p_expected_revision IS NULL OR p_expected_revision < 1 THEN
    RAISE EXCEPTION 'invalid submission' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('property-submission-owner:' || v_owner::text, 0));
  SELECT * INTO v_previous FROM public.property_submissions WHERE owner_id = v_owner AND operation_id = p_operation_id;
  IF FOUND THEN
    IF v_previous.draft_id IS DISTINCT FROM p_draft_id OR v_previous.expected_revision IS DISTINCT FROM p_expected_revision THEN
      RAISE EXCEPTION 'operation already used for different submission' USING ERRCODE = '23505';
    END IF;
    RETURN pg_catalog.jsonb_build_object('property_id', v_previous.property_id, 'status', 'pending');
  END IF;
  IF EXISTS (SELECT 1 FROM public.property_submissions WHERE draft_id = p_draft_id AND expected_revision = p_expected_revision AND owner_id = v_owner) THEN
    RAISE EXCEPTION 'this draft revision was already submitted' USING ERRCODE = '23505';
  END IF;
  SELECT * INTO v_draft FROM public.property_drafts WHERE id = p_draft_id AND owner_id = v_owner AND revision = p_expected_revision FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'draft changed or unavailable' USING ERRCODE = '40001'; END IF;
  v_p := v_draft.payload->'property';
  v_u := v_draft.payload->'unit';
  v_units := v_draft.payload->'units';
  v_has_units := (v_units IS NOT NULL AND pg_catalog.jsonb_typeof(v_units) = 'array' AND pg_catalog.jsonb_array_length(v_units) > 0);
  IF pg_catalog.jsonb_typeof(v_p) <> 'object' OR pg_catalog.jsonb_typeof(v_u) <> 'object'
    OR v_p->>'title' IS NULL OR length(btrim(v_p->>'title')) = 0
    OR v_p->>'description' IS NULL OR length(btrim(v_p->>'description')) < 20
    OR v_p->>'property_type' IS NULL OR v_p->>'property_type' NOT IN ('apartment','condominium','house','townhouse','commercial','boarding_house')
    OR v_p->>'street_address' IS NULL OR length(btrim(v_p->>'street_address')) = 0
    OR v_p->>'barangay' IS NULL OR length(btrim(v_p->>'barangay')) = 0
    OR v_p->>'city' IS NULL OR length(btrim(v_p->>'city')) = 0
    OR v_p->'latitude' IS NULL OR v_p->'longitude' IS NULL
    OR v_u->>'rental_type' NOT IN ('entire_place','private_room','shared_room','bedspace')
    OR v_u->'monthly_rent' IS NULL OR (v_u->>'monthly_rent')::numeric <= 0
    OR v_p->>'permit_applicability' IS NULL OR v_p->>'permit_applicability' NOT IN ('required','not_required')
    OR (v_p->>'permit_applicability' = 'required' AND NOT EXISTS (SELECT 1 FROM public.property_draft_media m JOIN storage.objects o ON o.bucket_id = 'property-draft-media' AND o.name = m.object_path WHERE m.draft_id = p_draft_id AND m.kind = 'permit' AND m.confirmed))
    OR (v_p->>'permit_applicability' = 'not_required' AND v_p->>'permit_not_required_confirmed' IS DISTINCT FROM 'true') THEN
    RAISE EXCEPTION 'invalid draft payload' USING ERRCODE = '22023';
  END IF;

  IF v_has_units THEN
    FOR v_unit_elem IN SELECT * FROM pg_catalog.jsonb_array_elements(v_units) LOOP
      IF NULLIF(btrim(COALESCE(v_unit_elem->>'unit_number','')), '') IS NULL
         OR COALESCE(v_unit_elem->>'rental_type','') NOT IN ('entire_place','private_room','shared_room','bedspace')
         OR v_unit_elem->>'monthly_rent' IS NULL OR (v_unit_elem->>'monthly_rent')::numeric <= 0 THEN
        RAISE EXCEPTION 'invalid multi-unit entry' USING ERRCODE = '22023';
      END IF;
    END LOOP;
  END IF;

  SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'operation_id', m.operation_id, 'kind', m.kind, 'content_type', m.content_type,
    'size_bytes', m.size_bytes, 'content_sha256', m.content_sha256, 'object_path', m.object_path
  ) ORDER BY m.created_at) INTO v_media
    FROM public.property_draft_media m WHERE m.draft_id = p_draft_id AND m.confirmed AND m.released_at IS NULL;

  SELECT * INTO v_active_sub FROM public.property_submissions
    WHERE owner_id = v_owner AND draft_id = p_draft_id AND superseded_by IS NULL
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    SELECT * INTO v_existing_prop FROM public.properties
      WHERE id = v_active_sub.property_id AND landlord_id = v_owner FOR UPDATE;
    IF NOT FOUND OR v_existing_prop.status NOT IN ('pending', 'rejected', 'approved') THEN
      RAISE EXCEPTION 'property cannot be updated in its current review status' USING ERRCODE = '40001';
    END IF;
    v_location_unchanged := v_existing_prop.status = 'approved'
      OR (
        v_existing_prop.status = 'rejected'
        AND lower(btrim(v_existing_prop.street_address)) = lower(btrim(v_p->>'street_address'))
        AND extensions.ST_DWithin(
          v_existing_prop.coordinates::extensions.geography,
          extensions.ST_SetSRID(extensions.ST_MakePoint((v_p->>'longitude')::numeric, (v_p->>'latitude')::numeric), 4326)::extensions.geography,
          20
        )
      );
    v_carry_fvo := v_location_unchanged
      AND v_active_sub.field_verification_status = 'verified'
      AND v_draft.payload = v_active_sub.snapshot_payload
      AND COALESCE(v_media, '[]'::jsonb) = COALESCE(v_active_sub.snapshot_media, '[]'::jsonb);

    IF v_existing_prop.status IN ('pending', 'rejected') THEN
      v_property := v_active_sub.property_id;
      UPDATE public.properties
        SET title = v_p->>'title', description = v_p->>'description', property_type = v_p->>'property_type',
            street_address = v_p->>'street_address', barangay = v_p->>'barangay', city = v_p->>'city',
            coordinates = extensions.ST_SetSRID(extensions.ST_MakePoint((v_p->>'longitude')::numeric, (v_p->>'latitude')::numeric), 4326),
            status = 'pending', moderation_note = NULL, approved_by = NULL, approved_at = NULL
        WHERE id = v_property AND landlord_id = v_owner;

      IF v_has_units THEN
        DELETE FROM public.rental_units u
          WHERE u.property_id = v_property
            AND NOT EXISTS (SELECT 1 FROM public.rental_agreements a WHERE a.unit_id = u.id);
        UPDATE public.rental_units
          SET is_retired = true, is_available = false, updated_at = pg_catalog.now()
          WHERE property_id = v_property AND NOT is_retired;

        INSERT INTO public.rental_units(property_id, unit_number, rental_type, monthly_rent, max_occupants, floor_area_sqm, bedrooms, bathrooms, furnished_status, is_retired)
        SELECT
          v_property,
          btrim(u.elem->>'unit_number'),
          u.elem->>'rental_type',
          (u.elem->>'monthly_rent')::numeric,
          GREATEST(1, COALESCE(NULLIF(u.elem->>'max_occupants','')::integer, 1)),
          CASE WHEN (v_u->>'floor_area_sqm') IS NOT NULL AND (v_u->>'floor_area_sqm') <> '' THEN (v_u->>'floor_area_sqm')::numeric ELSE NULL END,
          CASE WHEN (v_u->>'bedrooms') IS NOT NULL AND (v_u->>'bedrooms') <> '' THEN (v_u->>'bedrooms')::integer ELSE 1 END,
          CASE WHEN (v_u->>'bathrooms') IS NOT NULL AND (v_u->>'bathrooms') <> '' THEN (v_u->>'bathrooms')::numeric ELSE 1 END,
          CASE
            WHEN (v_u->>'furnished_status') = 'furnished' THEN 'fully_furnished'
            WHEN (v_u->>'furnished_status') IN ('unfurnished', 'semi_furnished', 'fully_furnished') THEN (v_u->>'furnished_status')
            ELSE 'unfurnished'
          END,
          false
        FROM pg_catalog.jsonb_array_elements(v_units) WITH ORDINALITY AS u(elem, ord)
        ORDER BY u.ord;
      ELSE
        UPDATE public.rental_units
          SET rental_type = v_u->>'rental_type',
              monthly_rent = (v_u->>'monthly_rent')::numeric,
              max_occupants = GREATEST(1, COALESCE(NULLIF(v_u->>'max_occupants','')::integer, 1)),
              floor_area_sqm = CASE WHEN (v_u->>'floor_area_sqm') IS NOT NULL AND (v_u->>'floor_area_sqm') <> '' THEN (v_u->>'floor_area_sqm')::numeric ELSE floor_area_sqm END,
              bedrooms = CASE WHEN (v_u->>'bedrooms') IS NOT NULL AND (v_u->>'bedrooms') <> '' THEN (v_u->>'bedrooms')::integer ELSE bedrooms END,
              bathrooms = CASE WHEN (v_u->>'bathrooms') IS NOT NULL AND (v_u->>'bathrooms') <> '' THEN (v_u->>'bathrooms')::numeric ELSE bathrooms END,
              furnished_status = CASE
                WHEN (v_u->>'furnished_status') = 'furnished' THEN 'fully_furnished'
                WHEN (v_u->>'furnished_status') IN ('unfurnished', 'semi_furnished', 'fully_furnished') THEN (v_u->>'furnished_status')
                ELSE furnished_status
              END,
              is_retired = false
          WHERE id = (SELECT u.id FROM public.rental_units u WHERE u.property_id = v_property ORDER BY u.is_retired ASC, u.created_at ASC, u.id ASC LIMIT 1);
      END IF;

      INSERT INTO public.property_submissions(owner_id, operation_id, draft_id, expected_revision, property_id, snapshot_payload, snapshot_media, review_status, field_verification_status, field_verified_by, field_verified_at, field_verification_method, field_verification_notes, field_verification_proof, field_verification_proxy_name, field_verification_proxy_relationship)
      VALUES (v_owner, p_operation_id, p_draft_id, p_expected_revision, v_property, v_draft.payload, COALESCE(v_media, '[]'::jsonb), 'pending',
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verification_status ELSE 'pending_verification' END,
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verified_by END,
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verified_at END,
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verification_method END,
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verification_notes END,
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verification_proof ELSE '[]'::jsonb END,
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verification_proxy_name END,
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verification_proxy_relationship END);
      UPDATE public.property_submissions SET superseded_by = p_operation_id
        WHERE owner_id = v_owner AND property_id = v_property AND operation_id <> p_operation_id AND superseded_by IS NULL;
    ELSIF v_existing_prop.status = 'approved' THEN
      v_draft.payload := pg_catalog.jsonb_set(v_draft.payload, '{property}', v_p || pg_catalog.jsonb_build_object(
        'street_address', v_existing_prop.street_address, 'barangay', v_existing_prop.barangay, 'city', v_existing_prop.city,
        'latitude', v_existing_prop.latitude, 'longitude', v_existing_prop.longitude));
      v_property := v_active_sub.property_id;
      INSERT INTO public.property_submissions(owner_id, operation_id, draft_id, expected_revision, property_id, snapshot_payload, snapshot_media, review_status, field_verification_status, field_verified_by, field_verified_at, field_verification_method, field_verification_notes, field_verification_proof, field_verification_proxy_name, field_verification_proxy_relationship)
      VALUES (v_owner, p_operation_id, p_draft_id, p_expected_revision, v_property, v_draft.payload, COALESCE(v_media, '[]'::jsonb), 'pending',
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verification_status ELSE 'pending_verification' END,
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verified_by END,
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verified_at END,
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verification_method END,
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verification_notes END,
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verification_proof ELSE '[]'::jsonb END,
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verification_proxy_name END,
        CASE WHEN v_carry_fvo THEN v_active_sub.field_verification_proxy_relationship END);
      UPDATE public.property_submissions SET superseded_by = p_operation_id
        WHERE owner_id = v_owner AND property_id = v_property AND operation_id <> p_operation_id AND superseded_by IS NULL;
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM public.properties p
      WHERE p.landlord_id = v_owner
        AND p.status IN ('pending', 'approved')
        AND lower(btrim(p.property_type)) = lower(btrim(v_p->>'property_type'))
        AND extensions.ST_DWithin(
          p.coordinates::extensions.geography,
          extensions.ST_SetSRID(extensions.ST_MakePoint((v_p->>'longitude')::numeric, (v_p->>'latitude')::numeric), 4326)::extensions.geography,
          20
        )
    ) THEN
      RAISE EXCEPTION 'duplicate active property at this location' USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.properties(landlord_id, title, description, property_type, street_address, barangay, city, coordinates)
    VALUES (v_owner, v_p->>'title', v_p->>'description', v_p->>'property_type', v_p->>'street_address', v_p->>'barangay', v_p->>'city',
      extensions.ST_SetSRID(extensions.ST_MakePoint((v_p->>'longitude')::numeric, (v_p->>'latitude')::numeric), 4326))
    RETURNING id INTO v_property;

    IF v_has_units THEN
      INSERT INTO public.rental_units(property_id, unit_number, rental_type, monthly_rent, max_occupants, floor_area_sqm, bedrooms, bathrooms, furnished_status)
      SELECT
        v_property,
        btrim(u.elem->>'unit_number'),
        u.elem->>'rental_type',
        (u.elem->>'monthly_rent')::numeric,
        GREATEST(1, COALESCE(NULLIF(u.elem->>'max_occupants','')::integer, 1)),
        CASE WHEN (v_u->>'floor_area_sqm') IS NOT NULL AND (v_u->>'floor_area_sqm') <> '' THEN (v_u->>'floor_area_sqm')::numeric ELSE NULL END,
        CASE WHEN (v_u->>'bedrooms') IS NOT NULL AND (v_u->>'bedrooms') <> '' THEN (v_u->>'bedrooms')::integer ELSE 1 END,
        CASE WHEN (v_u->>'bathrooms') IS NOT NULL AND (v_u->>'bathrooms') <> '' THEN (v_u->>'bathrooms')::numeric ELSE 1 END,
        CASE
          WHEN (v_u->>'furnished_status') = 'furnished' THEN 'fully_furnished'
          WHEN (v_u->>'furnished_status') IN ('unfurnished', 'semi_furnished', 'fully_furnished') THEN (v_u->>'furnished_status')
          ELSE 'unfurnished'
        END
      FROM pg_catalog.jsonb_array_elements(v_units) WITH ORDINALITY AS u(elem, ord)
      ORDER BY u.ord;
    ELSE
      INSERT INTO public.rental_units(property_id, rental_type, monthly_rent, max_occupants, floor_area_sqm, bedrooms, bathrooms, furnished_status)
      VALUES (
        v_property,
        v_u->>'rental_type',
        (v_u->>'monthly_rent')::numeric,
        GREATEST(1, COALESCE(NULLIF(v_u->>'max_occupants','')::integer, 1)),
        CASE WHEN (v_u->>'floor_area_sqm') IS NOT NULL AND (v_u->>'floor_area_sqm') <> '' THEN (v_u->>'floor_area_sqm')::numeric ELSE NULL END,
        CASE WHEN (v_u->>'bedrooms') IS NOT NULL AND (v_u->>'bedrooms') <> '' THEN (v_u->>'bedrooms')::integer ELSE 1 END,
        CASE WHEN (v_u->>'bathrooms') IS NOT NULL AND (v_u->>'bathrooms') <> '' THEN (v_u->>'bathrooms')::numeric ELSE 1 END,
        CASE
          WHEN (v_u->>'furnished_status') = 'furnished' THEN 'fully_furnished'
          WHEN (v_u->>'furnished_status') IN ('unfurnished', 'semi_furnished', 'fully_furnished') THEN (v_u->>'furnished_status')
          ELSE 'unfurnished'
        END
      );
    END IF;

    INSERT INTO public.property_submissions(owner_id, operation_id, draft_id, expected_revision, property_id, snapshot_payload, snapshot_media, review_status)
    VALUES (v_owner, p_operation_id, p_draft_id, p_expected_revision, v_property, v_draft.payload, COALESCE(v_media, '[]'::jsonb), 'pending');
  END IF;
  RETURN pg_catalog.jsonb_build_object('property_id', v_property, 'status', 'pending');
END;
$$;
REVOKE ALL ON FUNCTION public.submit_property_from_draft(uuid,uuid,bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_property_from_draft(uuid,uuid,bigint) TO authenticated;
COMMIT;
