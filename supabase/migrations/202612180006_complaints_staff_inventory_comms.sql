-- ============================================================================
-- HOSTEL OS - Phase 5 Migration 0006
-- Complaints, Staff, Inventory, Vendors, Expenses, Announcements & Notifications
-- ============================================================================

DO $$ BEGIN
  CREATE TYPE public.complaint_status AS ENUM ('open', 'assigned', 'in_progress', 'resolved', 'closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.complaint_priority AS ENUM ('low', 'medium', 'high', 'urgent');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 1. Staff Management
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  email text NOT NULL,
  phone text NOT NULL,
  designation text NOT NULL,
  department text NOT NULL CHECK (department IN ('administration', 'accounts', 'warden', 'kitchen', 'maintenance', 'security', 'housekeeping')),
  role public.app_role NOT NULL CHECK (role IN ('hostel_manager', 'accountant', 'warden', 'kitchen_staff', 'maintenance_staff')),
  duty_schedule jsonb NOT NULL DEFAULT '{"shift": "General (09:00-18:00)", "weekly_off": "Sunday"}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  joined_on date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, email),
  FOREIGN KEY (branch_id, tenant_id) REFERENCES public.hostel_branches(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_staff_tenant ON public.staff(tenant_id, is_active);
CREATE TRIGGER trg_staff_updated_at BEFORE UPDATE ON public.staff
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_plan_staff_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max_staff integer;
  v_current_staff integer;
BEGIN
  SELECT sp.max_staff INTO v_max_staff
  FROM public.subscriptions s
  JOIN public.subscription_plans sp ON sp.id = s.plan_id
  WHERE s.tenant_id = NEW.tenant_id AND s.status IN ('trialing', 'active', 'past_due')
  ORDER BY s.created_at DESC
  LIMIT 1;

  IF v_max_staff IS NOT NULL THEN
    SELECT count(*) INTO v_current_staff
    FROM public.staff
    WHERE tenant_id = NEW.tenant_id AND is_active = true;
    IF v_current_staff >= v_max_staff THEN
      RAISE EXCEPTION 'Plan limit reached: your current subscription allows up to % active staff members', v_max_staff;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_plan_staff_limit ON public.staff;
CREATE TRIGGER trg_enforce_plan_staff_limit
  BEFORE INSERT ON public.staff
  FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_staff_limit();

-- ----------------------------------------------------------------------------
-- 2. Complaints & Maintenance Updates
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resident_id uuid NOT NULL,
  room_id uuid,
  category text NOT NULL CHECK (category IN ('water', 'electricity', 'room_maintenance', 'wifi', 'cleaning', 'food_quality', 'security', 'other')),
  title text NOT NULL CHECK (char_length(trim(title)) >= 3),
  description text NOT NULL,
  priority public.complaint_priority NOT NULL DEFAULT 'medium',
  status public.complaint_status NOT NULL DEFAULT 'open',
  assigned_to_staff_id uuid,
  photo_paths text[] NOT NULL DEFAULT '{}',
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (resident_id, tenant_id) REFERENCES public.residents(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (room_id, tenant_id) REFERENCES public.rooms(id, tenant_id) ON DELETE SET NULL,
  FOREIGN KEY (assigned_to_staff_id, tenant_id) REFERENCES public.staff(id, tenant_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_complaints_tenant_status ON public.complaints(tenant_id, status, priority);
CREATE TRIGGER trg_complaints_updated_at BEFORE UPDATE ON public.complaints
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.complaint_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  complaint_id uuid NOT NULL,
  author_user_id uuid REFERENCES auth.users(id),
  is_internal_note boolean NOT NULL DEFAULT false,
  status_changed_to public.complaint_status,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (complaint_id, tenant_id) REFERENCES public.complaints(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_complaint_updates_complaint ON public.complaint_updates(complaint_id, created_at);

-- ----------------------------------------------------------------------------
-- 3. Vendors, Inventory & Expenses
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vendors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'general',
  contact_name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  email text,
  gstin text,
  address text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id)
);

CREATE TRIGGER trg_vendors_updated_at BEFORE UPDATE ON public.vendors
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('food', 'cleaning', 'equipment', 'furniture', 'electrical', 'other')),
  unit text NOT NULL DEFAULT 'pcs',
  current_stock numeric(12, 2) NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  low_stock_threshold numeric(12, 2) NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  unit_cost_inr numeric(10, 2) NOT NULL DEFAULT 0 CHECK (unit_cost_inr >= 0),
  preferred_vendor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, name),
  FOREIGN KEY (preferred_vendor_id, tenant_id) REFERENCES public.vendors(id, tenant_id) ON DELETE SET NULL
);

