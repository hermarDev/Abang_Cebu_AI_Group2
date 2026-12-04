\set ON_ERROR_STOP on
BEGIN;

INSERT INTO auth.users(id, raw_user_meta_data) VALUES
  ('e1100000-0000-4000-8000-000000000001', '{"role":"renter","full_name":"Support Notif Requester"}'),
  ('e1100000-0000-4000-8000-000000000002', '{"role":"renter","full_name":"Support Notif Admin"}'),
  ('e1100000-0000-4000-8000-000000000003', '{"role":"renter","full_name":"Support Notif CS Active"}'),
  ('e1100000-0000-4000-8000-000000000004', '{"role":"renter","full_name":"Support Notif CS Suspended"}'),
  ('e1100000-0000-4000-8000-000000000005', '{"role":"renter","full_name":"Support Notif Landlord"}');

UPDATE public.profiles SET role = 'verification_officer', is_suspended = false WHERE id = 'e1100000-0000-4000-8000-000000000001';
UPDATE public.profiles SET role = 'admin',                is_suspended = false WHERE id = 'e1100000-0000-4000-8000-000000000002';
UPDATE public.profiles SET role = 'customer_support',     is_suspended = false WHERE id = 'e1100000-0000-4000-8000-000000000003';
UPDATE public.profiles SET role = 'customer_support',     is_suspended = true  WHERE id = 'e1100000-0000-4000-8000-000000000004';
UPDATE public.profiles SET role = 'landlord',             is_suspended = false WHERE id = 'e1100000-0000-4000-8000-000000000005';

-- TEST 1: Creating an unescalated open support ticket notifies active customer_support, not admin or suspended CS
INSERT INTO public.support_tickets(
  id, operation_id, ticket_number, user_id, requester_name, requester_email, requester_role,
  category, subject, description, status, priority
) VALUES (
  'e2200000-0000-4000-8000-000000000001',
  'e3300000-0000-4000-8000-000000000001',
  'SUP-NOTIF-001',
  'e1100000-0000-4000-8000-000000000001',
  'Support Notif Requester',
  'requester@example.com',
  'verification_officer',
  'bug_report',
  'Unescalated support ticket',
  'This ticket has not been escalated by customer support yet.',
  'open',
  'normal'
);

DO $$
DECLARE
  v_admin_count integer;
  v_cs_active_count integer;
  v_cs_suspended_count integer;
BEGIN
  SELECT count(*) INTO v_admin_count
  FROM public.notifications
  WHERE recipient_id = 'e1100000-0000-4000-8000-000000000002'
    AND entity_type = 'support_ticket'
    AND entity_id = 'e2200000-0000-4000-8000-000000000001';
  IF v_admin_count <> 0 THEN
    RAISE EXCEPTION 'TEST 1 FAILED: admin expected 0 notifications for unescalated ticket, got %', v_admin_count;
  END IF;

  SELECT count(*) INTO v_cs_active_count
  FROM public.notifications
  WHERE recipient_id = 'e1100000-0000-4000-8000-000000000003'
    AND type = 'support'
    AND title = 'New support ticket'
    AND entity_type = 'support_ticket'
    AND entity_id = 'e2200000-0000-4000-8000-000000000001'
    AND link = '/support-desk/tickets?status=open&ticketId=e2200000-0000-4000-8000-000000000001';
  IF v_cs_active_count <> 1 THEN
    RAISE EXCEPTION 'TEST 1 FAILED: active customer_support expected 1 notification, got %', v_cs_active_count;
  END IF;

  SELECT count(*) INTO v_cs_suspended_count
  FROM public.notifications
  WHERE recipient_id = 'e1100000-0000-4000-8000-000000000004'
    AND entity_type = 'support_ticket'
    AND entity_id = 'e2200000-0000-4000-8000-000000000001';
  IF v_cs_suspended_count <> 0 THEN
    RAISE EXCEPTION 'TEST 1 FAILED: suspended customer_support expected 0 notifications, got %', v_cs_suspended_count;
  END IF;
END $$;

-- TEST 2: Non-escalation CS action (request_landlord_response) still does not notify admin
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1100000-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);

SELECT public.support_desk_act_on_ticket(
  'e2200000-0000-4000-8000-000000000001',
  'e3300000-0000-4000-8000-000000000002',
  'request_landlord_response',
  'Please clarify the reported issue with the renter.',
  'e1100000-0000-4000-8000-000000000005',
  NULL
);

RESET role;

DO $$
DECLARE v_admin_count integer;
BEGIN
  SELECT count(*) INTO v_admin_count
  FROM public.notifications
  WHERE recipient_id = 'e1100000-0000-4000-8000-000000000002'
    AND entity_type = 'support_ticket'
    AND entity_id = 'e2200000-0000-4000-8000-000000000001';
  IF v_admin_count <> 0 THEN
    RAISE EXCEPTION 'TEST 2 FAILED: admin expected 0 notifications before escalation, got %', v_admin_count;
  END IF;
END $$;

-- TEST 3: Escalating the ticket notifies active admin exactly once with Escalated Support Ticket
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1100000-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);

SELECT public.support_desk_act_on_ticket(
  'e2200000-0000-4000-8000-000000000001',
  'e3300000-0000-4000-8000-000000000003',
  'escalate_to_admin',
  'Escalating repeated policy violation for admin review.',
  NULL,
  'review'
);

RESET role;

