CREATE OR REPLACE FUNCTION private.zynth_guard_support_ticket_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.zynth_has_role(auth.uid(),'admin') THEN
    IF NEW.user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'SUPPORT_TICKET_OWNER_MISMATCH'; END IF;
    NEW.priority := 'normal'; NEW.status := 'open'; NEW.assigned_admin_id := NULL;
    NEW.user_unread_count := 0; NEW.admin_unread_count := 0;
    NEW.last_message_at := pg_catalog.now(); NEW.last_user_message_at := NULL; NEW.last_admin_message_at := NULL;
    NEW.created_at := pg_catalog.now(); NEW.updated_at := pg_catalog.now(); NEW.closed_at := NULL;
  END IF;
  IF char_length(pg_catalog.btrim(COALESCE(NEW.subject,'')))<3 OR char_length(NEW.subject)>160 THEN
    RAISE EXCEPTION 'INVALID_SUPPORT_SUBJECT';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.zynth_guard_support_ticket_owner_update()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $function$
BEGIN
  IF pg_catalog.pg_trigger_depth()>1 THEN RETURN NEW; END IF;
  IF auth.uid() IS NOT NULL AND OLD.user_id=auth.uid() AND NOT public.zynth_has_role(auth.uid(),'admin') THEN
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.ticket_number IS DISTINCT FROM OLD.ticket_number
      OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.subject IS DISTINCT FROM OLD.subject
      OR NEW.category IS DISTINCT FROM OLD.category OR NEW.priority IS DISTINCT FROM OLD.priority
      OR NEW.assigned_admin_id IS DISTINCT FROM OLD.assigned_admin_id
      OR NEW.last_message_at IS DISTINCT FROM OLD.last_message_at
      OR NEW.last_user_message_at IS DISTINCT FROM OLD.last_user_message_at
      OR NEW.last_admin_message_at IS DISTINCT FROM OLD.last_admin_message_at
      OR NEW.admin_unread_count IS DISTINCT FROM OLD.admin_unread_count
      OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'SUPPORT_TICKET_FIELD_NOT_ALLOWED';
    END IF;
    IF NEW.status NOT IN ('open','closed') THEN RAISE EXCEPTION 'INVALID_SUPPORT_TICKET_STATUS'; END IF;
    IF NEW.user_unread_count IS DISTINCT FROM OLD.user_unread_count AND NEW.user_unread_count<>0 THEN
      RAISE EXCEPTION 'INVALID_SUPPORT_UNREAD_COUNT';
    END IF;
    NEW.closed_at := CASE WHEN NEW.status='closed' THEN COALESCE(OLD.closed_at,pg_catalog.now()) ELSE NULL END;
    NEW.updated_at := pg_catalog.now();
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.zynth_guard_trader_rule_ack()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.zynth_has_role(auth.uid(),'admin') THEN
    IF NEW.trader_id IS DISTINCT FROM auth.uid() OR NOT public.zynth_has_role(auth.uid(),'trader') THEN
      RAISE EXCEPTION 'TRADER_REQUIRED';
    END IF;
    IF TG_OP='UPDATE' AND (NEW.trader_id IS DISTINCT FROM OLD.trader_id OR NEW.document_id IS DISTINCT FROM OLD.document_id) THEN
      RAISE EXCEPTION 'RULE_ACK_IDENTITY_IMMUTABLE';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.zynth_trader_rule_documents d WHERE d.id=NEW.document_id AND d.status='published') THEN
      RAISE EXCEPTION 'RULE_NOT_PUBLISHED';
    END IF;
    NEW.acknowledged_at := pg_catalog.now();
  END IF;
  RETURN NEW;
END;
$function$;
