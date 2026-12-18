-- ============================================================================
-- HOSTEL OS - Phase 1 Migration 0001
-- Core Multi-Tenancy, Subscriptions, Identity, RBAC & Audit Foundation
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Enums
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM (
    'platform_super_admin',
    'hostel_owner',
    'hostel_manager',
    'accountant',
    'warden',
    'kitchen_staff',
    'maintenance_staff',
    'resident'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.tenant_status AS ENUM (
    'pending_approval',
    'active',
    'suspended',
    'archived'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.subscription_status AS ENUM (
    'trialing',
    'active',
    'past_due',
    'cancelled',
    'expired'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.billing_cycle AS ENUM (
    'monthly',
    'annual'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.ticket_priority AS ENUM (
    'low',
    'medium',
    'high',
    'urgent'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.ticket_status AS ENUM (
    'open',
    'in_progress',
    'waiting_on_tenant',
    'resolved',
    'closed'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- Timestamp Helper
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. Subscription Plans (DB-driven limits, never hardcoded)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  monthly_price_inr numeric(10, 2) NOT NULL CHECK (monthly_price_inr >= 0),
  annual_price_inr numeric(10, 2) NOT NULL CHECK (annual_price_inr >= 0),
  max_beds integer NOT NULL CHECK (max_beds > 0),
  max_staff integer NOT NULL CHECK (max_staff > 0),
  max_branches integer NOT NULL CHECK (max_branches > 0),
  features jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_subscription_plans_updated_at
  BEFORE UPDATE ON public.subscription_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Tenants (Hostel Organizations)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  legal_name text,
  owner_name text NOT NULL CHECK (char_length(trim(owner_name)) >= 2),
  contact_email text NOT NULL,
  contact_phone text NOT NULL,
  city text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT '',
  gstin text,
  status public.tenant_status NOT NULL DEFAULT 'pending_approval',
  dpdp_consent_accepted_at timestamptz,
  dpdp_dpo_email text,
  approved_by uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  suspended_reason text,
  settings jsonb NOT NULL DEFAULT '{
    "currency": "INR",
    "timezone": "Asia/Kolkata",
    "meal_cutoff_hours": 2,
    "qr_attendance_enabled": false,
    "online_payments_enabled": false
  }'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tenants_status ON public.tenants(status);

CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Subscriptions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.subscription_plans(id),
  status public.subscription_status NOT NULL DEFAULT 'trialing',
  billing_cycle public.billing_cycle NOT NULL DEFAULT 'monthly',
  trial_ends_at timestamptz,
  current_period_start timestamptz NOT NULL DEFAULT now(),
  current_period_end timestamptz NOT NULL,
  auto_renew boolean NOT NULL DEFAULT true,
  external_subscription_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_tenant_id ON public.subscriptions(tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_one_current_per_tenant
  ON public.subscriptions(tenant_id)
  WHERE status IN ('trialing', 'active', 'past_due');

CREATE TRIGGER trg_subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Hostel Branches
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hostel_branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  code text NOT NULL,
  address text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT '',
  pincode text NOT NULL DEFAULT '',
  phone text,
  is_primary boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code),
  UNIQUE (id, tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_hostel_branches_tenant_id ON public.hostel_branches(tenant_id);

CREATE TRIGGER trg_hostel_branches_updated_at
  BEFORE UPDATE ON public.hostel_branches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. User Profiles (DPDP-minimal: no Aadhaar/government ID fields)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  avatar_url text,
  default_tenant_id uuid REFERENCES public.tenants(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Create profile safely on auth.users signup (never auto-assign elevated roles)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, phone)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', split_part(COALESCE(NEW.email, ''), '@', 1)),
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'phone', '')
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      full_name = CASE WHEN public.profiles.full_name = '' THEN EXCLUDED.full_name ELSE public.profiles.full_name END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 6. User Roles & Permissions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid,
  role public.app_role NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  granted_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_role_tenant_scope CHECK (
    (role = 'platform_super_admin' AND tenant_id IS NULL AND branch_id IS NULL)
    OR
    (role <> 'platform_super_admin' AND tenant_id IS NOT NULL)
  ),
  CONSTRAINT fk_user_roles_branch_tenant
    FOREIGN KEY (branch_id, tenant_id) REFERENCES public.hostel_branches(id, tenant_id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_roles_unique_platform
  ON public.user_roles(user_id, role)
  WHERE tenant_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_roles_unique_tenant
  ON public.user_roles(user_id, tenant_id, role)
  WHERE tenant_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles(user_id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_user_roles_tenant_id ON public.user_roles(tenant_id) WHERE is_active = true;

CREATE TRIGGER trg_user_roles_updated_at
  BEFORE UPDATE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role public.app_role NOT NULL,
  permission text NOT NULL,
  description text NOT NULL DEFAULT '',
  PRIMARY KEY (role, permission)
);

-- ----------------------------------------------------------------------------
-- 7. Platform Settings & Tenant Support Tickets
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  subject text NOT NULL CHECK (char_length(trim(subject)) >= 3),
  description text NOT NULL,
  priority public.ticket_priority NOT NULL DEFAULT 'medium',
  status public.ticket_status NOT NULL DEFAULT 'open',
  assigned_to uuid REFERENCES auth.users(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_tenant_id ON public.support_tickets(tenant_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON public.support_tickets(status);

CREATE TRIGGER trg_support_tickets_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. Immutable Audit Logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE SET NULL,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_role public.app_role,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  old_data jsonb,
  new_data jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_created ON public.audit_logs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);

-- ----------------------------------------------------------------------------
-- 9. Seed Configurable Subscription Plans & Canonical Permissions
-- ----------------------------------------------------------------------------
INSERT INTO public.subscription_plans (code, name, description, monthly_price_inr, annual_price_inr, max_beds, max_staff, max_branches, features, sort_order)
VALUES
  (
    'starter',
    'Starter',
    'Essential hostel operations for single-building hostels and PGs up to 75 beds.',
    1499.00,
    14990.00,
    75,
    8,
    1,
    '{"qr_attendance": false, "whatsapp_notifications": false, "razorpay_online": true, "excel_exports": true, "custom_roles": false}'::jsonb,
    1
  ),
  (
    'professional',
    'Professional',
    'Full-suite automation with mess planning, QR attendance, Razorpay & WhatsApp alerts.',
    3499.00,
    34990.00,
    300,
    25,
    3,
    '{"qr_attendance": true, "whatsapp_notifications": true, "razorpay_online": true, "excel_exports": true, "custom_roles": true}'::jsonb,
    2
  ),
  (
    'enterprise',
    'Enterprise',
    'Multi-branch hostel networks with unlimited scale, priority support, and audit exports.',
    7999.00,
    79990.00,
    2500,
    150,
    25,
    '{"qr_attendance": true, "whatsapp_notifications": true, "razorpay_online": true, "excel_exports": true, "custom_roles": true, "dedicated_support": true}'::jsonb,
    3
  )
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role, permission, description)
VALUES
  -- Platform Super Admin
  ('platform_super_admin', 'platform.tenants.manage', 'Approve, suspend, and manage all hostel tenants'),
  ('platform_super_admin', 'platform.plans.manage', 'Manage subscription plans and limits'),
  ('platform_super_admin', 'platform.audit.read', 'View platform-wide audit logs and telemetry'),
  -- Hostel Owner
  ('hostel_owner', 'tenant.settings.manage', 'Manage hostel profile, branches, and configuration'),
  ('hostel_owner', 'staff.manage', 'Invite, assign roles, and manage hostel staff'),
  ('hostel_owner', 'rooms.manage', 'Manage buildings, floors, rooms, and beds'),
  ('hostel_owner', 'residents.manage', 'Admit, edit, transfer, and check out residents'),
  ('hostel_owner', 'fees.manage', 'Configure fee structures, generate invoices, record payments'),
  ('hostel_owner', 'attendance.manage', 'Record/correct entry-exit and approve leave requests'),
  ('hostel_owner', 'mess.manage', 'Manage menus, view meal counts, record consumption'),
  ('hostel_owner', 'complaints.manage', 'Assign and resolve maintenance and resident complaints'),
  ('hostel_owner', 'inventory.manage', 'Manage inventory stock, vendors, and expenses'),
  ('hostel_owner', 'announcements.manage', 'Publish announcements and dispatch notifications'),
  ('hostel_owner', 'reports.read', 'View and export hostel operational and financial reports'),
  -- Hostel Manager
  ('hostel_manager', 'staff.manage', 'Manage operational staff schedules and non-owner roles'),
  ('hostel_manager', 'rooms.manage', 'Manage rooms, beds, and maintenance blocks'),
  ('hostel_manager', 'residents.manage', 'Admit, edit, transfer, and check out residents'),
  ('hostel_manager', 'fees.manage', 'Generate invoices and record payments'),
  ('hostel_manager', 'attendance.manage', 'Record/correct entry-exit and approve leave requests'),
  ('hostel_manager', 'mess.manage', 'Manage menus, view meal counts, record consumption'),
  ('hostel_manager', 'complaints.manage', 'Assign and resolve complaints'),
  ('hostel_manager', 'inventory.manage', 'Manage inventory, vendors, and expenses'),
  ('hostel_manager', 'announcements.manage', 'Publish announcements'),
  ('hostel_manager', 'reports.read', 'View and export reports'),
  -- Accountant
  ('accountant', 'fees.manage', 'Manage fee structures, invoices, payments, and settlements'),
  ('accountant', 'inventory.manage', 'Record purchases, vendors, and expenses'),
  ('accountant', 'reports.read', 'View and export financial reports'),
  -- Warden
  ('warden', 'residents.read', 'View resident directory and room allocations'),
  ('warden', 'attendance.manage', 'Verify entry/exit, approve leave requests, correct records'),
  ('warden', 'complaints.manage', 'Triage and update complaints'),
  ('warden', 'announcements.manage', 'Send hostel notices'),
  -- Kitchen Staff
  ('kitchen_staff', 'mess.manage', 'Configure daily menus, view expected counts, log consumption'),
  -- Maintenance Staff
  ('maintenance_staff', 'complaints.manage', 'Update assigned maintenance tickets'),
  ('maintenance_staff', 'inventory.read', 'View equipment and maintenance supplies'),
  -- Resident
  ('resident', 'resident.self.read', 'View own profile, room allocation, and announcements'),
  ('resident', 'resident.attendance.self', 'Submit outpass requests and view own attendance'),
  ('resident', 'resident.mess.self', 'View menus and mark meal availability'),
  ('resident', 'resident.fees.self', 'View own invoices, receipts, and initiate online payment'),
  ('resident', 'resident.complaints.self', 'Submit and track own complaints')
ON CONFLICT (role, permission) DO NOTHING;

INSERT INTO public.platform_settings (key, value)
VALUES
  ('default_trial_days', '{"days": 14}'::jsonb),
  ('dpdp_notice_version', '{"version": "2026.1", "url": "/privacy"}'::jsonb)
ON CONFLICT (key) DO NOTHING;
