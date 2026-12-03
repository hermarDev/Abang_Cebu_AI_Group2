-- Extend customer support triage and keep the admin dashboard focused on escalations.
ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS claimed_at timestamptz,
  ADD COLUMN IF NOT EXISTS support_reply text
    CHECK (support_reply IS NULL OR length(pg_catalog.btrim(support_reply)) <= 2000),
  ADD COLUMN IF NOT EXISTS support_replied_at timestamptz;

CREATE OR REPLACE FUNCTION public.support_desk_act_on_ticket(
  p_ticket_id uuid, p_operation_id uuid, p_action text, p_note text DEFAULT NULL,
  p_reported_landlord_id uuid DEFAULT NULL, p_recommended_admin_action text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_ticket public.support_tickets%ROWTYPE;
  v_trimmed_note text := pg_catalog.btrim(COALESCE(p_note, ''));
  v_op public.support_ticket_operations%ROWTYPE;
  v_landlord_id uuid;
  v_res jsonb;
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_actor AND p.role::text IN ('customer_support','admin') AND NOT p.is_suspended) THEN
    RAISE EXCEPTION 'active support or admin required' USING ERRCODE = '42501';
  END IF;
  IF p_ticket_id IS NULL OR p_operation_id IS NULL OR p_action IS NULL
     OR p_action NOT IN ('claim', 'reply', 'dismiss', 'request_landlord_response', 'resolve', 'escalate_to_admin') THEN
    RAISE EXCEPTION 'invalid support desk action parameters' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('support-desk-act:' || v_actor::text || ':' || p_operation_id::text, 0));

  SELECT * INTO v_op FROM public.support_ticket_operations WHERE actor_id = v_actor AND operation_id = p_operation_id;
  IF FOUND THEN
    IF v_op.ticket_id <> p_ticket_id OR v_op.action IS DISTINCT FROM p_action THEN
      RAISE EXCEPTION 'operation id already used for a different ticket or action' USING ERRCODE = '23505';
    END IF;
    RETURN v_op.response_payload || pg_catalog.jsonb_build_object('replayed', true);
  END IF;

  SELECT * INTO v_ticket FROM public.support_tickets WHERE id = p_ticket_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'support ticket not found' USING ERRCODE = 'P0002'; END IF;

  IF p_action <> 'claim' AND length(v_trimmed_note) NOT BETWEEN 5 AND
      (CASE WHEN p_action = 'reply' THEN 2000 ELSE 1000 END) THEN
    RAISE EXCEPTION 'invalid support desk action parameters' USING ERRCODE = '22023';
  END IF;

  IF (p_action = 'claim' AND v_ticket.status <> 'open')
     OR (p_action = 'request_landlord_response' AND v_ticket.status NOT IN ('open', 'in_progress'))
     OR v_ticket.status NOT IN ('open', 'in_progress', 'awaiting_landlord') THEN
    RAISE EXCEPTION 'invalid status transition for %', p_action USING ERRCODE = '22023';
  END IF;

  IF p_action = 'claim' THEN
    UPDATE public.support_tickets SET
      status = 'in_progress',
      handled_by_support_id = v_actor,
      claimed_at = COALESCE(claimed_at, pg_catalog.now()),
      updated_at = pg_catalog.now()
    WHERE id = p_ticket_id;

  ELSIF p_action = 'reply' THEN
    UPDATE public.support_tickets SET
      status = CASE WHEN v_ticket.status = 'open' THEN 'in_progress' ELSE v_ticket.status END,
      support_reply = v_trimmed_note,
      support_replied_at = pg_catalog.now(),
      handled_by_support_id = v_actor,
      updated_at = pg_catalog.now()
    WHERE id = p_ticket_id;

    -- A new operation can send the same reply without changing status or text.
    IF v_ticket.user_id IS NOT NULL AND v_ticket.status <> 'open'
       AND v_ticket.support_reply IS NOT DISTINCT FROM v_trimmed_note THEN
      INSERT INTO public.notifications (recipient_id, actor_id, type, title, body, link, entity_type, entity_id)
      VALUES (
        v_ticket.user_id,
        COALESCE(v_ticket.assigned_admin_id, v_actor),
        'support',
        'Support ticket updated',
        v_ticket.ticket_number || ' is now ' || pg_catalog.replace(v_ticket.status, '_', ' ') || '. '
          || pg_catalog.left(v_trimmed_note, 90),
        '/support?ticket=' || p_ticket_id::text,
        'support_ticket',
        p_ticket_id
      );
    END IF;

  ELSIF p_action = 'request_landlord_response' THEN
    v_landlord_id := COALESCE(
      p_reported_landlord_id,
      v_ticket.reported_landlord_id,
      (SELECT pr.landlord_id FROM public.properties pr WHERE pr.id = v_ticket.related_listing_id)
    );
    IF v_landlord_id IS NULL THEN
      RAISE EXCEPTION 'reported landlord required to request response' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_landlord_id AND p.role = 'landlord' AND NOT p.is_suspended) THEN
      RAISE EXCEPTION 'reported landlord must be an active landlord profile' USING ERRCODE = '22023';
    END IF;

    UPDATE public.support_tickets SET
      status = 'awaiting_landlord',
      reported_landlord_id = v_landlord_id,
      landlord_inquiry_note = v_trimmed_note,
      landlord_inquiry_sent_at = pg_catalog.now(),
      handled_by_support_id = v_actor,
      updated_at = pg_catalog.now()
    WHERE id = p_ticket_id;

    INSERT INTO public.notifications (recipient_id, actor_id, type, title, body, link, entity_type, entity_id)
    VALUES (
      v_landlord_id,
      v_actor,
      'report',
      'Customer Support Inquiry',
      'Support inquiry regarding ticket: ' || pg_catalog.left(v_trimmed_note, 100),
      '/support',
      'report',
      p_ticket_id
    );

  ELSIF p_action IN ('resolve', 'dismiss') THEN
    UPDATE public.support_tickets SET
      status = CASE WHEN p_action = 'resolve' THEN 'resolved' ELSE 'closed' END,
      support_resolution_note = v_trimmed_note,
      handled_by_support_id = v_actor,
      resolved_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
    WHERE id = p_ticket_id;

  ELSIF p_action = 'escalate_to_admin' THEN
    IF p_recommended_admin_action IS NOT NULL AND p_recommended_admin_action NOT IN ('suspend_account','unpublish_listing','both','review') THEN
      RAISE EXCEPTION 'invalid recommended admin action' USING ERRCODE = '22023';
    END IF;
    UPDATE public.support_tickets SET
      status = 'escalated',
      escalation_reason = v_trimmed_note,
      escalated_to_admin_at = pg_catalog.now(),
      recommended_admin_action = p_recommended_admin_action,
      handled_by_support_id = v_actor,
      updated_at = pg_catalog.now()
    WHERE id = p_ticket_id;

    INSERT INTO public.notifications (recipient_id, actor_id, type, title, body, link, entity_type, entity_id)
    SELECT
      p.id,
      v_actor,
      'support',
      'Escalated Support Ticket',
      'Ticket escalated to admin: ' || pg_catalog.left(v_trimmed_note, 120),
      '/admin/support?ticket=' || p_ticket_id::text,
      'support_ticket',
      p_ticket_id
    FROM public.profiles p
    WHERE p.role = 'admin'
      AND NOT p.is_suspended;
  END IF;

  v_res := pg_catalog.jsonb_build_object('ticketId', p_ticket_id, 'action', p_action, 'success', true);
  INSERT INTO public.support_ticket_operations (ticket_id, actor_id, operation_id, action, response_payload)
  VALUES (p_ticket_id, v_actor, p_operation_id, p_action, v_res);

  RETURN v_res;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_notify_on_support_ticket()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_support_id uuid;
  v_status_label text;
  v_body text;
  v_response text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_body := NEW.ticket_number || ': ' || pg_catalog.left(NEW.subject, 100);
    FOR v_support_id IN
      SELECT id
      FROM public.profiles
      WHERE role = 'customer_support'
        AND NOT is_suspended
        AND id IS DISTINCT FROM NEW.user_id
    LOOP
      INSERT INTO public.notifications (recipient_id, actor_id, type, title, body, link, entity_type, entity_id)
      VALUES (
        v_support_id,
        NEW.user_id,
        'support',
        'New support ticket',
        v_body,
        '/support-desk/tickets?status=open&ticketId=' || NEW.id::text,
        'support_ticket',
        NEW.id
      );
    END LOOP;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.user_id IS NOT NULL
     AND (OLD.status IS DISTINCT FROM NEW.status
       OR OLD.admin_response IS DISTINCT FROM NEW.admin_response
       OR OLD.support_reply IS DISTINCT FROM NEW.support_reply) THEN
    v_status_label := replace(NEW.status, '_', ' ');
    v_body := NEW.ticket_number || ' is now ' || v_status_label || '.';
    v_response := CASE
      WHEN OLD.admin_response IS DISTINCT FROM NEW.admin_response AND NEW.admin_response IS NOT NULL
        THEN NEW.admin_response
      WHEN OLD.support_reply IS DISTINCT FROM NEW.support_reply THEN NEW.support_reply
      ELSE COALESCE(NEW.admin_response, NEW.support_reply)
    END;
    IF length(pg_catalog.btrim(v_response)) > 0 THEN
      v_body := v_body || ' ' || pg_catalog.left(pg_catalog.btrim(v_response), 90);
    END IF;
    INSERT INTO public.notifications (recipient_id, actor_id, type, title, body, link, entity_type, entity_id)
    VALUES (
      NEW.user_id,
      COALESCE(NEW.assigned_admin_id, NEW.handled_by_support_id),
      'support',
      'Support ticket updated',
      v_body,
      '/support?ticket=' || NEW.id::text,
      'support_ticket',
      NEW.id
    );
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.support_desk_list_tickets(
  p_status text DEFAULT NULL, p_category text DEFAULT NULL, p_search text DEFAULT NULL,
  p_limit integer DEFAULT 50, p_offset integer DEFAULT 0, p_ticket_id uuid DEFAULT NULL,
  p_cursor_created_at timestamptz DEFAULT NULL, p_cursor_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_search text := lower(NULLIF(btrim(p_search), ''));
  v_use_cursor boolean := (p_cursor_created_at IS NOT NULL AND p_cursor_id IS NOT NULL);
  v_result jsonb;
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_actor AND p.role::text IN ('customer_support','admin') AND NOT p.is_suspended) THEN
    RAISE EXCEPTION 'active support or admin required' USING ERRCODE = '42501';
  END IF;
  IF (p_cursor_created_at IS NULL) <> (p_cursor_id IS NULL) THEN
    RAISE EXCEPTION 'invalid cursor parameters' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(pg_catalog.jsonb_agg(t.j ORDER BY t.created_at DESC, t.id ASC), '[]'::jsonb) INTO v_result
  FROM (
    SELECT st.created_at, st.id, pg_catalog.jsonb_build_object(
      'id', st.id,
      'ticketNumber', st.ticket_number,
      'userId', st.user_id,
      'requesterName', st.requester_name,
      'requesterEmail', st.requester_email,
      'requesterRole', st.requester_role,
      'category', st.category,
      'subject', st.subject,
      'description', st.description,
      'relatedListingId', st.related_listing_id,
      'relatedListingTitle', prop.title,
      'relatedListingLandlordId', prop.landlord_id,
      'relatedListingLandlordName', prop_landlord.full_name,
      'attachments', st.attachments,
      'status', st.status,
      'priority', st.priority,
      'reportedLandlordId', st.reported_landlord_id,
      'reportedLandlordName', landlord.full_name,
      'landlordInquiryNote', st.landlord_inquiry_note,
      'landlordInquirySentAt', st.landlord_inquiry_sent_at,
      'landlordResponse', st.landlord_response,
      'landlordRespondedAt', st.landlord_responded_at,
      'handledBySupportId', st.handled_by_support_id,
      'handledBySupportName', support_staff.full_name,
      'claimedAt', st.claimed_at,
      'supportReply', st.support_reply,
      'supportRepliedAt', st.support_replied_at,
      'supportResolutionNote', st.support_resolution_note,
      'escalatedToAdminAt', st.escalated_to_admin_at,
      'escalationReason', st.escalation_reason,
      'recommendedAdminAction', st.recommended_admin_action,
      'adminResponse', st.admin_response,
      'resolvedAt', st.resolved_at,
      'createdAt', st.created_at,
      'updatedAt', st.updated_at
    ) AS j
    FROM public.support_tickets st
    LEFT JOIN public.properties prop ON prop.id = st.related_listing_id
    LEFT JOIN public.profiles prop_landlord ON prop_landlord.id = prop.landlord_id
    LEFT JOIN public.profiles landlord ON landlord.id = st.reported_landlord_id
    LEFT JOIN public.profiles support_staff ON support_staff.id = st.handled_by_support_id
    WHERE (p_ticket_id IS NULL OR st.id = p_ticket_id)
      AND (p_status IS NULL OR p_status = 'all' OR st.status = p_status)
      AND (p_category IS NULL OR p_category = 'all' OR st.category = p_category)
      AND (v_search IS NULL OR pg_catalog.strpos(lower(st.subject || ' ' || st.description || ' ' || st.requester_name || ' ' || st.requester_email || ' ' || COALESCE(landlord.full_name, '')), v_search) > 0)
      AND (NOT v_use_cursor OR st.created_at < p_cursor_created_at OR (st.created_at = p_cursor_created_at AND st.id > p_cursor_id))
    ORDER BY st.created_at DESC, st.id ASC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100)
    OFFSET CASE WHEN v_use_cursor THEN 0 ELSE GREATEST(COALESCE(p_offset, 0), 0) END
  ) t;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_dashboard_overview()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_open_reports integer := 0;
  v_open_support integer := 0;
