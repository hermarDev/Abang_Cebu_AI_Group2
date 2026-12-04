-- Unify Admin escalation notifications and hand escalations back to Customer Support.
ALTER TABLE public.abuse_reports
  ADD COLUMN IF NOT EXISTS admin_return_note text
    CHECK (admin_return_note IS NULL OR length(pg_catalog.btrim(admin_return_note)) <= 1000);

-- Reporters retain access to existing columns. Staff RPCs expose the internal return note.
REVOKE SELECT ON public.abuse_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id, operation_id, reporter_id, target_type, target_user_id, conversation_id, message_id, listing_id,
  category, details, evidence_snapshot, status, resolution_note, resolved_by, resolved_at, created_at, updated_at,
  handled_by_support_id, escalated_to_admin_at, escalation_reason, recommended_admin_action
) ON public.abuse_reports TO authenticated;

ALTER TABLE public.admin_audit_logs
  DROP CONSTRAINT admin_audit_logs_action_type_check,
  ADD CONSTRAINT admin_audit_logs_action_type_check CHECK (action_type IN (
    'property_approved', 'property_rejected', 'property_unpublished', 'property_restored',
    'account_suspended', 'account_reinstated', 'report_resolved', 'report_dismissed',
    'report_evidence_viewed', 'property_location_corrected', 'support_ticket_updated',
    'staff_account_created', 'property_field_verified', 'property_field_flagged', 'report_returned_to_cs'
  ));

CREATE OR REPLACE FUNCTION public._abuse_report_json(p_report_id uuid, p_with_evidence boolean)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT pg_catalog.jsonb_build_object(
    'id', r.id, 'operationId', r.operation_id,
    'reporterId', r.reporter_id, 'reporterName', rp.full_name,
    'targetType', r.target_type, 'targetUserId', r.target_user_id, 'targetUserName', tp.full_name,
    'targetUserSuspended', COALESCE(tp.is_suspended, false),
    'conversationId', r.conversation_id, 'messageId', r.message_id, 'listingId', r.listing_id,
    'category', r.category, 'details', r.details, 'status', r.status,
    'handledBySupportId', r.handled_by_support_id, 'handledBySupportName', sp.full_name,
    'escalatedToAdminAt', r.escalated_to_admin_at,
    'escalationReason', r.escalation_reason,
    'recommendedAdminAction', r.recommended_admin_action,
    'adminReturnNote', r.admin_return_note,
    'resolutionNote', r.resolution_note, 'resolvedBy', r.resolved_by, 'resolvedAt', r.resolved_at,
    'createdAt', r.created_at, 'updatedAt', r.updated_at)
    || CASE WHEN p_with_evidence THEN pg_catalog.jsonb_build_object('evidenceSnapshot', r.evidence_snapshot) ELSE '{}'::jsonb END
  FROM public.abuse_reports r
  LEFT JOIN public.profiles rp ON rp.id = r.reporter_id
  LEFT JOIN public.profiles tp ON tp.id = r.target_user_id
  LEFT JOIN public.profiles sp ON sp.id = r.handled_by_support_id
  WHERE r.id = p_report_id;
$$;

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
      '/admin/reports?ticketId=' || p_ticket_id::text,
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

