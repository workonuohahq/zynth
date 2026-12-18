CREATE OR REPLACE FUNCTION public.zynth_admin_delete_notification_template(p_admin_id uuid, p_template_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v public.zynth_notification_templates;
BEGIN
  IF auth.uid() IS NULL
     OR auth.uid() IS DISTINCT FROM p_admin_id
     OR NOT public.zynth_has_role(auth.uid(),'admin')
     OR NOT EXISTS(SELECT 1 FROM public.users WHERE id=auth.uid() AND account_status='active') THEN
    RAISE EXCEPTION 'ADMIN_AUTHORIZATION_REQUIRED';
  END IF;

  SELECT * INTO v FROM public.zynth_notification_templates WHERE id=p_template_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'TEMPLATE_NOT_FOUND'; END IF;
  IF v.system_event THEN RAISE EXCEPTION 'SYSTEM_TEMPLATE_CANNOT_BE_DELETED'; END IF;

  DELETE FROM public.zynth_notification_templates WHERE id=p_template_id;

  INSERT INTO public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
  VALUES(auth.uid(),'notification_template_deleted','notification_template',p_template_id,
    jsonb_build_object('event_key',v.event_key,'name',v.name));

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.zynth_admin_set_notification_template(
  p_admin_id uuid,
  p_template_id uuid DEFAULT NULL::uuid,
  p_event_key text DEFAULT ''::text,
  p_name text DEFAULT ''::text,
  p_description text DEFAULT ''::text,
  p_category text DEFAULT 'custom'::text,
  p_title text DEFAULT ''::text,
  p_body text DEFAULT ''::text,
  p_notification_type text DEFAULT 'activity'::text,
  p_enabled boolean DEFAULT true,
  p_variables text[] DEFAULT '{}'::text[]
)
RETURNS public.zynth_notification_templates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v public.zynth_notification_templates;
  e text:=lower(trim(p_event_key));
BEGIN
  IF auth.uid() IS NULL
     OR auth.uid() IS DISTINCT FROM p_admin_id
     OR NOT public.zynth_has_role(auth.uid(),'admin')
     OR NOT EXISTS(SELECT 1 FROM public.users WHERE id=auth.uid() AND account_status='active') THEN
    RAISE EXCEPTION 'ADMIN_AUTHORIZATION_REQUIRED';
  END IF;

  IF e !~ '^[a-z0-9][a-z0-9_.-]{1,119}$' THEN RAISE EXCEPTION 'INVALID_EVENT_KEY'; END IF;
  IF length(trim(p_name))<2 OR length(trim(p_name))>120 THEN RAISE EXCEPTION 'INVALID_TEMPLATE_NAME'; END IF;
  IF length(trim(p_title))<1 OR length(trim(p_title))>160 THEN RAISE EXCEPTION 'INVALID_TEMPLATE_TITLE'; END IF;
  IF length(trim(p_body))<1 OR length(trim(p_body))>2000 THEN RAISE EXCEPTION 'INVALID_TEMPLATE_BODY'; END IF;

  IF p_template_id IS NULL THEN
    INSERT INTO public.zynth_notification_templates
      (event_key,name,description,category,title,body,notification_type,enabled,system_event,variables,updated_by)
    VALUES
      (e,trim(p_name),coalesce(trim(p_description),''),coalesce(nullif(trim(p_category),''),'custom'),
       trim(p_title),trim(p_body),coalesce(nullif(trim(p_notification_type),''),'activity'),
       coalesce(p_enabled,true),false,coalesce(p_variables,ARRAY[]::text[]),auth.uid())
    RETURNING * INTO v;
  ELSE
    UPDATE public.zynth_notification_templates
    SET event_key=e,name=trim(p_name),description=coalesce(trim(p_description),''),
        category=coalesce(nullif(trim(p_category),''),'custom'),title=trim(p_title),body=trim(p_body),
        notification_type=coalesce(nullif(trim(p_notification_type),''),'activity'),
        enabled=coalesce(p_enabled,true),variables=coalesce(p_variables,ARRAY[]::text[]),
        updated_by=auth.uid()
    WHERE id=p_template_id
    RETURNING * INTO v;
    IF NOT FOUND THEN RAISE EXCEPTION 'TEMPLATE_NOT_FOUND'; END IF;
  END IF;

  INSERT INTO public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
  VALUES(auth.uid(),case when p_template_id is null then 'notification_template_created' else 'notification_template_updated' end,
    'notification_template',v.id,jsonb_build_object('event_key',v.event_key,'enabled',v.enabled));

  RETURN v;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'EVENT_KEY_ALREADY_EXISTS';
END;
$function$;
