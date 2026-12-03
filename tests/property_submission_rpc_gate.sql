\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  IF has_function_privilege('anon', 'public.submit_property_from_draft(uuid,uuid,bigint)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.submit_property_from_draft(uuid,uuid,bigint)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.submit_property_from_draft(uuid,uuid,bigint)', 'EXECUTE') THEN
    RAISE EXCEPTION 'submission RPC must be available only to authenticated application callers';
  END IF;
END $$;
ROLLBACK;