CREATE OR REPLACE FUNCTION public.support_desk_act_on_abuse_report(
  p_report_id uuid,
  p_operation_id uuid,
  p_action text,
  p_note text DEFAULT NULL,
  p_recommended_admin_action text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_report public.abuse_reports%ROWTYPE;
  v_op public.abuse_report_operations%ROWTYPE;
  v_trimmed_note text := pg_catalog.btrim(COALESCE(p_note, ''));
  v_res jsonb;
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = v_actor AND p.role::text IN ('customer_support', 'admin') AND NOT p.is_suspended
  ) THEN
    RAISE EXCEPTION 'active support or admin required' USING ERRCODE = '42501';
  END IF;
  IF p_report_id IS NULL OR p_operation_id IS NULL OR p_action IS NULL
     OR p_action NOT IN ('start_review', 'resolve', 'dismiss', 'escalate_to_admin')
     OR (p_action <> 'start_review' AND length(v_trimmed_note) NOT BETWEEN 5 AND 1000) THEN
    RAISE EXCEPTION 'invalid abuse report action parameters' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('support-desk-abuse-act:' || v_actor::text || ':' || p_operation_id::text, 0)
  );

  SELECT * INTO v_op FROM public.abuse_report_operations WHERE actor_id = v_actor AND operation_id = p_operation_id;
  IF FOUND THEN
    IF v_op.report_id <> p_report_id OR v_op.action IS DISTINCT FROM p_action THEN
      RAISE EXCEPTION 'operation id already used for a different report or action' USING ERRCODE = '23505';
    END IF;
    RETURN v_op.response_payload || pg_catalog.jsonb_build_object('replayed', true);
  END IF;

  SELECT * INTO v_report FROM public.abuse_reports WHERE id = p_report_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'abuse report not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_action = 'start_review' AND v_report.status <> 'open' THEN
    RAISE EXCEPTION 'invalid status transition for start_review' USING ERRCODE = '22023';
  ELSIF p_action IN ('resolve', 'dismiss', 'escalate_to_admin') AND v_report.status NOT IN ('open', 'in_review') THEN
    RAISE EXCEPTION 'invalid status transition for %', p_action USING ERRCODE = '22023';
  END IF;

  IF p_action = 'start_review' THEN
    UPDATE public.abuse_reports SET
      status = 'in_review',
      handled_by_support_id = v_actor,
      updated_at = pg_catalog.now()
    WHERE id = p_report_id;

  ELSIF p_action IN ('resolve', 'dismiss') THEN
    UPDATE public.abuse_reports SET
      status = CASE WHEN p_action = 'resolve' THEN 'resolved' ELSE 'dismissed' END,
      resolution_note = v_trimmed_note,
      handled_by_support_id = v_actor,
      resolved_by = v_actor,
      resolved_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
    WHERE id = p_report_id;

  ELSIF p_action = 'escalate_to_admin' THEN
    IF p_recommended_admin_action IS NOT NULL
       AND p_recommended_admin_action NOT IN ('suspend_account', 'unpublish_listing', 'both', 'review') THEN
      RAISE EXCEPTION 'invalid recommended admin action' USING ERRCODE = '22023';
    END IF;

    UPDATE public.abuse_reports SET
      status = 'escalated',
      escalation_reason = v_trimmed_note,
      escalated_to_admin_at = pg_catalog.now(),
      recommended_admin_action = p_recommended_admin_action,
      handled_by_support_id = v_actor,
      updated_at = pg_catalog.now()
    WHERE id = p_report_id;

    INSERT INTO public.notifications (recipient_id, actor_id, type, title, body, link, entity_type, entity_id)
    SELECT
      p.id,
      v_actor,
      'report',
      'Escalated abuse report',
      'Abuse report escalated to admin: ' || pg_catalog.left(v_trimmed_note, 120),
      '/admin/reports?reportId=' || p_report_id::text,
      'report',
      p_report_id
    FROM public.profiles p
    WHERE p.role = 'admin'
      AND NOT p.is_suspended;
  END IF;

  v_res := pg_catalog.jsonb_build_object('reportId', p_report_id, 'action', p_action, 'success', true);
  INSERT INTO public.abuse_report_operations (actor_id, operation_id, report_id, action, response_payload)
  VALUES (v_actor, p_operation_id, p_report_id, p_action, v_res);

  RETURN v_res;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_abuse_reports(p_status text DEFAULT NULL, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_admin IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_admin AND p.role = 'admin' AND NOT p.is_suspended) THEN
    RAISE EXCEPTION 'active admin required' USING ERRCODE = '42501';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('open', 'in_review', 'escalated', 'resolved', 'dismissed', 'all') THEN
    RAISE EXCEPTION 'invalid status' USING ERRCODE = '22023';
  END IF;
  -- No evidence_snapshot here: private chat evidence requires admin_get_abuse_report_detail (audited).
  SELECT COALESCE(pg_catalog.jsonb_agg(public._abuse_report_json(t.id, false) ORDER BY t.created_at DESC, t.id ASC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT r.id, r.created_at FROM public.abuse_reports r
    WHERE r.escalated_to_admin_at IS NOT NULL
      AND (p_status IS NULL OR p_status = 'all' OR r.status = p_status)
    ORDER BY r.created_at DESC, r.id ASC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100) OFFSET GREATEST(COALESCE(p_offset, 0), 0)
  ) t;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_resolve_abuse_report(
  p_report_id uuid, p_operation_id uuid, p_decision text, p_resolution_note text,
  p_suspend_target_user boolean DEFAULT false, p_unpublish_target_listing boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_audit public.admin_audit_logs%ROWTYPE;
  v_report public.abuse_reports%ROWTYPE;
  v_action text;
  v_status text;
  v_trimmed_note text := pg_catalog.btrim(COALESCE(p_resolution_note, ''));
  v_count integer;
  v_user_suspended boolean := false;
  v_listing_unpublished boolean := false;
  v_result jsonb;
BEGIN
  IF v_admin IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_admin AND p.role = 'admin' AND NOT p.is_suspended) THEN
    RAISE EXCEPTION 'active admin required' USING ERRCODE = '42501';
  END IF;
  IF p_report_id IS NULL OR p_operation_id IS NULL
    OR p_decision IS NULL OR p_decision NOT IN ('resolved', 'dismissed', 'return_to_cs')
    OR length(v_trimmed_note) NOT BETWEEN 5 AND 1000
    OR (p_decision = 'return_to_cs' AND (p_suspend_target_user IS TRUE OR p_unpublish_target_listing IS TRUE)) THEN
    RAISE EXCEPTION 'invalid report resolution' USING ERRCODE = '22023';
  END IF;
  v_action := CASE p_decision
    WHEN 'resolved' THEN 'report_resolved'
    WHEN 'dismissed' THEN 'report_dismissed'
    ELSE 'report_returned_to_cs'
  END;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('abuse-report-resolve:' || p_report_id::text, 0));
  SELECT * INTO v_audit FROM public.admin_audit_logs WHERE admin_id = v_admin AND operation_id = p_operation_id;
  IF FOUND THEN
    IF v_audit.target_id IS DISTINCT FROM p_report_id OR v_audit.action_type IS DISTINCT FROM v_action THEN
      RAISE EXCEPTION 'operation already used for different change' USING ERRCODE = '23505';
    END IF;
    RETURN v_audit.new_state;
  END IF;

  SELECT * INTO v_report FROM public.abuse_reports WHERE id = p_report_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'report not found' USING ERRCODE = '22023'; END IF;
  IF p_decision = 'return_to_cs' AND v_report.status <> 'escalated' THEN
    RAISE EXCEPTION 'report must be escalated to return to Customer Support' USING ERRCODE = '22023';
  ELSIF v_report.status IN ('resolved', 'dismissed') THEN
    RAISE EXCEPTION 'report already closed' USING ERRCODE = '40001';
  END IF;

  v_status := CASE WHEN p_decision = 'return_to_cs' THEN 'in_review' ELSE p_decision END;
  IF p_decision = 'return_to_cs' THEN
    UPDATE public.abuse_reports
      SET status = v_status, admin_return_note = v_trimmed_note, updated_at = pg_catalog.now()
      WHERE id = p_report_id;
  ELSE
    UPDATE public.abuse_reports
      SET status = v_status, resolution_note = v_trimmed_note, resolved_by = v_admin,
          resolved_at = pg_catalog.now(), updated_at = pg_catalog.now()
      WHERE id = p_report_id;
  END IF;

  -- Unpublish the reported listing first so the flag is accurate when suspension would archive it anyway.
  IF p_decision = 'resolved' AND COALESCE(p_unpublish_target_listing, false) AND v_report.listing_id IS NOT NULL THEN
    UPDATE public.properties
      SET status = 'archived', moderation_note = v_trimmed_note, updated_at = pg_catalog.now()
      WHERE id = v_report.listing_id AND status IN ('approved', 'pending');
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_listing_unpublished := v_count > 0;
    UPDATE public.listings SET status = 'archived', updated_at = pg_catalog.now()
      WHERE id = v_report.listing_id AND status <> 'archived';
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_listing_unpublished := v_listing_unpublished OR v_count > 0;
  END IF;

  IF p_decision = 'resolved' AND COALESCE(p_suspend_target_user, false) AND v_report.target_user_id IS NOT NULL THEN
    UPDATE public.profiles SET is_suspended = true, updated_at = pg_catalog.now()
      WHERE id = v_report.target_user_id AND role <> 'admin' AND NOT is_suspended;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_user_suspended := v_count > 0;
    IF v_user_suspended THEN
      UPDATE public.properties
        SET status = 'archived', moderation_note = 'Archived due to landlord account suspension', updated_at = pg_catalog.now()
        WHERE landlord_id = v_report.target_user_id AND status IN ('approved', 'pending');
    END IF;
  END IF;

  v_result := pg_catalog.jsonb_build_object('reportId', p_report_id, 'status', v_status,
    'userSuspended', v_user_suspended, 'listingUnpublished', v_listing_unpublished);
  INSERT INTO public.admin_audit_logs(operation_id, admin_id, action_type, target_type, target_id, previous_state, new_state, reason)
  VALUES (p_operation_id, v_admin, v_action, 'report', p_report_id,
    pg_catalog.jsonb_build_object('status', v_report.status), v_result, v_trimmed_note);

  INSERT INTO public.notifications (recipient_id, actor_id, type, title, body, link, entity_type, entity_id)
  SELECT p.id, v_admin, 'report',
    'Escalated abuse report ' || CASE WHEN p_decision = 'return_to_cs' THEN 'returned' ELSE p_decision END || ' by Admin',
    pg_catalog.left(v_trimmed_note, 120),
    '/support-desk/tickets?view=reports&reportId=' || p_report_id::text,
    'report', p_report_id
  FROM public.profiles p
  WHERE p.id = v_report.handled_by_support_id
    AND p.role IN ('customer_support', 'admin') AND NOT p.is_suspended AND p.id <> v_admin
    AND (p_decision <> 'return_to_cs' OR p.id <> v_report.reporter_id);

  RETURN v_result;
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
     AND pg_catalog.current_setting('app.skip_ticket_requester_notify', true) IS DISTINCT FROM '1'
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