DO $$
DECLARE v_admin_count integer;
BEGIN
  SELECT count(*) INTO v_admin_count
  FROM public.notifications
  WHERE recipient_id = 'e1100000-0000-4000-8000-000000000002'
    AND type = 'support'
    AND title = 'Escalated Support Ticket'
    AND entity_type = 'support_ticket'
    AND entity_id = 'e2200000-0000-4000-8000-000000000001'
    AND link = '/admin/reports?ticketId=e2200000-0000-4000-8000-000000000001';
  IF v_admin_count <> 1 THEN
    RAISE EXCEPTION 'TEST 3 FAILED: admin expected 1 escalated notification, got %', v_admin_count;
  END IF;
END $$;

-- TEST 4: A customer support requester gets no notification on submission, and an update names the support handler.
INSERT INTO auth.users(id, raw_user_meta_data) VALUES
  ('e1100000-0000-4000-8000-000000000006', '{"role":"renter","full_name":"Support Notif Handler"}');
UPDATE public.profiles SET role = 'customer_support', is_suspended = false
WHERE id = 'e1100000-0000-4000-8000-000000000006';

INSERT INTO public.support_tickets(
  id, operation_id, ticket_number, user_id, requester_name, requester_email, requester_role,
  category, subject, description, assigned_admin_id
) VALUES (
  'e2200000-0000-4000-8000-000000000002',
  'e3300000-0000-4000-8000-000000000004',
  'SUP-NOTIF-002',
  'e1100000-0000-4000-8000-000000000003',
  'Support Notif CS Active',
  'support@example.com',
  'customer_support',
  'bug_report',
  'Ticket from customer support',
  'Customer support is reporting an issue with the support desk.',
  NULL
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.notifications
    WHERE recipient_id = 'e1100000-0000-4000-8000-000000000003'
      AND entity_type = 'support_ticket'
      AND entity_id = 'e2200000-0000-4000-8000-000000000002'
  ) THEN
    RAISE EXCEPTION 'TEST 4 FAILED: customer support requester received a submission notification';
  END IF;
END $$;

UPDATE public.support_tickets
SET status = 'in_progress', handled_by_support_id = 'e1100000-0000-4000-8000-000000000006'
WHERE id = 'e2200000-0000-4000-8000-000000000002';

DO $$
DECLARE
  v_actor_id uuid;
BEGIN
  SELECT actor_id INTO STRICT v_actor_id
  FROM public.notifications
  WHERE recipient_id = 'e1100000-0000-4000-8000-000000000003'
    AND title = 'Support ticket updated'
    AND entity_type = 'support_ticket'
    AND entity_id = 'e2200000-0000-4000-8000-000000000002';
  IF v_actor_id IS DISTINCT FROM 'e1100000-0000-4000-8000-000000000006'::uuid THEN
    RAISE EXCEPTION 'TEST 4 FAILED: expected the support handler to be the update actor, got %', v_actor_id;
  END IF;
END $$;

-- TEST 5: Abuse reports notify active customer support first (not admin), and escalating notifies active admin.
INSERT INTO public.abuse_reports(
  id, operation_id, reporter_id, target_type, target_user_id, category, details
) VALUES (
  'e4400000-0000-4000-8000-000000000001',
  'e3300000-0000-4000-8000-000000000005',
  'e1100000-0000-4000-8000-000000000001',
  'account',
  'e1100000-0000-4000-8000-000000000005',
  'spam',
  'Account repeatedly sent unsolicited messages.'
);

DO $$
DECLARE
  v_admin_count integer;
  v_cs_active_count integer;
  v_cs_suspended_count integer;
  v_link text;
BEGIN
  SELECT
    count(*) FILTER (WHERE recipient_id = 'e1100000-0000-4000-8000-000000000002'),
    count(*) FILTER (WHERE recipient_id IN (
      'e1100000-0000-4000-8000-000000000003',
      'e1100000-0000-4000-8000-000000000006'
    )),
    count(*) FILTER (WHERE recipient_id = 'e1100000-0000-4000-8000-000000000004'),
    min(link)
  INTO v_admin_count, v_cs_active_count, v_cs_suspended_count, v_link
  FROM public.notifications
  WHERE entity_type = 'report'
    AND entity_id = 'e4400000-0000-4000-8000-000000000001';
  IF v_admin_count <> 0 OR v_cs_active_count <> 2 OR v_cs_suspended_count <> 0 THEN
    RAISE EXCEPTION 'TEST 5 FAILED: expected admin 0, active CS 2, suspended CS 0 report notifications, got %, %, %',
      v_admin_count, v_cs_active_count, v_cs_suspended_count;
  END IF;
  IF v_link IS DISTINCT FROM '/support-desk/tickets?view=reports&reportId=e4400000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'TEST 5 FAILED: unexpected CS abuse report link %', v_link;
  END IF;
END $$;

-- Escalating the abuse report as active CS notifies active admin.
SET LOCAL role = 'authenticated';
SELECT set_config('request.jwt.claims', '{"sub":"e1100000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT public.support_desk_act_on_abuse_report(
  'e4400000-0000-4000-8000-000000000001',
  'e3300000-0000-4000-8000-000000000006',
  'escalate_to_admin',
  'Repeated spam confirmed by CS; recommend account suspension.',
  'suspend_account'
);
RESET role;

DO $$
DECLARE
  v_admin_count integer;
BEGIN
  SELECT count(*)
  INTO v_admin_count
  FROM public.notifications
  WHERE recipient_id = 'e1100000-0000-4000-8000-000000000002'
    AND entity_type = 'report'
    AND entity_id = 'e4400000-0000-4000-8000-000000000001'
    AND title = 'Escalated abuse report'
    AND link = '/admin/reports?reportId=e4400000-0000-4000-8000-000000000001';
  IF v_admin_count <> 1 THEN
    RAISE EXCEPTION 'TEST 5B FAILED: expected 1 admin escalation notification, got %', v_admin_count;
  END IF;
END $$;

ROLLBACK;
