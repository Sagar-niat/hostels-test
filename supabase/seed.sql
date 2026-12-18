-- ============================================================================
-- HOSTEL OS - Development Seed Data (LOCAL DEVELOPMENT ONLY)
-- ============================================================================
-- Note: Subscription plans and canonical role_permissions are seeded idempotently
-- in migration 202612180001_core_tenancy_rbac.sql.
--
-- To bootstrap a local Platform Super Admin after signing up a user in Supabase Auth:
--   INSERT INTO public.user_roles (user_id, tenant_id, role, is_active)
--   SELECT id, NULL, 'platform_super_admin'::public.app_role, true
--   FROM auth.users
--   WHERE email = 'founder@your-domain.in'
--   ON CONFLICT DO NOTHING;
--
-- Never hardcode real credentials or production user passwords in seed files.
-- ============================================================================

INSERT INTO public.platform_settings (key, value)
VALUES
  ('support_contact', '{"email": "support@hostelos.local", "sla_hours": 24}'::jsonb),
  ('dpdp_notice_version', '{"version": "2026.1", "retention_years": 7}'::jsonb)
ON CONFLICT (key) DO NOTHING;
