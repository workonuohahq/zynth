CREATE OR REPLACE FUNCTION private.zynth_guard_support_ticket_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT private.is_active_admin() THEN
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
  IF auth.uid() IS NOT NULL AND OLD.user_id=auth.uid() AND NOT private.is_active_admin() THEN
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

REVOKE EXECUTE ON FUNCTION private.zynth_guard_support_ticket_insert() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.zynth_guard_support_ticket_insert() TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION private.zynth_guard_support_ticket_owner_update() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.zynth_guard_support_ticket_owner_update() TO authenticated, service_role;

DROP TRIGGER IF EXISTS zynth_guard_support_ticket_insert ON public.zynth_support_tickets;
CREATE TRIGGER zynth_guard_support_ticket_insert BEFORE INSERT ON public.zynth_support_tickets
FOR EACH ROW EXECUTE FUNCTION private.zynth_guard_support_ticket_insert();
DROP TRIGGER IF EXISTS zynth_guard_support_ticket_owner_update ON public.zynth_support_tickets;
CREATE TRIGGER zynth_guard_support_ticket_owner_update BEFORE UPDATE ON public.zynth_support_tickets
FOR EACH ROW EXECUTE FUNCTION private.zynth_guard_support_ticket_owner_update();

DROP POLICY IF EXISTS support_tickets_insert ON public.zynth_support_tickets;
CREATE POLICY support_tickets_insert ON public.zynth_support_tickets FOR INSERT TO authenticated
WITH CHECK (user_id=(SELECT auth.uid()) AND priority='normal' AND status='open' AND assigned_admin_id IS NULL
  AND user_unread_count=0 AND admin_unread_count=0 AND closed_at IS NULL);

DROP POLICY IF EXISTS support_tickets_select ON public.zynth_support_tickets;
CREATE POLICY support_tickets_select ON public.zynth_support_tickets FOR SELECT TO authenticated
USING (user_id=(SELECT auth.uid()) OR private.is_active_admin());

DROP POLICY IF EXISTS support_tickets_update ON public.zynth_support_tickets;
CREATE POLICY support_tickets_update ON public.zynth_support_tickets FOR UPDATE TO authenticated
USING (user_id=(SELECT auth.uid()) OR private.is_active_admin())
WITH CHECK (user_id=(SELECT auth.uid()) OR private.is_active_admin());

DROP POLICY IF EXISTS support_messages_insert ON public.zynth_support_messages;
CREATE POLICY support_messages_insert ON public.zynth_support_messages FOR INSERT TO authenticated
WITH CHECK (sender_user_id=(SELECT auth.uid()) AND (
  (sender_role='user' AND NOT is_internal AND EXISTS (
    SELECT 1 FROM public.zynth_support_tickets t WHERE t.id=zynth_support_messages.ticket_id AND t.user_id=(SELECT auth.uid())
  ))
  OR (sender_role='admin' AND private.is_active_admin())
));

DROP POLICY IF EXISTS support_messages_select ON public.zynth_support_messages;
CREATE POLICY support_messages_select ON public.zynth_support_messages FOR SELECT TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.zynth_support_tickets t WHERE t.id=zynth_support_messages.ticket_id
    AND (t.user_id=(SELECT auth.uid()) OR private.is_active_admin()))
  AND (NOT is_internal OR private.is_active_admin())
);

REVOKE ALL PRIVILEGES ON TABLE public.zynth_support_tickets FROM PUBLIC, anon;
REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.zynth_support_tickets FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.zynth_support_tickets TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_support_tickets TO service_role;
