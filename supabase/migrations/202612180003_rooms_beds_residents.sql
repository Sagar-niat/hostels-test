-- ============================================================================
-- HOSTEL OS - Phase 2 Migration 0003
-- Buildings, Floors, Rooms, Beds, Residents, Guardians, Allocations & Storage
-- ============================================================================

DO $$ BEGIN
  CREATE TYPE public.bed_status AS ENUM ('available', 'occupied', 'maintenance', 'reserved');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.resident_status AS ENUM ('active', 'inactive', 'checked_out', 'suspended');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 1. Buildings & Floors
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.buildings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(trim(name)) >= 1),
  code text NOT NULL,
  total_floors integer NOT NULL DEFAULT 1 CHECK (total_floors >= 1),
  gender_policy text NOT NULL DEFAULT 'mixed' CHECK (gender_policy IN ('male', 'female', 'mixed')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, branch_id, code),
  FOREIGN KEY (branch_id, tenant_id) REFERENCES public.hostel_branches(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_buildings_tenant ON public.buildings(tenant_id);
CREATE TRIGGER trg_buildings_updated_at BEFORE UPDATE ON public.buildings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.floors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  building_id uuid NOT NULL,
  floor_number integer NOT NULL CHECK (floor_number >= 0),
  label text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (building_id, floor_number),
  FOREIGN KEY (building_id, tenant_id) REFERENCES public.buildings(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_floors_tenant ON public.floors(tenant_id);
CREATE TRIGGER trg_floors_updated_at BEFORE UPDATE ON public.floors
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Rooms & Beds
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL,
  building_id uuid NOT NULL,
  floor_id uuid NOT NULL,
  room_number text NOT NULL,
  room_type text NOT NULL DEFAULT 'double' CHECK (room_type IN ('single', 'double', 'triple', 'quad', 'dormitory')),
  capacity integer NOT NULL CHECK (capacity >= 1 AND capacity <= 20),
  monthly_rent_inr numeric(10, 2) NOT NULL CHECK (monthly_rent_inr >= 0),
  security_deposit_inr numeric(10, 2) NOT NULL DEFAULT 0 CHECK (security_deposit_inr >= 0),
  is_maintenance_blocked boolean NOT NULL DEFAULT false,
  maintenance_reason text,
  amenities jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (building_id, room_number),
  FOREIGN KEY (branch_id, tenant_id) REFERENCES public.hostel_branches(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (building_id, tenant_id) REFERENCES public.buildings(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (floor_id, tenant_id) REFERENCES public.floors(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_rooms_tenant ON public.rooms(tenant_id);
CREATE INDEX IF NOT EXISTS idx_rooms_building ON public.rooms(building_id);
CREATE TRIGGER trg_rooms_updated_at BEFORE UPDATE ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.beds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  room_id uuid NOT NULL,
  bed_label text NOT NULL,
  status public.bed_status NOT NULL DEFAULT 'available',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (room_id, bed_label),
  FOREIGN KEY (room_id, tenant_id) REFERENCES public.rooms(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_beds_tenant_status ON public.beds(tenant_id, status);
CREATE TRIGGER trg_beds_updated_at BEFORE UPDATE ON public.beds
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enforce DB-driven subscription plan bed limit on beds insert
CREATE OR REPLACE FUNCTION public.enforce_plan_bed_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max_beds integer;
  v_current_beds integer;
BEGIN
  SELECT sp.max_beds
  INTO v_max_beds
  FROM public.subscriptions s
  JOIN public.subscription_plans sp ON sp.id = s.plan_id
  WHERE s.tenant_id = NEW.tenant_id
    AND s.status IN ('trialing', 'active', 'past_due')
  ORDER BY s.created_at DESC
  LIMIT 1;

  IF v_max_beds IS NOT NULL THEN
    SELECT count(*) INTO v_current_beds
    FROM public.beds
    WHERE tenant_id = NEW.tenant_id;

    IF v_current_beds >= v_max_beds THEN
      RAISE EXCEPTION 'Plan limit reached: your current subscription allows up to % beds', v_max_beds;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_plan_bed_limit ON public.beds;
CREATE TRIGGER trg_enforce_plan_bed_limit
  BEFORE INSERT ON public.beds
  FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_bed_limit();

-- ----------------------------------------------------------------------------
-- 3. Residents, Guardians, Documents & Allocations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.resident_code_counters (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  last_number integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.residents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resident_code text NOT NULL,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  email text,
  phone text NOT NULL,
  date_of_birth date,
  gender text CHECK (gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
  photo_path text,
  course_or_occupation text NOT NULL DEFAULT '',
  institution_or_employer text NOT NULL DEFAULT '',
  joining_date date NOT NULL DEFAULT CURRENT_DATE,
  checkout_date date,
  monthly_rent_inr numeric(10, 2) NOT NULL DEFAULT 0 CHECK (monthly_rent_inr >= 0),
  security_deposit_inr numeric(10, 2) NOT NULL DEFAULT 0 CHECK (security_deposit_inr >= 0),
  status public.resident_status NOT NULL DEFAULT 'active',
  permanent_address text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, resident_code),
  FOREIGN KEY (branch_id, tenant_id) REFERENCES public.hostel_branches(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_residents_tenant_status ON public.residents(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_residents_user_id ON public.residents(user_id);
CREATE TRIGGER trg_residents_updated_at BEFORE UPDATE ON public.residents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.guardians (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resident_id uuid NOT NULL,
  relation text NOT NULL DEFAULT 'Parent',
  full_name text NOT NULL,
  phone text NOT NULL,
  email text,
  address text NOT NULL DEFAULT '',
  is_emergency_contact boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (resident_id, tenant_id) REFERENCES public.residents(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_guardians_resident ON public.guardians(resident_id);
CREATE TRIGGER trg_guardians_updated_at BEFORE UPDATE ON public.guardians
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.resident_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resident_id uuid NOT NULL,
  document_type text NOT NULL CHECK (document_type IN ('agreement', 'college_id', 'employment_letter', 'medical_note', 'other')),
  title text NOT NULL,
  storage_path text NOT NULL,
  uploaded_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (resident_id, tenant_id) REFERENCES public.residents(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_resident_documents_resident ON public.resident_documents(resident_id);

CREATE TABLE IF NOT EXISTS public.resident_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resident_id uuid NOT NULL,
  room_id uuid NOT NULL,
  bed_id uuid NOT NULL,
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  end_date date,
  is_active boolean NOT NULL DEFAULT true,
  transfer_reason text,
  allocated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (resident_id, tenant_id) REFERENCES public.residents(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (room_id, tenant_id) REFERENCES public.rooms(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (bed_id, tenant_id) REFERENCES public.beds(id, tenant_id) ON DELETE RESTRICT
);

-- Critical Invariant: A bed can only have ONE active allocation; a resident can only have ONE active allocation
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_allocation_per_bed
  ON public.resident_allocations(bed_id)
  WHERE is_active = true;

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_allocation_per_resident
  ON public.resident_allocations(resident_id)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_allocations_tenant_active ON public.resident_allocations(tenant_id, is_active);
CREATE TRIGGER trg_allocations_updated_at BEFORE UPDATE ON public.resident_allocations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Atomic Transactional RPCs for Room/Bed Creation & Resident Lifecycle
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.next_resident_code(p_tenant_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seq integer;
BEGIN
  INSERT INTO public.resident_code_counters (tenant_id, last_number)
  VALUES (p_tenant_id, 1)
  ON CONFLICT (tenant_id) DO UPDATE
    SET last_number = public.resident_code_counters.last_number + 1
  RETURNING last_number INTO v_seq;

  RETURN 'RES-' || to_char(CURRENT_DATE, 'YYYY') || '-' || lpad(v_seq::text, 4, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.create_room_with_beds(
  p_tenant_id uuid,
  p_branch_id uuid,
  p_building_id uuid,
  p_floor_id uuid,
  p_room_number text,
  p_room_type text,
  p_capacity integer,
  p_monthly_rent_inr numeric,
  p_security_deposit_inr numeric DEFAULT 0
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_room_id uuid;
  i integer;
BEGIN
  IF NOT public.app_has_permission(p_tenant_id, 'rooms.manage') THEN
    RAISE EXCEPTION 'Forbidden: rooms.manage permission required';
  END IF;

  INSERT INTO public.rooms (
    tenant_id, branch_id, building_id, floor_id,
    room_number, room_type, capacity, monthly_rent_inr, security_deposit_inr
  )
  VALUES (
    p_tenant_id, p_branch_id, p_building_id, p_floor_id,
    trim(p_room_number), p_room_type, p_capacity, p_monthly_rent_inr, COALESCE(p_security_deposit_inr, 0)
  )
  RETURNING id INTO v_room_id;

  FOR i IN 1..p_capacity LOOP
    INSERT INTO public.beds (tenant_id, room_id, bed_label, status)
    VALUES (p_tenant_id, v_room_id, 'B' || i::text, 'available');
  END LOOP;

  PERFORM public.app_log_audit(
    p_tenant_id,
    'room.created',
    'rooms',
    v_room_id::text,
    NULL,
    jsonb_build_object('room_number', trim(p_room_number), 'capacity', p_capacity)
  );

  RETURN v_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admit_resident(
  p_tenant_id uuid,
  p_branch_id uuid,
  p_bed_id uuid,
  p_full_name text,
  p_phone text,
  p_email text DEFAULT NULL,
  p_gender text DEFAULT NULL,
  p_course_or_occupation text DEFAULT '',
  p_institution_or_employer text DEFAULT '',
  p_joining_date date DEFAULT CURRENT_DATE,
  p_monthly_rent_inr numeric DEFAULT 0,
  p_security_deposit_inr numeric DEFAULT 0,
  p_permanent_address text DEFAULT '',
  p_guardian_name text DEFAULT '',
  p_guardian_phone text DEFAULT '',
  p_guardian_relation text DEFAULT 'Parent',
  p_emergency_phone text DEFAULT ''
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_bed record;
  v_resident_id uuid;
  v_code text;
BEGIN
  IF NOT public.app_has_permission(p_tenant_id, 'residents.manage') THEN
    RAISE EXCEPTION 'Forbidden: residents.manage permission required';
  END IF;

  -- Lock the bed row to prevent concurrent double allocation
  SELECT b.id, b.room_id, b.status, r.is_maintenance_blocked
  INTO v_bed
  FROM public.beds b
  JOIN public.rooms r ON r.id = b.room_id
  WHERE b.id = p_bed_id AND b.tenant_id = p_tenant_id
  FOR UPDATE OF b;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bed not found for this hostel';
  END IF;

  IF v_bed.is_maintenance_blocked THEN
    RAISE EXCEPTION 'Cannot allocate bed: room is blocked for maintenance';
  END IF;

  IF v_bed.status <> 'available' THEN
    RAISE EXCEPTION 'Selected bed is not available (current status: %)', v_bed.status;
  END IF;

  v_code := public.next_resident_code(p_tenant_id);

  INSERT INTO public.residents (
    tenant_id, branch_id, resident_code, full_name, email, phone, gender,
    course_or_occupation, institution_or_employer, joining_date,
    monthly_rent_inr, security_deposit_inr, status, permanent_address
  )
  VALUES (
    p_tenant_id, p_branch_id, v_code, trim(p_full_name), NULLIF(lower(trim(COALESCE(p_email, ''))), ''),
    trim(p_phone), p_gender, COALESCE(p_course_or_occupation, ''), COALESCE(p_institution_or_employer, ''),
    COALESCE(p_joining_date, CURRENT_DATE), COALESCE(p_monthly_rent_inr, 0), COALESCE(p_security_deposit_inr, 0),
    'active', COALESCE(p_permanent_address, '')
  )
  RETURNING id INTO v_resident_id;

  IF trim(COALESCE(p_guardian_name, '')) <> '' AND trim(COALESCE(p_guardian_phone, '')) <> '' THEN
    INSERT INTO public.guardians (tenant_id, resident_id, relation, full_name, phone, is_emergency_contact)
    VALUES (p_tenant_id, v_resident_id, COALESCE(NULLIF(trim(p_guardian_relation), ''), 'Parent'), trim(p_guardian_name), trim(p_guardian_phone), true);
  END IF;

  IF trim(COALESCE(p_emergency_phone, '')) <> '' AND trim(p_emergency_phone) <> trim(COALESCE(p_guardian_phone, '')) THEN
    INSERT INTO public.guardians (tenant_id, resident_id, relation, full_name, phone, is_emergency_contact)
    VALUES (p_tenant_id, v_resident_id, 'Emergency Contact', COALESCE(NULLIF(trim(p_guardian_name), ''), 'Emergency Contact'), trim(p_emergency_phone), true);
  END IF;

  INSERT INTO public.resident_allocations (
    tenant_id, resident_id, room_id, bed_id, start_date, is_active, allocated_by
  )
  VALUES (
    p_tenant_id, v_resident_id, v_bed.room_id, v_bed.id, COALESCE(p_joining_date, CURRENT_DATE), true, auth.uid()
  );

  UPDATE public.beds SET status = 'occupied' WHERE id = v_bed.id;

  PERFORM public.app_log_audit(
    p_tenant_id,
    'resident.admitted',
    'residents',
    v_resident_id::text,
    NULL,
    jsonb_build_object('resident_code', v_code, 'bed_id', v_bed.id, 'room_id', v_bed.room_id)
  );

  RETURN v_resident_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.transfer_resident_bed(
  p_tenant_id uuid,
  p_resident_id uuid,
  p_new_bed_id uuid,
  p_reason text DEFAULT 'Room transfer'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_current_alloc record;
  v_new_bed record;
BEGIN
  IF NOT public.app_has_permission(p_tenant_id, 'residents.manage') THEN
    RAISE EXCEPTION 'Forbidden: residents.manage permission required';
  END IF;

  SELECT * INTO v_current_alloc
  FROM public.resident_allocations
  WHERE resident_id = p_resident_id AND tenant_id = p_tenant_id AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Resident does not have an active room allocation';
  END IF;

  IF v_current_alloc.bed_id = p_new_bed_id THEN
    RAISE EXCEPTION 'Resident is already assigned to this bed';
  END IF;

  SELECT b.id, b.room_id, b.status, r.is_maintenance_blocked
  INTO v_new_bed
  FROM public.beds b
  JOIN public.rooms r ON r.id = b.room_id
  WHERE b.id = p_new_bed_id AND b.tenant_id = p_tenant_id
  FOR UPDATE OF b;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target bed not found';
  END IF;

  IF v_new_bed.is_maintenance_blocked THEN
    RAISE EXCEPTION 'Target room is blocked for maintenance';
  END IF;

  IF v_new_bed.status <> 'available' THEN
    RAISE EXCEPTION 'Target bed is not available';
  END IF;

  UPDATE public.resident_allocations
  SET is_active = false, end_date = CURRENT_DATE, transfer_reason = p_reason
  WHERE id = v_current_alloc.id;

  UPDATE public.beds SET status = 'available' WHERE id = v_current_alloc.bed_id;

  INSERT INTO public.resident_allocations (
    tenant_id, resident_id, room_id, bed_id, start_date, is_active, transfer_reason, allocated_by
  )
  VALUES (
    p_tenant_id, p_resident_id, v_new_bed.room_id, v_new_bed.id, CURRENT_DATE, true, p_reason, auth.uid()
  );

  UPDATE public.beds SET status = 'occupied' WHERE id = v_new_bed.id;

  PERFORM public.app_log_audit(
    p_tenant_id,
    'resident.transferred',
    'residents',
    p_resident_id::text,
    jsonb_build_object('bed_id', v_current_alloc.bed_id),
    jsonb_build_object('bed_id', v_new_bed.id, 'reason', p_reason)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.checkout_resident(
  p_tenant_id uuid,
  p_resident_id uuid,
  p_checkout_date date DEFAULT CURRENT_DATE,
  p_notes text DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_alloc record;
  v_resident record;
BEGIN
  IF NOT public.app_has_permission(p_tenant_id, 'residents.manage') THEN
    RAISE EXCEPTION 'Forbidden: residents.manage permission required';
  END IF;

  SELECT * INTO v_resident
  FROM public.residents
  WHERE id = p_resident_id AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Resident not found';
  END IF;

  SELECT * INTO v_alloc
  FROM public.resident_allocations
  WHERE resident_id = p_resident_id AND tenant_id = p_tenant_id AND is_active = true
  FOR UPDATE;

  IF FOUND THEN
    UPDATE public.resident_allocations
    SET is_active = false, end_date = COALESCE(p_checkout_date, CURRENT_DATE), transfer_reason = 'Checked out'
    WHERE id = v_alloc.id;

    UPDATE public.beds SET status = 'available' WHERE id = v_alloc.bed_id;
  END IF;

  UPDATE public.residents
  SET status = 'checked_out',
      checkout_date = COALESCE(p_checkout_date, CURRENT_DATE),
      notes = CASE WHEN trim(COALESCE(p_notes, '')) <> '' THEN p_notes ELSE notes END
  WHERE id = p_resident_id;

  IF v_resident.user_id IS NOT NULL THEN
    UPDATE public.user_roles
    SET is_active = false
    WHERE user_id = v_resident.user_id AND tenant_id = p_tenant_id AND role = 'resident';
  END IF;

  PERFORM public.app_log_audit(
    p_tenant_id,
    'resident.checked_out',
    'residents',
    p_resident_id::text,
    jsonb_build_object('status', v_resident.status),
    jsonb_build_object('status', 'checked_out', 'checkout_date', COALESCE(p_checkout_date, CURRENT_DATE))
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Enable Row Level Security & Policies
-- ----------------------------------------------------------------------------
ALTER TABLE public.buildings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.floors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.beds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resident_code_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.residents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resident_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resident_allocations ENABLE ROW LEVEL SECURITY;

-- Buildings / Floors / Rooms / Beds
CREATE POLICY "Tenant members read buildings" ON public.buildings FOR SELECT
  USING (public.app_is_platform_admin() OR tenant_id IN (SELECT public.app_user_tenant_ids()));
CREATE POLICY "Rooms managers manage buildings" ON public.buildings FOR ALL
  USING (public.app_has_permission(tenant_id, 'rooms.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'rooms.manage'));

CREATE POLICY "Tenant members read floors" ON public.floors FOR SELECT
  USING (public.app_is_platform_admin() OR tenant_id IN (SELECT public.app_user_tenant_ids()));
CREATE POLICY "Rooms managers manage floors" ON public.floors FOR ALL
  USING (public.app_has_permission(tenant_id, 'rooms.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'rooms.manage'));

CREATE POLICY "Tenant members read rooms" ON public.rooms FOR SELECT
  USING (public.app_is_platform_admin() OR tenant_id IN (SELECT public.app_user_tenant_ids()));
CREATE POLICY "Rooms managers manage rooms" ON public.rooms FOR ALL
  USING (public.app_has_permission(tenant_id, 'rooms.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'rooms.manage'));

CREATE POLICY "Tenant members read beds" ON public.beds FOR SELECT
  USING (public.app_is_platform_admin() OR tenant_id IN (SELECT public.app_user_tenant_ids()));
CREATE POLICY "Rooms managers manage beds" ON public.beds FOR ALL
  USING (public.app_has_permission(tenant_id, 'rooms.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'rooms.manage'));

-- Residents & Guardians & Documents & Allocations
CREATE POLICY "Staff and self read residents" ON public.residents FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'residents.manage')
    OR public.app_has_permission(tenant_id, 'residents.read')
    OR public.app_has_permission(tenant_id, 'fees.manage')
    OR user_id = auth.uid()
  );

CREATE POLICY "Resident managers insert/update residents" ON public.residents FOR ALL
  USING (public.app_has_permission(tenant_id, 'residents.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'residents.manage'));

CREATE POLICY "Staff and self read guardians" ON public.guardians FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'residents.manage')
    OR public.app_has_permission(tenant_id, 'residents.read')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = guardians.resident_id AND r.user_id = auth.uid())
  );
CREATE POLICY "Resident managers manage guardians" ON public.guardians FOR ALL
  USING (public.app_has_permission(tenant_id, 'residents.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'residents.manage'));

CREATE POLICY "Staff and self read resident documents" ON public.resident_documents FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'residents.manage')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = resident_documents.resident_id AND r.user_id = auth.uid())
  );
CREATE POLICY "Resident managers manage resident documents" ON public.resident_documents FOR ALL
  USING (public.app_has_permission(tenant_id, 'residents.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'residents.manage'));

CREATE POLICY "Staff and self read allocations" ON public.resident_allocations FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'residents.manage')
    OR public.app_has_permission(tenant_id, 'residents.read')
    OR public.app_has_permission(tenant_id, 'rooms.manage')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = resident_allocations.resident_id AND r.user_id = auth.uid())
  );
CREATE POLICY "Resident managers manage allocations" ON public.resident_allocations FOR ALL
  USING (public.app_has_permission(tenant_id, 'residents.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'residents.manage'));

CREATE POLICY "Counters accessible via security definer RPC only" ON public.resident_code_counters FOR SELECT
  USING (public.app_has_permission(tenant_id, 'residents.manage'));

-- ----------------------------------------------------------------------------
-- 6. Private Storage Bucket for Resident Photos & Documents
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'resident-files',
  'resident-files',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Tenant staff read resident files"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'resident-files'
    AND (
      public.app_is_platform_admin()
      OR public.app_has_permission((split_part(name, '/', 1))::uuid, 'residents.manage')
      OR public.app_has_permission((split_part(name, '/', 1))::uuid, 'residents.read')
    )
  );

CREATE POLICY "Tenant staff upload resident files"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'resident-files'
    AND public.app_has_permission((split_part(name, '/', 1))::uuid, 'residents.manage')
  );