CREATE TRIGGER trg_inventory_items_updated_at BEFORE UPDATE ON public.inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.inventory_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  item_id uuid NOT NULL,
  txn_type text NOT NULL CHECK (txn_type IN ('stock_in', 'stock_out', 'adjustment')),
  quantity numeric(12, 2) NOT NULL CHECK (quantity > 0),
  unit_cost_inr numeric(10, 2) NOT NULL DEFAULT 0,
  vendor_id uuid,
  notes text NOT NULL DEFAULT '',
  recorded_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (item_id, tenant_id) REFERENCES public.inventory_items(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (vendor_id, tenant_id) REFERENCES public.vendors(id, tenant_id) ON DELETE SET NULL
);

CREATE OR REPLACE FUNCTION public.record_inventory_transaction(
  p_tenant_id uuid,
  p_item_id uuid,
  p_txn_type text,
  p_quantity numeric,
  p_unit_cost_inr numeric DEFAULT 0,
  p_vendor_id uuid DEFAULT NULL,
  p_notes text DEFAULT ''
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_item record;
  v_next_stock numeric(12, 2);
  v_txn_id uuid;
BEGIN
  IF NOT public.app_has_permission(p_tenant_id, 'inventory.manage') THEN
    RAISE EXCEPTION 'Forbidden: inventory.manage permission required';
  END IF;

  IF p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than zero';
  END IF;

  SELECT * INTO v_item
  FROM public.inventory_items
  WHERE id = p_item_id AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inventory item not found';
  END IF;

  IF p_txn_type = 'stock_in' THEN
    v_next_stock := v_item.current_stock + p_quantity;
  ELSIF p_txn_type = 'stock_out' THEN
    v_next_stock := v_item.current_stock - p_quantity;
    IF v_next_stock < 0 THEN
      RAISE EXCEPTION 'Insufficient stock: available % %', v_item.current_stock, v_item.unit;
    END IF;
  ELSIF p_txn_type = 'adjustment' THEN
    v_next_stock := p_quantity;
  ELSE
    RAISE EXCEPTION 'Invalid inventory transaction type';
  END IF;

  UPDATE public.inventory_items
  SET current_stock = v_next_stock,
      unit_cost_inr = CASE WHEN p_unit_cost_inr > 0 THEN p_unit_cost_inr ELSE unit_cost_inr END
  WHERE id = v_item.id;

  INSERT INTO public.inventory_transactions (
    tenant_id, item_id, txn_type, quantity, unit_cost_inr, vendor_id, notes, recorded_by
  )
  VALUES (
    p_tenant_id, p_item_id, p_txn_type, p_quantity, COALESCE(p_unit_cost_inr, 0), p_vendor_id, COALESCE(p_notes, ''), auth.uid()
  )
  RETURNING id INTO v_txn_id;

  RETURN v_txn_id;
END;
$$;

CREATE TABLE IF NOT EXISTS public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL,
  vendor_id uuid,
  category text NOT NULL,
  description text NOT NULL,
  amount_inr numeric(12, 2) NOT NULL CHECK (amount_inr > 0),
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  payment_method text NOT NULL DEFAULT 'upi',
  receipt_ref text NOT NULL DEFAULT '',
  recorded_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (branch_id, tenant_id) REFERENCES public.hostel_branches(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (vendor_id, tenant_id) REFERENCES public.vendors(id, tenant_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_expenses_tenant_date ON public.expenses(tenant_id, expense_date DESC);

-- ----------------------------------------------------------------------------
-- 4. Announcements & Multi-Channel Notifications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) >= 2),
  body text NOT NULL,
  category text NOT NULL DEFAULT 'general' CHECK (category IN ('general', 'emergency', 'menu', 'fees', 'rules')),
  target_audience text NOT NULL DEFAULT 'all' CHECK (target_audience IN ('all', 'residents', 'staff')),
  is_pinned boolean NOT NULL DEFAULT false,
  published_by uuid REFERENCES auth.users(id),
  published_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_announcements_tenant_date ON public.announcements(tenant_id, published_at DESC);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  dedupe_key text UNIQUE,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(recipient_user_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  in_app_enabled boolean NOT NULL DEFAULT true,
  email_enabled boolean NOT NULL DEFAULT true,
  push_enabled boolean NOT NULL DEFAULT false,
  whatsapp_enabled boolean NOT NULL DEFAULT false,
  push_subscription jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notification_delivery_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  notification_id uuid REFERENCES public.notifications(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('in_app', 'email', 'push', 'whatsapp')),
  provider_name text NOT NULL DEFAULT 'internal',
  status text NOT NULL CHECK (status IN ('queued', 'sent', 'failed', 'awaiting_credentials')),
  provider_response jsonb NOT NULL DEFAULT '{}'::jsonb,
  retry_count integer NOT NULL DEFAULT 0,
  next_retry_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_delivery_logs_status ON public.notification_delivery_logs(status, created_at DESC);

-- ----------------------------------------------------------------------------
-- 5. Row Level Security & Complaint Photos Bucket
-- ----------------------------------------------------------------------------
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaint_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_delivery_logs ENABLE ROW LEVEL SECURITY;

-- Staff
CREATE POLICY "Tenant staff read staff directory" ON public.staff FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'staff.manage')
    OR public.app_has_permission(tenant_id, 'complaints.manage')
    OR user_id = auth.uid()
  );
