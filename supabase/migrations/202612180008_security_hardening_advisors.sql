-- ============================================================================
-- HOSTEL OS - Phase 8 Security Hardening Migration 0008
-- Fix mutable search_path on set_updated_at & lock down SECURITY DEFINER EXECUTE grants
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Revoke default PUBLIC and anon EXECUTE on all SECURITY DEFINER functions
REVOKE ALL ON FUNCTION public.app_is_platform_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.app_user_tenant_ids() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.app_has_tenant_role(uuid, public.app_role[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.app_has_permission(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.app_log_audit(uuid, text, text, text, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.register_hostel_tenant(text, text, text, text, text, text, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.super_admin_update_tenant_status(uuid, public.tenant_status, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_tenant_lifecycle_columns() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_plan_bed_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_plan_staff_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_plan_branch_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.next_resident_code(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_room_with_beds(uuid, uuid, uuid, uuid, text, text, integer, numeric, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admit_resident(uuid, uuid, uuid, text, text, text, text, text, text, date, numeric, numeric, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.transfer_resident_bed(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.checkout_resident(uuid, uuid, date, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.next_doc_number(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generate_monthly_invoices(uuid, date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_manual_payment(uuid, uuid, numeric, public.payment_method, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_overdue_late_fees(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_staff_attendance(uuid, uuid, public.attendance_event_type, text, boolean, boolean, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_resident_meal_availability(date, public.meal_type, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_inventory_transaction(uuid, uuid, text, numeric, numeric, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_platform_usage_summary() FROM PUBLIC, anon, authenticated;

-- Grant EXECUTE to authenticated users only on client-callable RPCs and RLS helper functions
GRANT EXECUTE ON FUNCTION public.app_is_platform_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_user_tenant_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_has_tenant_role(uuid, public.app_role[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_has_permission(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_log_audit(uuid, text, text, text, jsonb, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_hostel_tenant(text, text, text, text, text, text, text, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_update_tenant_status(uuid, public.tenant_status, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_room_with_beds(uuid, uuid, uuid, uuid, text, text, integer, numeric, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admit_resident(uuid, uuid, uuid, text, text, text, text, text, text, date, numeric, numeric, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_resident_bed(uuid, uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.checkout_resident(uuid, uuid, date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_monthly_invoices(uuid, date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_manual_payment(uuid, uuid, numeric, public.payment_method, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_overdue_late_fees(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_staff_attendance(uuid, uuid, public.attendance_event_type, text, boolean, boolean, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_resident_meal_availability(date, public.meal_type, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_inventory_transaction(uuid, uuid, text, numeric, numeric, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_platform_usage_summary() TO authenticated;
GRANT EXECUTE ON FUNCTION public.next_doc_number(uuid, text) TO service_role;
