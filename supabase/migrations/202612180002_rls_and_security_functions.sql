-- ============================================================================
-- HOSTEL OS - Phase 1 Migration 0002
-- Security Helper Functions, Onboarding RPCs & Strict Row Level Security (RLS)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Security Helper Functions (Server-Side Verified via auth.uid())
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.app_is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'platform_super_admin'
      AND ur.tenant_id IS NULL
      AND ur.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.app_user_tenant_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT DISTINCT ur.tenant_id
  FROM public.user_roles ur
  JOIN public.tenants t ON t.id = ur.tenant_id
  WHERE ur.user_id = auth.uid()
    AND ur.is_active = true
    AND ur.tenant_id IS NOT NULL
    AND (
      t.status = 'active'
      OR (t.status = 'pending_approval' AND ur.role = 'hostel_owner')
    );
$$;

CREATE OR REPLACE FUNCTION public.app_has_tenant_role(p_tenant_id uuid, p_roles public.app_role[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.tenants t ON t.id = ur.tenant_id
    WHERE ur.user_id = auth.uid()
      AND ur.tenant_id = p_tenant_id
      AND ur.role = ANY(p_roles)
      AND ur.is_active = true
      AND (
        t.status = 'active'
        OR (t.status = 'pending_approval' AND ur.role = 'hostel_owner')
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.app_has_permission(p_tenant_id uuid, p_permission text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.app_is_platform_admin()
  OR EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.tenants t ON t.id = ur.tenant_id
    JOIN public.role_permissions rp ON rp.role = ur.role
    WHERE ur.user_id = auth.uid()
      AND ur.tenant_id = p_tenant_id
      AND ur.is_active = true
      AND t.status = 'active'
      AND rp.permission = p_permission
  );
$$;

-- ----------------------------------------------------------------------------
-- Audit Logging Helper
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.app_log_audit(
  p_tenant_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_old_data jsonb DEFAULT NULL,
  p_new_data jsonb DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_log_id uuid;
  v_actor_role public.app_role;
BEGIN
  SELECT ur.role
  INTO v_actor_role
  FROM public.user_roles ur
  WHERE ur.user_id = auth.uid()
    AND ur.is_active = true
    AND (ur.tenant_id = p_tenant_id OR (ur.role = 'platform_super_admin' AND ur.tenant_id IS NULL))
  ORDER BY (ur.role = 'platform_super_admin') DESC
  LIMIT 1;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_user_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    old_data,
    new_data,
    metadata
  )
  VALUES (
    p_tenant_id,
    auth.uid(),
    v_actor_role,
    p_action,
    p_entity_type,
    p_entity_id,
    p_old_data,
    p_new_data,
    COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- Onboarding & Super Admin RPCs
-- ----------------------------------------------------------------------------

-- Hostel Owner registers a new hostel tenant (starts in pending_approval unless super admin approves)
CREATE OR REPLACE FUNCTION public.register_hostel_tenant(
  p_name text,
  p_slug text,
  p_owner_name text,
  p_contact_email text,
  p_contact_phone text,
  p_city text,
  p_state text,
  p_branch_name text DEFAULT 'Main Campus',
  p_plan_code text DEFAULT 'starter',
  p_dpdp_consent boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_tenant_id uuid;
  v_branch_id uuid;
  v_plan_id uuid;
  v_trial_days integer := 14;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT p_dpdp_consent THEN
    RAISE EXCEPTION 'DPDP data processing consent is required';
  END IF;

  SELECT id INTO v_plan_id
  FROM public.subscription_plans
  WHERE code = p_plan_code AND is_active = true
  LIMIT 1;

  IF v_plan_id IS NULL THEN
    RAISE EXCEPTION 'Selected subscription plan is invalid or inactive';
  END IF;

  SELECT COALESCE((value ->> 'days')::integer, 14)
  INTO v_trial_days
  FROM public.platform_settings
  WHERE key = 'default_trial_days';

  INSERT INTO public.tenants (
    name,
    slug,
    owner_name,
    contact_email,
    contact_phone,
    city,
    state,
    status,
    dpdp_consent_accepted_at,
    dpdp_dpo_email
  )
  VALUES (
    trim(p_name),
    lower(trim(p_slug)),
    trim(p_owner_name),
    lower(trim(p_contact_email)),
    trim(p_contact_phone),
    trim(p_city),
    trim(p_state),
    'pending_approval',
    now(),
    lower(trim(p_contact_email))
  )
  RETURNING id INTO v_tenant_id;

  INSERT INTO public.hostel_branches (
    tenant_id,
    name,
    code,
    city,
    state,
    phone,
    is_primary
  )
  VALUES (
    v_tenant_id,
    COALESCE(NULLIF(trim(p_branch_name), ''), 'Main Campus'),
    'MAIN',
    trim(p_city),
    trim(p_state),
    trim(p_contact_phone),
    true
  )
  RETURNING id INTO v_branch_id;

  INSERT INTO public.subscriptions (
    tenant_id,
    plan_id,
    status,
    billing_cycle,
    trial_ends_at,
    current_period_start,
    current_period_end
  )
  VALUES (
    v_tenant_id,
    v_plan_id,
    'trialing',
    'monthly',
    now() + make_interval(days => v_trial_days),
    now(),
    now() + make_interval(days => v_trial_days)
  );

  INSERT INTO public.user_roles (
    user_id,
    tenant_id,
    branch_id,
    role,
    is_active,
    granted_by
  )
  VALUES (
    v_user_id,
    v_tenant_id,
    v_branch_id,
    'hostel_owner',
    true,
    v_user_id
  );

  UPDATE public.profiles
  SET default_tenant_id = COALESCE(default_tenant_id, v_tenant_id)
  WHERE id = v_user_id;

  PERFORM public.app_log_audit(
    v_tenant_id,
    'tenant.registered',
    'tenants',
    v_tenant_id::text,
    NULL,
    jsonb_build_object('name', trim(p_name), 'slug', lower(trim(p_slug)), 'plan_code', p_plan_code)
  );

  RETURN v_tenant_id;
END;
$$;

-- Platform Super Admin updates tenant lifecycle status
CREATE OR REPLACE FUNCTION public.super_admin_update_tenant_status(
  p_tenant_id uuid,
  p_status public.tenant_status,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_old_status public.tenant_status;
BEGIN
  IF NOT public.app_is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform_super_admin role required';
  END IF;

  SELECT status INTO v_old_status
  FROM public.tenants
  WHERE id = p_tenant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant not found';
  END IF;

  UPDATE public.tenants
  SET status = p_status,
      approved_by = CASE WHEN p_status = 'active' AND approved_at IS NULL THEN auth.uid() ELSE approved_by END,
      approved_at = CASE WHEN p_status = 'active' AND approved_at IS NULL THEN now() ELSE approved_at END,
      suspended_reason = CASE WHEN p_status = 'suspended' THEN p_reason ELSE NULL END
  WHERE id = p_tenant_id;

  PERFORM public.app_log_audit(
    p_tenant_id,
    'tenant.status_updated',
    'tenants',
    p_tenant_id::text,
    jsonb_build_object('status', v_old_status),
    jsonb_build_object('status', p_status, 'reason', p_reason)
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- Enable Row Level Security on All Phase 1 Tables
-- ----------------------------------------------------------------------------
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hostel_branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- RLS Policies
-- ----------------------------------------------------------------------------

-- subscription_plans
CREATE POLICY "Plans readable by authenticated and anon users when active"
  ON public.subscription_plans FOR SELECT
  USING (is_active = true OR public.app_is_platform_admin());

CREATE POLICY "Super admins manage plans"
  ON public.subscription_plans FOR ALL
  USING (public.app_is_platform_admin())
  WITH CHECK (public.app_is_platform_admin());

-- tenants
CREATE POLICY "Super admin and tenant members can read tenants"
  ON public.tenants FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR id IN (SELECT public.app_user_tenant_ids())
  );

CREATE POLICY "Hostel owners can update non-lifecycle tenant details"
  ON public.tenants FOR UPDATE
  USING (
    public.app_is_platform_admin()
    OR public.app_has_tenant_role(id, ARRAY['hostel_owner']::public.app_role[])
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR public.app_has_tenant_role(id, ARRAY['hostel_owner']::public.app_role[])
  );

-- Prevent non-super-admin from changing tenant status or approval columns directly
CREATE OR REPLACE FUNCTION public.guard_tenant_lifecycle_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.app_is_platform_admin() THEN
    IF NEW.status IS DISTINCT FROM OLD.status
      OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
      OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
      OR NEW.suspended_reason IS DISTINCT FROM OLD.suspended_reason THEN
      RAISE EXCEPTION 'Only platform super admins may modify tenant lifecycle status';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_tenant_lifecycle ON public.tenants;
CREATE TRIGGER trg_guard_tenant_lifecycle
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.guard_tenant_lifecycle_columns();

-- subscriptions
CREATE POLICY "Read subscriptions for super admin or tenant finance/owner"
  ON public.subscriptions FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_tenant_role(tenant_id, ARRAY['hostel_owner', 'hostel_manager', 'accountant']::public.app_role[])
  );

CREATE POLICY "Super admin manages subscriptions"
  ON public.subscriptions FOR ALL
  USING (public.app_is_platform_admin())
  WITH CHECK (public.app_is_platform_admin());

-- hostel_branches
CREATE POLICY "Tenant members read branches"
  ON public.hostel_branches FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR tenant_id IN (SELECT public.app_user_tenant_ids())
  );

CREATE POLICY "Owner and manager manage branches"
  ON public.hostel_branches FOR ALL
  USING (
    public.app_is_platform_admin()
    OR public.app_has_tenant_role(tenant_id, ARRAY['hostel_owner', 'hostel_manager']::public.app_role[])
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR public.app_has_tenant_role(tenant_id, ARRAY['hostel_owner', 'hostel_manager']::public.app_role[])
  );

-- profiles
CREATE POLICY "Users read own profile or co-tenant staff/admins"
  ON public.profiles FOR SELECT
  USING (
    id = auth.uid()
    OR public.app_is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.user_roles ur_target
      WHERE ur_target.user_id = profiles.id
        AND ur_target.is_active = true
        AND ur_target.tenant_id IN (SELECT public.app_user_tenant_ids())
        AND public.app_has_tenant_role(
          ur_target.tenant_id,
          ARRAY['hostel_owner', 'hostel_manager', 'accountant', 'warden']::public.app_role[]
        )
    )
  );

CREATE POLICY "Users update own profile"
  ON public.profiles FOR UPDATE
  USING (id = auth.uid() OR public.app_is_platform_admin())
  WITH CHECK (id = auth.uid() OR public.app_is_platform_admin());

-- user_roles (strict anti-escalation)
CREATE POLICY "Users view own roles, tenant admins view tenant roles, super admin views all"
  ON public.user_roles FOR SELECT
  USING (
    user_id = auth.uid()
    OR public.app_is_platform_admin()
    OR (
      tenant_id IS NOT NULL
      AND public.app_has_tenant_role(tenant_id, ARRAY['hostel_owner', 'hostel_manager']::public.app_role[])
    )
  );

CREATE POLICY "Super admin manages all roles; tenant owner/manager manages non-super roles within tenant"
  ON public.user_roles FOR INSERT
  WITH CHECK (
    public.app_is_platform_admin()
    OR (
      tenant_id IS NOT NULL
      AND role NOT IN ('platform_super_admin', 'hostel_owner')
      AND public.app_has_tenant_role(tenant_id, ARRAY['hostel_owner', 'hostel_manager']::public.app_role[])
    )
    OR (
      tenant_id IS NOT NULL
      AND role = 'hostel_owner'
      AND public.app_has_tenant_role(tenant_id, ARRAY['hostel_owner']::public.app_role[])
    )
  );

CREATE POLICY "Update roles within strict tenant and hierarchy scope"
  ON public.user_roles FOR UPDATE
  USING (
    public.app_is_platform_admin()
    OR (
      tenant_id IS NOT NULL
      AND role <> 'platform_super_admin'
      AND public.app_has_tenant_role(tenant_id, ARRAY['hostel_owner', 'hostel_manager']::public.app_role[])
    )
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR (
      tenant_id IS NOT NULL
      AND role NOT IN ('platform_super_admin', 'hostel_owner')
      AND public.app_has_tenant_role(tenant_id, ARRAY['hostel_owner', 'hostel_manager']::public.app_role[])
    )
    OR (
      tenant_id IS NOT NULL
      AND role = 'hostel_owner'
      AND public.app_has_tenant_role(tenant_id, ARRAY['hostel_owner']::public.app_role[])
    )
  );

-- role_permissions
CREATE POLICY "Authenticated users read role permissions"
  ON public.role_permissions FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Super admin manages role permissions"
  ON public.role_permissions FOR ALL
  USING (public.app_is_platform_admin())
  WITH CHECK (public.app_is_platform_admin());

-- platform_settings
CREATE POLICY "Super admin manages platform settings"
  ON public.platform_settings FOR ALL
  USING (public.app_is_platform_admin())
  WITH CHECK (public.app_is_platform_admin());

-- support_tickets
CREATE POLICY "Tenant admins and super admin read support tickets"
  ON public.support_tickets FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_tenant_role(tenant_id, ARRAY['hostel_owner', 'hostel_manager']::public.app_role[])
  );

CREATE POLICY "Tenant admins create support tickets for own tenant"
  ON public.support_tickets FOR INSERT
  WITH CHECK (
    created_by = auth.uid()
    AND public.app_has_tenant_role(tenant_id, ARRAY['hostel_owner', 'hostel_manager']::public.app_role[])
  );

CREATE POLICY "Super admin updates support tickets"
  ON public.support_tickets FOR UPDATE
  USING (public.app_is_platform_admin())
  WITH CHECK (public.app_is_platform_admin());

-- audit_logs (immutable: SELECT only for authorized roles; inserts go via app_log_audit)
CREATE POLICY "Super admin and tenant owner/manager read audit logs"
  ON public.audit_logs FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR (
      tenant_id IS NOT NULL
      AND public.app_has_tenant_role(tenant_id, ARRAY['hostel_owner', 'hostel_manager']::public.app_role[])
    )
  );
