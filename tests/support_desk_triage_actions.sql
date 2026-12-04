\set ON_ERROR_STOP on
BEGIN;

INSERT INTO auth.users (id, raw_user_meta_data)
SELECT ('e5100000-0000-4000-8000-' || suffix)::uuid,
  jsonb_build_object('role', 'renter', 'full_name', full_name)
FROM (VALUES
  ('000000000001', 'Triage Requester'),
  ('000000000002', 'Triage Handler'),
  ('000000000003', 'Triage Suspended Support'),
  ('000000000004', 'Triage Landlord'),
  ('000000000005', 'Triage Admin'),
  ('000000000006', 'Triage Suspended Admin')
) AS users(suffix, full_name);

UPDATE public.profiles SET role = 'customer_support', is_suspended = false
WHERE id IN ('e5100000-0000-4000-8000-000000000001', 'e5100000-0000-4000-8000-000000000002');
UPDATE public.profiles SET role = 'customer_support', is_suspended = true
WHERE id = 'e5100000-0000-4000-8000-000000000003';
UPDATE public.profiles SET role = 'landlord', is_suspended = false
WHERE id = 'e5100000-0000-4000-8000-000000000004';
UPDATE public.profiles SET role = 'admin', is_suspended = false
WHERE id = 'e5100000-0000-4000-8000-000000000005';
UPDATE public.profiles SET role = 'admin', is_suspended = true
WHERE id = 'e5100000-0000-4000-8000-000000000006';

INSERT INTO public.properties (
  id, landlord_id, title, description, property_type, street_address, barangay, city, coordinates
) VALUES (
  'e5200000-0000-4000-8000-000000000001', 'e5100000-0000-4000-8000-000000000004',
  'Triage Fixture Listing', 'Test listing', 'house', 'Street', 'Barangay', 'City',
  extensions.ST_SetSRID(extensions.ST_MakePoint(123, 10), 4326)
);

