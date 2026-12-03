-- Route new (unescalated) support ticket notifications to active customer_support
-- instead of admins. Admins are notified only when customer_support escalates a
-- ticket via public.support_desk_act_on_ticket('escalate_to_admin').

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
     AND (OLD.status IS DISTINCT FROM NEW.status OR OLD.admin_response IS DISTINCT FROM NEW.admin_response) THEN
    v_status_label := replace(NEW.status, '_', ' ');
    v_body := NEW.ticket_number || ' is now ' || v_status_label || '.';
    IF NEW.admin_response IS NOT NULL AND length(pg_catalog.btrim(NEW.admin_response)) > 0 THEN
      v_body := v_body || ' ' || pg_catalog.left(pg_catalog.btrim(NEW.admin_response), 90);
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