CREATE OR REPLACE FUNCTION public.admin_update_support_ticket(
  p_ticket_id uuid,
  p_operation_id uuid,
  p_status text,
  p_priority text DEFAULT NULL,
  p_admin_response text DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_expected_updated_at timestamptz DEFAULT NULL,
  p_clear_response boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_audit public.admin_audit_logs%ROWTYPE;
  v_ticket public.support_tickets%ROWTYPE;
  v_is_return boolean;
  v_previous_notify_setting text;
  v_next_priority text;
  v_response text := NULLIF(pg_catalog.btrim(COALESCE(p_admin_response, '')), '');
  v_next_response text;
  v_reason text := NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), '');
  v_resolved_at timestamptz;
  v_now timestamptz := pg_catalog.now();
  v_result jsonb;
BEGIN
  IF v_admin IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_admin AND p.role = 'admin' AND NOT p.is_suspended) THEN
    RAISE EXCEPTION 'active admin required' USING ERRCODE = '42501';
  END IF;
  IF p_ticket_id IS NULL OR p_operation_id IS NULL
     OR p_status IS NULL OR p_status NOT IN ('open', 'in_progress', 'awaiting_landlord', 'escalated', 'resolved', 'closed')
     OR (p_priority IS NOT NULL AND p_priority NOT IN ('low', 'normal', 'high', 'urgent'))
     OR (v_response IS NOT NULL AND length(v_response) > 2000) THEN
    RAISE EXCEPTION 'invalid support ticket update' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('support-ticket-update:' || p_ticket_id::text, 0));

  SELECT * INTO v_audit FROM public.admin_audit_logs WHERE admin_id = v_admin AND operation_id = p_operation_id;
  IF FOUND THEN
    IF v_audit.target_id IS DISTINCT FROM p_ticket_id OR v_audit.action_type IS DISTINCT FROM 'support_ticket_updated' THEN
      RAISE EXCEPTION 'operation already used for different change' USING ERRCODE = '23505';
    END IF;
    RETURN v_audit.new_state;
  END IF;

  SELECT * INTO v_ticket FROM public.support_tickets WHERE id = p_ticket_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'support ticket not found' USING ERRCODE = '22023';
  END IF;

  IF p_expected_updated_at IS NOT NULL
     AND pg_catalog.date_trunc('milliseconds', v_ticket.updated_at) <> pg_catalog.date_trunc('milliseconds', p_expected_updated_at) THEN
    RAISE EXCEPTION 'support ticket changed concurrently' USING ERRCODE = '40001';
  END IF;

  IF p_status = 'awaiting_landlord'
     AND (v_ticket.status <> 'awaiting_landlord'
       OR v_ticket.reported_landlord_id IS NULL
       OR NULLIF(pg_catalog.btrim(v_ticket.landlord_inquiry_note), '') IS NULL
       OR v_ticket.landlord_inquiry_sent_at IS NULL) THEN
    RAISE EXCEPTION 'active landlord inquiry required' USING ERRCODE = '22023';
  END IF;

  v_is_return := v_ticket.status = 'escalated' AND p_status = 'in_progress';
  v_reason := pg_catalog.left(COALESCE(v_reason, v_response,
    CASE WHEN v_is_return THEN 'Returned to Customer Support.' ELSE 'Updated ticket status to ' || p_status END), 1000);
  v_next_priority := COALESCE(p_priority, v_ticket.priority);
  v_next_response := CASE
    WHEN v_is_return THEN v_ticket.admin_response
    WHEN COALESCE(p_clear_response, false) THEN NULL
    WHEN v_response IS NOT NULL THEN v_response
    ELSE v_ticket.admin_response
  END;
  v_resolved_at := CASE
    WHEN p_status IN ('resolved', 'closed') THEN COALESCE(v_ticket.resolved_at, v_now)
    ELSE NULL
  END;

  IF v_is_return THEN
    v_previous_notify_setting := pg_catalog.current_setting('app.skip_ticket_requester_notify', true);
    PERFORM pg_catalog.set_config('app.skip_ticket_requester_notify', '1', true);
  END IF;

  UPDATE public.support_tickets
  SET
    status = p_status,
    priority = v_next_priority,
    admin_response = v_next_response,
    assigned_admin_id = v_admin,
    resolved_at = v_resolved_at,
    updated_at = v_now
  WHERE id = p_ticket_id;

  IF v_is_return THEN
    -- Scope suppression to this update, even when the caller runs more SQL in the transaction.
    PERFORM pg_catalog.set_config('app.skip_ticket_requester_notify', v_previous_notify_setting, true);
  END IF;

  IF v_ticket.status = 'escalated' AND p_status IN ('in_progress', 'resolved', 'closed') THEN
    INSERT INTO public.notifications (recipient_id, actor_id, type, title, body, link, entity_type, entity_id)
    SELECT p.id, v_admin, 'support',
      CASE WHEN v_is_return THEN 'Escalated ticket returned by Admin' ELSE 'Escalated ticket updated by Admin' END,
      pg_catalog.left(COALESCE(v_response, v_reason), 120),
      '/support-desk/tickets?status=' || p_status || '&ticketId=' || p_ticket_id::text,
      'support_ticket', p_ticket_id
    FROM public.profiles p
    WHERE p.id = v_ticket.handled_by_support_id
      AND p.role IN ('customer_support', 'admin') AND NOT p.is_suspended AND p.id <> v_admin
      AND (NOT v_is_return OR p.id IS DISTINCT FROM v_ticket.user_id);
  END IF;

  v_result := pg_catalog.jsonb_build_object(
    'ticketId', p_ticket_id,
    'ticketNumber', v_ticket.ticket_number,
    'status', p_status,
    'priority', v_next_priority,
    'adminResponse', v_next_response,
    'resolvedAt', v_resolved_at,
    'updatedAt', v_now
  );

  INSERT INTO public.admin_audit_logs (
    operation_id, admin_id, action_type, target_type, target_id, previous_state, new_state, reason
  )
  VALUES (
    p_operation_id,
    v_admin,
    'support_ticket_updated',
    'support_ticket',
    p_ticket_id,
    pg_catalog.jsonb_build_object('status', v_ticket.status, 'priority', v_ticket.priority, 'adminResponse', v_ticket.admin_response),
    v_result,
    v_reason
  );

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public._abuse_report_json(uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.support_desk_act_on_ticket(uuid, uuid, text, text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.support_desk_act_on_abuse_report(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_list_abuse_reports(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_resolve_abuse_report(uuid, uuid, text, text, boolean, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_notify_on_support_ticket() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_update_support_ticket(uuid, uuid, text, text, text, text, timestamptz, boolean) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.support_desk_act_on_ticket(uuid, uuid, text, text, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_desk_act_on_abuse_report(uuid, uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_abuse_reports(text, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_resolve_abuse_report(uuid, uuid, text, text, boolean, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_support_ticket(uuid, uuid, text, text, text, text, timestamptz, boolean) TO authenticated, service_role;