-- Exact recipient multiset detects missing, duplicate, and forbidden notifications.
CREATE FUNCTION pg_temp.assert_triage_recipients(p_ticket uuid, p_expected uuid[], p_step text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_actual uuid[];
BEGIN
  SELECT ARRAY(SELECT recipient_id FROM public.notifications WHERE entity_id = p_ticket ORDER BY recipient_id)
  INTO v_actual;
  IF v_actual IS DISTINCT FROM ARRAY(SELECT unnest(p_expected) AS id ORDER BY id) THEN
    RAISE EXCEPTION '%: expected recipients %, got %', p_step, p_expected, v_actual;
  END IF;
  DELETE FROM public.notifications WHERE entity_id = p_ticket;
END;
$$;

DO $$
DECLARE
  v_requester constant uuid := 'e5100000-0000-4000-8000-000000000001';
  v_support constant uuid := 'e5100000-0000-4000-8000-000000000002';
  v_suspended_support constant uuid := 'e5100000-0000-4000-8000-000000000003';
  v_landlord constant uuid := 'e5100000-0000-4000-8000-000000000004';
  v_admin constant uuid := 'e5100000-0000-4000-8000-000000000005';
  v_listing constant uuid := 'e5200000-0000-4000-8000-000000000001';
  v_ticket constant uuid := 'e5300000-0000-4000-8000-000000000001';
  v_claim_op constant uuid := gen_random_uuid();
  v_reply_op constant uuid := gen_random_uuid();
  v_other_ticket uuid;
  v_actor uuid;
  v_step record;
  v_row public.support_tickets%ROWTYPE;
  v_result jsonb;
  v_admin_count integer;
BEGIN
  INSERT INTO public.support_tickets (
    id, operation_id, ticket_number, user_id, requester_name, requester_email, requester_role,
    category, subject, description, related_listing_id
  ) VALUES (
    v_ticket, gen_random_uuid(), 'SUP-TRIAGE-001', v_requester, 'Triage Requester', 'triage@example.com',
    'customer_support', 'bug_report', 'Triage ticket', 'Fixture for triage actions', v_listing
  );

  PERFORM pg_temp.assert_triage_recipients(v_ticket, ARRAY(
    SELECT id FROM public.profiles WHERE role = 'customer_support' AND NOT is_suspended AND id <> v_requester
  ), 'submission');

  UPDATE public.profiles SET role = 'renter' WHERE id = v_requester;
  SET LOCAL ROLE authenticated;
  FOREACH v_actor IN ARRAY ARRAY[v_requester, v_suspended_support] LOOP
    PERFORM set_config('request.jwt.claim.sub', v_actor::text, true);
    BEGIN
      PERFORM public.support_desk_act_on_ticket(v_ticket, gen_random_uuid(), 'claim');
      RAISE EXCEPTION 'unauthorized actor % claimed ticket', v_actor;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;

  PERFORM set_config('request.jwt.claim.sub', v_support::text, true);
  PERFORM public.support_desk_act_on_ticket(v_ticket, v_claim_op, 'claim');
  v_result := public.support_desk_act_on_ticket(v_ticket, v_claim_op, 'claim');
  IF v_result->>'replayed' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'claim replay returned %', v_result;
  END IF;
  BEGIN
    PERFORM public.support_desk_act_on_ticket(v_ticket, gen_random_uuid(), 'claim');
    RAISE EXCEPTION 'claimed a non-open ticket';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.support_desk_act_on_ticket(v_ticket, v_claim_op, 'resolve', 'Valid note');
    RAISE EXCEPTION 'operation ID reused for another action';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  RESET ROLE;

  SELECT * INTO STRICT v_row FROM public.support_tickets WHERE id = v_ticket;
  IF v_row.status <> 'in_progress' OR v_row.handled_by_support_id IS DISTINCT FROM v_support
     OR v_row.claimed_at IS NULL OR v_row.updated_at IS DISTINCT FROM now() THEN
    RAISE EXCEPTION 'claim fields incorrect';
  END IF;
  PERFORM pg_temp.assert_triage_recipients(v_ticket, ARRAY[v_requester], 'claim and replay');

  UPDATE public.support_tickets SET admin_response = 'Earlier admin response', assigned_admin_id = v_admin
  WHERE id = v_ticket;
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = v_ticket
                  AND actor_id = v_admin AND body LIKE '%Earlier admin response') THEN
    RAISE EXCEPTION 'admin update missing response snippet or actor';
  END IF;
  PERFORM pg_temp.assert_triage_recipients(v_ticket, ARRAY[v_requester], 'admin response');

  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.support_desk_act_on_ticket(v_ticket, gen_random_uuid(), 'reply', repeat('a', 2001));
    RAISE EXCEPTION 'accepted a reply over 2000 characters';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.support_desk_act_on_ticket(v_ticket, gen_random_uuid(), 'dismiss', '  No  ');
    RAISE EXCEPTION 'accepted a dismissal note under 5 characters';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  PERFORM public.support_desk_act_on_ticket(v_ticket, v_reply_op, 'reply', '  Support reply text  ');
  v_result := public.support_desk_act_on_ticket(v_ticket, v_reply_op, 'reply', 'Support reply text');
  IF v_result->>'replayed' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'reply replay returned %', v_result;
  END IF;
  v_result := public.support_desk_list_tickets(p_ticket_id => v_ticket)->0;
  IF NOT COALESCE(v_result @> jsonb_build_object(
    'ticketNumber', 'SUP-TRIAGE-001', 'supportReply', 'Support reply text',
    'relatedListingTitle', 'Triage Fixture Listing', 'relatedListingLandlordId', v_landlord,
    'relatedListingLandlordName', 'Triage Landlord', 'status', 'in_progress'
  ), false) OR v_result->>'claimedAt' IS NULL OR v_result->>'supportRepliedAt' IS NULL THEN
    RAISE EXCEPTION 'triage listing fields incorrect: %', v_result;
  END IF;
  RESET ROLE;

  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = v_ticket
                  AND actor_id = v_admin AND body LIKE '%Support reply text') THEN
    RAISE EXCEPTION 'reply did not take precedence over the previous admin response';
  END IF;
  PERFORM pg_temp.assert_triage_recipients(v_ticket, ARRAY[v_requester], 'reply and replay');

  SET LOCAL ROLE authenticated;
  PERFORM public.support_desk_act_on_ticket(v_ticket, gen_random_uuid(), 'reply', 'Support reply text');
  RESET ROLE;
  PERFORM pg_temp.assert_triage_recipients(v_ticket, ARRAY[v_requester], 'identical reply from a new operation');

  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.support_desk_act_on_ticket(v_ticket, gen_random_uuid(), 'request_landlord_response',
      'Please clarify', v_requester);
    RAISE EXCEPTION 'accepted a non-landlord override';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  PERFORM public.support_desk_act_on_ticket(
    v_ticket, gen_random_uuid(), 'request_landlord_response', '  Please clarify  '
  );
  RESET ROLE;
  SELECT * INTO STRICT v_row FROM public.support_tickets WHERE id = v_ticket;
  IF v_row.status <> 'awaiting_landlord' OR v_row.reported_landlord_id IS DISTINCT FROM v_landlord
     OR v_row.landlord_inquiry_note IS DISTINCT FROM 'Please clarify' OR v_row.landlord_inquiry_sent_at IS NULL THEN
    RAISE EXCEPTION 'listing landlord fallback failed';
  END IF;
  PERFORM pg_temp.assert_triage_recipients(v_ticket, ARRAY[v_requester, v_landlord], 'landlord inquiry');

  SET LOCAL ROLE authenticated;
  PERFORM public.support_desk_act_on_ticket(v_ticket, gen_random_uuid(), 'reply', 'Reply while awaiting landlord');
  RESET ROLE;
  IF (SELECT status FROM public.support_tickets WHERE id = v_ticket) <> 'awaiting_landlord' THEN
    RAISE EXCEPTION 'reply changed awaiting_landlord status';
  END IF;
  PERFORM pg_temp.assert_triage_recipients(v_ticket, ARRAY[v_requester], 'reply while awaiting landlord');

  FOR v_step IN SELECT * FROM (VALUES ('dismiss', 'closed'), ('resolve', 'resolved')) AS steps(action, status) LOOP
    v_other_ticket := gen_random_uuid();
    INSERT INTO public.support_tickets (
      id, operation_id, ticket_number, user_id, requester_name, requester_email, requester_role,
      category, subject, description
    ) VALUES (
      v_other_ticket, gen_random_uuid(), 'SUP-TRIAGE-' || v_step.action, v_requester, 'Triage Requester',
      'triage@example.com', 'renter', 'bug_report', 'Triage ticket', 'Fixture for resolution'
    );
    PERFORM pg_temp.assert_triage_recipients(v_other_ticket, ARRAY(
      SELECT id FROM public.profiles WHERE role = 'customer_support' AND NOT is_suspended
    ), 'resolution fixture submission');
    SET LOCAL ROLE authenticated;
    IF v_step.action = 'dismiss' THEN
      PERFORM public.support_desk_act_on_ticket(v_other_ticket, gen_random_uuid(), 'reply', 'First reply');
      RESET ROLE;
      IF (SELECT status FROM public.support_tickets WHERE id = v_other_ticket) <> 'in_progress' THEN
        RAISE EXCEPTION 'reply did not start open ticket';
      END IF;
      PERFORM pg_temp.assert_triage_recipients(v_other_ticket, ARRAY[v_requester], 'reply to open ticket');
      SET LOCAL ROLE authenticated;
    END IF;
    PERFORM public.support_desk_act_on_ticket(v_other_ticket, gen_random_uuid(), v_step.action, '  Case complete  ');
    BEGIN
      PERFORM public.support_desk_act_on_ticket(v_other_ticket, gen_random_uuid(), 'escalate_to_admin', 'Do not reopen', NULL, 'review');
      RAISE EXCEPTION 'escalated a terminal ticket';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    RESET ROLE;
    SELECT * INTO STRICT v_row FROM public.support_tickets WHERE id = v_other_ticket;
    IF v_row.status <> v_step.status OR v_row.support_resolution_note IS DISTINCT FROM 'Case complete'
       OR v_row.resolved_at IS NULL OR v_row.handled_by_support_id IS DISTINCT FROM v_support THEN
      RAISE EXCEPTION '% fields incorrect', v_step.action;
    END IF;
    PERFORM pg_temp.assert_triage_recipients(v_other_ticket, ARRAY[v_requester], v_step.action);
  END LOOP;

  SELECT count(*) INTO v_admin_count FROM public.support_tickets WHERE status = 'escalated';
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  IF (public.admin_dashboard_overview()->>'openSupportTicketCount')::integer IS DISTINCT FROM v_admin_count THEN
    RAISE EXCEPTION 'admin dashboard included a ticket awaiting landlord response';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', v_support::text, true);
  BEGIN
    PERFORM public.support_desk_act_on_ticket(v_ticket, gen_random_uuid(), 'escalate_to_admin', 'Review case', NULL, 'ban_forever');
    RAISE EXCEPTION 'accepted invalid admin recommendation';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  PERFORM public.support_desk_act_on_ticket(v_ticket, gen_random_uuid(), 'escalate_to_admin', '  Review case  ', NULL, NULL);
  BEGIN
    PERFORM public.support_desk_act_on_ticket(v_ticket, gen_random_uuid(), 'escalate_to_admin', 'Review again', NULL, 'review');
    RAISE EXCEPTION 're-escalated an escalated ticket';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  RESET ROLE;

  SELECT * INTO STRICT v_row FROM public.support_tickets WHERE id = v_ticket;
  IF v_row.status <> 'escalated' OR v_row.escalation_reason IS DISTINCT FROM 'Review case'
     OR v_row.recommended_admin_action IS NOT NULL OR v_row.escalated_to_admin_at IS NULL
     OR v_row.handled_by_support_id IS DISTINCT FROM v_support THEN
    RAISE EXCEPTION 'escalation fields incorrect';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.notifications
    WHERE entity_id = v_ticket AND title = 'Escalated Support Ticket'
      AND link IS DISTINCT FROM '/admin/reports?ticketId=' || v_ticket::text
  ) THEN
    RAISE EXCEPTION 'admin escalation notification has the wrong ticket link';
  END IF;
  PERFORM pg_temp.assert_triage_recipients(v_ticket, ARRAY[v_requester] || ARRAY(
    SELECT id FROM public.profiles WHERE role = 'admin' AND NOT is_suspended
  ), 'escalation');

  SELECT count(*) INTO v_admin_count FROM public.support_tickets WHERE status = 'escalated';
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  IF (public.admin_dashboard_overview()->>'openSupportTicketCount')::integer IS DISTINCT FROM v_admin_count THEN
    RAISE EXCEPTION 'admin support count must match escalated tickets';
  END IF;
  RESET ROLE;
  RAISE NOTICE 'Support triage actions, authorization, projections, and notification recipients passed';
END;
$$;

ROLLBACK;