CREATE POLICY "Staff managers manage staff" ON public.staff FOR ALL
  USING (public.app_has_permission(tenant_id, 'staff.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'staff.manage'));

-- Complaints (Residents see only own complaints; internal notes hidden from residents)
CREATE POLICY "Staff and self read complaints" ON public.complaints FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'complaints.manage')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = complaints.resident_id AND r.user_id = auth.uid())
  );
CREATE POLICY "Residents insert own complaints" ON public.complaints FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.residents r
      WHERE r.id = complaints.resident_id
        AND r.tenant_id = complaints.tenant_id
        AND r.user_id = auth.uid()
        AND r.status = 'active'
    )
  );
CREATE POLICY "Complaint staff update complaints" ON public.complaints FOR UPDATE
  USING (public.app_has_permission(tenant_id, 'complaints.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'complaints.manage'));

CREATE POLICY "Staff see all updates; residents see non-internal updates" ON public.complaint_updates FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'complaints.manage')
    OR (
      is_internal_note = false
      AND EXISTS (
        SELECT 1 FROM public.complaints c
        JOIN public.residents r ON r.id = c.resident_id
        WHERE c.id = complaint_updates.complaint_id AND r.user_id = auth.uid()
      )
    )
  );
CREATE POLICY "Staff insert complaint updates" ON public.complaint_updates FOR INSERT
  WITH CHECK (public.app_has_permission(tenant_id, 'complaints.manage'));

-- Vendors, Inventory, Expenses
CREATE POLICY "Inventory staff manage vendors" ON public.vendors FOR ALL
  USING (public.app_has_permission(tenant_id, 'inventory.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'inventory.manage'));

CREATE POLICY "Inventory readers view items" ON public.inventory_items FOR SELECT
  USING (public.app_has_permission(tenant_id, 'inventory.manage') OR public.app_has_permission(tenant_id, 'inventory.read'));
CREATE POLICY "Inventory managers manage items" ON public.inventory_items FOR ALL
  USING (public.app_has_permission(tenant_id, 'inventory.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'inventory.manage'));

CREATE POLICY "Inventory managers read transactions" ON public.inventory_transactions FOR SELECT
  USING (public.app_has_permission(tenant_id, 'inventory.manage'));

CREATE POLICY "Inventory and finance staff manage expenses" ON public.expenses FOR ALL
  USING (public.app_has_permission(tenant_id, 'inventory.manage') OR public.app_has_permission(tenant_id, 'fees.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'inventory.manage') OR public.app_has_permission(tenant_id, 'fees.manage'));

-- Announcements & Notifications
CREATE POLICY "Tenant members read announcements" ON public.announcements FOR SELECT
  USING (public.app_is_platform_admin() OR tenant_id IN (SELECT public.app_user_tenant_ids()));
CREATE POLICY "Announcement managers manage announcements" ON public.announcements FOR ALL
  USING (public.app_has_permission(tenant_id, 'announcements.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'announcements.manage'));

CREATE POLICY "Users read and mark own notifications" ON public.notifications FOR SELECT
  USING (recipient_user_id = auth.uid() OR public.app_is_platform_admin());
CREATE POLICY "Users update read state of own notifications" ON public.notifications FOR UPDATE
  USING (recipient_user_id = auth.uid())
  WITH CHECK (recipient_user_id = auth.uid());

CREATE POLICY "Users manage own notification preferences" ON public.notification_preferences FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Super admin and tenant owners read delivery logs" ON public.notification_delivery_logs FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR (tenant_id IS NOT NULL AND public.app_has_permission(tenant_id, 'announcements.manage'))
  );

-- Private Bucket for Complaint Photos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'complaint-photos',
  'complaint-photos',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Tenant users read own complaint photos"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'complaint-photos'
    AND (
      public.app_is_platform_admin()
      OR (split_part(name, '/', 1))::uuid IN (SELECT public.app_user_tenant_ids())
    )
  );

CREATE POLICY "Tenant users upload complaint photos"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'complaint-photos'
    AND (split_part(name, '/', 1))::uuid IN (SELECT public.app_user_tenant_ids())
  );