BEGIN
  IF v_admin IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_admin AND p.role = 'admin' AND NOT p.is_suspended) THEN
    RAISE EXCEPTION 'active admin required' USING ERRCODE = '42501';
  END IF;
  IF pg_catalog.to_regclass('public.abuse_reports') IS NOT NULL THEN
    EXECUTE 'SELECT count(*)::int FROM public.abuse_reports WHERE status = ''escalated''' INTO v_open_reports;
  END IF;
  IF pg_catalog.to_regclass('public.support_tickets') IS NOT NULL THEN
    EXECUTE 'SELECT count(*)::int FROM public.support_tickets WHERE status = ''escalated''' INTO v_open_support;
  END IF;
  RETURN pg_catalog.jsonb_build_object(
    'pendingReviewCount', (SELECT count(*)::int FROM public.properties WHERE status = 'pending'),
    'approvedLiveCount', (SELECT count(*)::int FROM public.properties p WHERE p.status = 'approved'
      AND EXISTS (SELECT 1 FROM public.rental_units u WHERE u.property_id = p.id AND u.is_available = true)),
    'changesRequestedCount', (SELECT count(*)::int FROM public.properties WHERE status = 'rejected'),
    'archivedListingCount', (SELECT count(*)::int FROM public.properties WHERE status = 'archived'),
    'activeRenterCount', (SELECT count(*)::int FROM public.profiles WHERE role = 'renter' AND NOT is_suspended),
    'activeLandlordCount', (SELECT count(*)::int FROM public.profiles WHERE role = 'landlord' AND NOT is_suspended),
    'suspendedAccountCount', (SELECT count(*)::int FROM public.profiles WHERE is_suspended = true),
    'openReportCount', v_open_reports,
    'openSupportTicketCount', v_open_support,
    'recentAuditEntries', public.admin_list_audit_logs(NULL, 10, 0)
  );
END;
$$;
