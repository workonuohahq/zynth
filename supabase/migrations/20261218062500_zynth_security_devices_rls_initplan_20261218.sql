DROP POLICY IF EXISTS security_devices_owner_update ON public.zynth_security_devices;
CREATE POLICY security_devices_owner_update
ON public.zynth_security_devices
FOR UPDATE
TO authenticated
USING ((SELECT auth.uid()) = user_id)
WITH CHECK ((SELECT auth.uid()) = user_id);
