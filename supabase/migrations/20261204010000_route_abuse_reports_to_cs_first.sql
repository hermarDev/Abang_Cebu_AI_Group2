-- Route new abuse reports to customer_support first instead of admins.
-- Admins are notified only when customer_support escalates an abuse report
-- via public.support_desk_act_on_abuse_report(..., 'escalate_to_admin', ...).

BEGIN;

-- 1. Extend abuse_reports with CS triage columns and 'escalated' status.
DO $$
DECLARE
  v_constraint text;
BEGIN
  SELECT conname INTO v_constraint
  FROM pg_catalog.pg_constraint
  WHERE conrelid = 'public.abuse_reports'::regclass
    AND contype = 'c'
    AND pg_catalog.pg_get_constraintdef(oid) LIKE '%status%in_review%';

  IF v_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.abuse_reports DROP CONSTRAINT %I', v_constraint);
  END IF;
END $$;

ALTER TABLE public.abuse_reports
  ADD CONSTRAINT abuse_reports_status_check
    CHECK (status IN ('open', 'in_review', 'escalated', 'resolved', 'dismissed')),
  ADD COLUMN IF NOT EXISTS handled_by_support_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS escalated_to_admin_at timestamptz,
  ADD COLUMN IF NOT EXISTS escalation_reason text
    CHECK (escalation_reason IS NULL OR length(pg_catalog.btrim(escalation_reason)) <= 1000),
  ADD COLUMN IF NOT EXISTS recommended_admin_action text
    CHECK (recommended_admin_action IS NULL OR recommended_admin_action IN ('suspend_account', 'unpublish_listing', 'both', 'review'));

-- 2. Idempotency log for customer_support actions on abuse_reports.
CREATE TABLE IF NOT EXISTS public.abuse_report_operations (
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  operation_id uuid NOT NULL,
  report_id uuid NOT NULL REFERENCES public.abuse_reports(id) ON DELETE CASCADE,
  action text NOT NULL,
  response_payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (actor_id, operation_id)
);

ALTER TABLE public.abuse_report_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.abuse_report_operations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.abuse_report_operations TO service_role;

-- 3. Include CS triage metadata in the shared report JSON projection.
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
    'resolutionNote', r.resolution_note, 'resolvedBy', r.resolved_by, 'resolvedAt', r.resolved_at,
    'createdAt', r.created_at, 'updatedAt', r.updated_at)
    || CASE WHEN p_with_evidence THEN pg_catalog.jsonb_build_object('evidenceSnapshot', r.evidence_snapshot) ELSE '{}'::jsonb END
  FROM public.abuse_reports r
  LEFT JOIN public.profiles rp ON rp.id = r.reporter_id
  LEFT JOIN public.profiles tp ON tp.id = r.target_user_id
  LEFT JOIN public.profiles sp ON sp.id = r.handled_by_support_id
  WHERE r.id = p_report_id;
$$;

REVOKE ALL ON FUNCTION public._abuse_report_json(uuid, boolean) FROM PUBLIC, anon, authenticated;

-- 4. Route new abuse_reports notifications to active customer_support instead of admin.
CREATE OR REPLACE FUNCTION public.trg_notify_on_abuse_report()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_support_id uuid;
  v_body text;
BEGIN
  v_body := 'New abuse report under ' || replace(COALESCE(NEW.category, 'general'), '_', ' ') || '.';
  FOR v_support_id IN
    SELECT id
    FROM public.profiles
    WHERE role = 'customer_support'
      AND NOT is_suspended
      AND id IS DISTINCT FROM NEW.reporter_id
  LOOP
    INSERT INTO public.notifications (recipient_id, actor_id, type, title, body, link, entity_type, entity_id)
    VALUES (
      v_support_id,
      NEW.reporter_id,
      'report',
      'New abuse report',
      v_body,
      '/support-desk/tickets?view=reports&reportId=' || NEW.id::text,
      'report',
      NEW.id
    );
  END LOOP;

  RETURN NEW;
END;
$$;

-- 5. Support desk RPCs to list and triage abuse reports (escalate_to_admin notifies admins).
CREATE OR REPLACE FUNCTION public.support_desk_list_abuse_reports(
  p_status text DEFAULT NULL,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = v_actor AND p.role::text IN ('customer_support', 'admin') AND NOT p.is_suspended
  ) THEN
    RAISE EXCEPTION 'active support or admin required' USING ERRCODE = '42501';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('open', 'in_review', 'escalated', 'resolved', 'dismissed', 'all') THEN
    RAISE EXCEPTION 'invalid status' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(pg_catalog.jsonb_agg(public._abuse_report_json(t.id, false) ORDER BY t.created_at DESC, t.id ASC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT r.id, r.created_at FROM public.abuse_reports r
    WHERE p_status IS NULL OR p_status = 'all' OR r.status = p_status
    ORDER BY r.created_at DESC, r.id ASC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100) OFFSET GREATEST(COALESCE(p_offset, 0), 0)
  ) t;
  RETURN v_result;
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
      '/admin/reports',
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

REVOKE ALL ON FUNCTION public.support_desk_list_abuse_reports(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.support_desk_list_abuse_reports(text, integer, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.support_desk_act_on_abuse_report(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.support_desk_act_on_abuse_report(uuid, uuid, text, text, text) TO authenticated;

-- 6. Allow 'escalated' filter in admin_list_abuse_reports and count only escalated reports on admin dashboard.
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
    WHERE p_status IS NULL OR p_status = 'all' OR r.status = p_status
    ORDER BY r.created_at DESC, r.id ASC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100) OFFSET GREATEST(COALESCE(p_offset, 0), 0)
  ) t;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_abuse_reports(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_abuse_reports(text, integer, integer) TO authenticated;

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
    EXECUTE 'SELECT count(*)::int FROM public.support_tickets WHERE status IN (''open'', ''in_progress'', ''awaiting_landlord'', ''escalated'')' INTO v_open_support;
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

REVOKE ALL ON FUNCTION public.admin_dashboard_overview() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_dashboard_overview() TO authenticated;

COMMIT;
