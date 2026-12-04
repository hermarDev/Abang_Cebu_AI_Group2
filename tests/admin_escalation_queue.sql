\set ON_ERROR_STOP on
BEGIN;

DO $$
DECLARE
  v_requester uuid := gen_random_uuid();
  v_support uuid := gen_random_uuid();
  v_suspended_support uuid := gen_random_uuid();
  v_admin uuid := gen_random_uuid();
  v_suspended_admin uuid := gen_random_uuid();
  v_ticket uuid;
  v_report uuid;
  v_routine_reports uuid[] := '{}';
  v_escalated_report uuid := gen_random_uuid();
  v_operation uuid;
  v_result jsonb;
  v_queue jsonb;
  v_filter text;
  v_note text := 'Private escalation follow-up';
  v_recipient uuid;
  v_expected_link text;
  v_expected_title text;
  v_step record;
BEGIN
  INSERT INTO auth.users (id, raw_user_meta_data)
  SELECT id, jsonb_build_object('role', 'renter', 'full_name', 'Escalation Queue Fixture')
  FROM unnest(ARRAY[v_requester, v_support, v_suspended_support, v_admin, v_suspended_admin]) AS users(id);
  UPDATE public.profiles SET role = 'customer_support', is_suspended = (id = v_suspended_support)
  WHERE id IN (v_support, v_suspended_support);
  UPDATE public.profiles SET role = 'admin', is_suspended = (id = v_suspended_admin)
  WHERE id IN (v_admin, v_suspended_admin);

  FOREACH v_filter IN ARRAY ARRAY['open', 'in_review', 'escalated', 'resolved', 'dismissed'] LOOP
    INSERT INTO public.abuse_reports (operation_id, reporter_id, target_type, category, details, status)
    VALUES (gen_random_uuid(), v_requester, 'account', 'spam', 'Routine customer support report', v_filter)
    RETURNING id INTO v_report;
    v_routine_reports := array_append(v_routine_reports, v_report);
  END LOOP;
  INSERT INTO public.abuse_reports (id, operation_id, reporter_id, target_type, category, details, escalated_to_admin_at, status)
  VALUES (v_escalated_report, gen_random_uuid(), v_requester, 'account', 'spam', 'Escalated customer support report', now(), 'escalated');

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_suspended_admin::text, true);
  BEGIN
    PERFORM public.admin_list_abuse_reports();
    RAISE EXCEPTION 'suspended admin accessed escalation queue';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  FOREACH v_filter IN ARRAY ARRAY[NULL, 'all', 'open', 'in_review', 'escalated', 'resolved', 'dismissed'] LOOP
    v_queue := public.admin_list_abuse_reports(v_filter, 100);
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_queue) AS report
      WHERE (report->>'id')::uuid = ANY(v_routine_reports)
    ) THEN
      RAISE EXCEPTION 'routine report appeared in Admin queue for filter %', v_filter;
    END IF;
    IF (v_filter IS NULL OR v_filter IN ('all', 'escalated')) AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_queue) AS report WHERE report->>'id' = v_escalated_report::text
    ) THEN
      RAISE EXCEPTION 'escalated report missing from Admin queue for filter %', v_filter;
    END IF;
  END LOOP;
  RESET ROLE;

  -- Return runs first so subsequent operations can detect a leaked notification setting.
  FOR v_step IN SELECT * FROM (VALUES
    ('in_progress', 'active'),
    ('in_progress', 'suspended'),
    ('in_progress', 'requester'),
    ('resolved', 'active'),
    ('closed', 'active'),
    ('resolved', 'suspended'),
    ('closed', 'suspended'),
    ('closed', 'admin')
  ) AS steps(status, handler)
  LOOP
    v_ticket := gen_random_uuid();
    v_operation := gen_random_uuid();
    v_recipient := CASE v_step.handler
      WHEN 'active' THEN v_support
      WHEN 'suspended' THEN v_suspended_support
      WHEN 'requester' THEN v_requester
      ELSE v_admin
    END;
    INSERT INTO public.support_tickets (
      id, operation_id, ticket_number, user_id, requester_name, requester_email, requester_role,
      category, subject, description
    ) VALUES (
      v_ticket, gen_random_uuid(), 'SUP-' || left(v_ticket::text, 12), v_requester, 'Queue Requester',
      'queue@example.test', 'renter', 'bug_report', 'Escalation fixture', 'Detailed escalation fixture description'
    );
    DELETE FROM public.notifications WHERE entity_id = v_ticket;

    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_support::text, true);
    PERFORM public.support_desk_act_on_ticket(v_ticket, gen_random_uuid(), 'escalate_to_admin', 'Please review this ticket');
    RESET ROLE;
    IF NOT EXISTS (
      SELECT 1 FROM public.notifications
      WHERE recipient_id = v_admin AND entity_id = v_ticket AND title = 'Escalated Support Ticket'
        AND link = '/admin/reports?ticketId=' || v_ticket::text
    ) THEN
      RAISE EXCEPTION 'Admin ticket escalation notification missing or link incorrect';
    END IF;
    DELETE FROM public.notifications WHERE entity_id = v_ticket;

    IF v_step.handler = 'requester' THEN
      UPDATE public.profiles SET role = 'customer_support' WHERE id = v_requester;
    END IF;
    UPDATE public.support_tickets SET handled_by_support_id = v_recipient WHERE id = v_ticket;
    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
    v_result := public.admin_update_support_ticket(v_ticket, v_operation, v_step.status, p_admin_response => '  ' || v_note || '  ');
    IF v_result->>'status' IS DISTINCT FROM v_step.status OR v_result IS DISTINCT FROM
       public.admin_update_support_ticket(v_ticket, v_operation, v_step.status, p_admin_response => v_note) THEN
      RAISE EXCEPTION 'ticket % result or replay incorrect', v_step.status;
    END IF;
    RESET ROLE;
    IF v_step.handler = 'requester' THEN
      UPDATE public.profiles SET role = 'renter' WHERE id = v_requester;
    END IF;

    v_expected_title := CASE WHEN v_step.status = 'in_progress' THEN 'Escalated ticket returned by Admin' ELSE 'Escalated ticket updated by Admin' END;
    v_expected_link := '/support-desk/tickets?status=' || v_step.status || '&ticketId=' || v_ticket::text;
    IF (SELECT count(*) FROM public.notifications WHERE entity_id = v_ticket)
         <> (v_step.status <> 'in_progress')::integer + (v_step.handler = 'active')::integer
       OR (SELECT count(*) FROM public.notifications WHERE entity_id = v_ticket AND recipient_id = v_requester
           AND title = 'Support ticket updated' AND link = '/support?ticket=' || v_ticket::text)
         <> (v_step.status <> 'in_progress')::integer
       OR (SELECT count(*) FROM public.notifications WHERE entity_id = v_ticket AND recipient_id = v_support
           AND actor_id = v_admin AND type = 'support' AND entity_type = 'support_ticket'
           AND title = v_expected_title AND link = v_expected_link AND body = v_note)
         <> (v_step.handler = 'active')::integer THEN
      RAISE EXCEPTION 'ticket % notification recipients or payload incorrect with % handler', v_step.status, v_step.handler;
    END IF;

    IF v_step.status = 'in_progress' AND v_step.handler = 'active' THEN
      IF (SELECT admin_response FROM public.support_tickets WHERE id = v_ticket) IS NOT NULL OR NOT EXISTS (
        SELECT 1 FROM public.admin_audit_logs WHERE operation_id = v_operation AND reason = v_note
          AND previous_state->>'status' = 'escalated' AND new_state->>'status' = 'in_progress'
      ) THEN
        RAISE EXCEPTION 'ticket return note must be recorded internally';
      END IF;

      SET LOCAL ROLE authenticated;
      PERFORM set_config('request.jwt.claim.sub', v_support::text, true);
      PERFORM public.support_desk_act_on_ticket(v_ticket, gen_random_uuid(), 'reply', 'Follow-up for requester');
      RESET ROLE;
      IF NOT EXISTS (
        SELECT 1 FROM public.notifications WHERE entity_id = v_ticket AND recipient_id = v_requester
          AND body LIKE '%Follow-up for requester%'
      ) THEN
        RAISE EXCEPTION 'ticket return suppressed subsequent requester notification in the same transaction';
      END IF;
    END IF;
  END LOOP;

  FOR v_step IN SELECT * FROM (VALUES
    ('return_to_cs', 'in_review', 'returned', 'report_returned_to_cs', 'active'),
    ('resolved', 'resolved', 'resolved', 'report_resolved', 'active'),
    ('dismissed', 'dismissed', 'dismissed', 'report_dismissed', 'active'),
    ('resolved', 'resolved', 'resolved', 'report_resolved', 'suspended'),
    ('return_to_cs', 'in_review', 'returned', 'report_returned_to_cs', 'suspended')
  ) AS steps(decision, status, action_label, audit_action, handler)
  LOOP
    v_operation := gen_random_uuid();
    INSERT INTO public.abuse_reports (operation_id, reporter_id, target_type, category, details)
    VALUES (gen_random_uuid(), v_requester, 'account', 'spam', 'Report for Admin escalation')
    RETURNING id INTO v_report;
    DELETE FROM public.notifications WHERE entity_id = v_report;

    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_support::text, true);
    PERFORM public.support_desk_act_on_abuse_report(v_report, gen_random_uuid(), 'escalate_to_admin', 'Please review this report');
    RESET ROLE;
    IF NOT EXISTS (
      SELECT 1 FROM public.notifications
      WHERE recipient_id = v_admin AND entity_id = v_report AND title = 'Escalated abuse report'
        AND link = '/admin/reports?reportId=' || v_report::text
    ) THEN
      RAISE EXCEPTION 'Admin abuse report escalation notification missing or link incorrect';
    END IF;
    DELETE FROM public.notifications WHERE entity_id = v_report;
    IF v_step.handler = 'suspended' THEN
      UPDATE public.abuse_reports SET handled_by_support_id = v_suspended_support WHERE id = v_report;
    END IF;

    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
    IF v_step.decision = 'return_to_cs' THEN
      BEGIN
        PERFORM public.admin_resolve_abuse_report(v_report, gen_random_uuid(), 'return_to_cs', v_note, true, false);
        RAISE EXCEPTION 'report return accepted suspend flag';
      EXCEPTION WHEN invalid_parameter_value THEN NULL;
      END;
      BEGIN
        PERFORM public.admin_resolve_abuse_report(v_report, gen_random_uuid(), 'return_to_cs', v_note, false, true);
        RAISE EXCEPTION 'report return accepted unpublish flag';
      EXCEPTION WHEN invalid_parameter_value THEN NULL;
      END;
    END IF;

    v_result := public.admin_resolve_abuse_report(v_report, v_operation, v_step.decision, '  ' || v_note || '  ');
    IF v_result->>'status' IS DISTINCT FROM v_step.status OR v_result IS DISTINCT FROM
       public.admin_resolve_abuse_report(v_report, v_operation, v_step.decision, v_note) THEN
      RAISE EXCEPTION 'report % result or replay incorrect', v_step.decision;
    END IF;

    v_queue := public.admin_list_abuse_reports(v_step.status, 100);
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_queue) AS report WHERE report->>'id' = v_report::text) THEN
      RAISE EXCEPTION 'report escalation history missing with status %', v_step.status;
    END IF;
    IF v_step.decision = 'return_to_cs' THEN
      IF NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_queue) AS report WHERE report->>'id' = v_report::text
          AND report->>'adminReturnNote' = v_note AND report->>'resolutionNote' IS NULL
          AND report->>'resolvedAt' IS NULL AND report->>'resolvedBy' IS NULL
      ) THEN
        RAISE EXCEPTION 'returned report note or lifecycle fields incorrect';
      END IF;
      BEGIN
        PERFORM public.admin_resolve_abuse_report(v_report, gen_random_uuid(), 'return_to_cs', v_note);
        RAISE EXCEPTION 'report return accepted from in_review';
      EXCEPTION WHEN invalid_parameter_value THEN NULL;
      END;
    END IF;
    RESET ROLE;

    IF (SELECT count(*) FROM public.admin_audit_logs WHERE target_id = v_report) <> 1 OR NOT EXISTS (
      SELECT 1 FROM public.admin_audit_logs WHERE target_id = v_report AND target_type = 'report'
        AND operation_id = v_operation AND action_type = v_step.audit_action AND reason = v_note
        AND previous_state->>'status' = 'escalated' AND new_state = v_result
    ) THEN
      RAISE EXCEPTION 'report % audit missing or duplicated', v_step.decision;
    END IF;
    IF (SELECT count(*) FROM public.notifications WHERE entity_id = v_report) <> (v_step.handler = 'active')::integer
       OR (SELECT count(*) FROM public.notifications WHERE entity_id = v_report AND recipient_id = v_support
           AND actor_id = v_admin AND type = 'report' AND entity_type = 'report' AND body = v_note
           AND title = 'Escalated abuse report ' || v_step.action_label || ' by Admin'
           AND link = '/support-desk/tickets?view=reports&reportId=' || v_report::text)
          <> (v_step.handler = 'active')::integer THEN
      RAISE EXCEPTION 'report % notification recipients or payload incorrect with % handler', v_step.decision, v_step.handler;
    END IF;
  END LOOP;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_requester::text, true);
  BEGIN
    PERFORM admin_return_note FROM public.abuse_reports WHERE id = v_report;
    RAISE EXCEPTION 'reporter could read internal admin return note';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  RAISE NOTICE 'Admin escalation visibility, routing, return notes, audit, and replay checks passed';
END;
$$;

ROLLBACK;
