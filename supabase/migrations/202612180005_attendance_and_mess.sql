-- ============================================================================
-- HOSTEL OS - Phase 4 Migration 0005
-- Attendance (Append-Only Event History), Outpass/Leave, QR Tokens & Food/Mess
-- ============================================================================

DO $$ BEGIN
  CREATE TYPE public.attendance_event_type AS ENUM ('check_in', 'check_out', 'manual_correction');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.leave_status AS ENUM ('pending', 'approved', 'rejected', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.meal_type AS ENUM ('breakfast', 'lunch', 'snacks', 'dinner');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 1. Attendance Events (Append-Only Ledger - Never Overwritten)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attendance_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resident_id uuid NOT NULL,
  event_type public.attendance_event_type NOT NULL,
  effective_presence text NOT NULL CHECK (effective_presence IN ('inside', 'outside')),
  verification_method text NOT NULL CHECK (verification_method IN ('staff_manual', 'qr_scan')),
  recorded_by uuid REFERENCES auth.users(id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  is_late_return boolean NOT NULL DEFAULT false,
  is_overnight_absence boolean NOT NULL DEFAULT false,
  remarks text NOT NULL DEFAULT '',
  corrected_event_id uuid REFERENCES public.attendance_events(id),
  FOREIGN KEY (resident_id, tenant_id) REFERENCES public.residents(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_attendance_events_resident_time
  ON public.attendance_events(tenant_id, resident_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_events_date
  ON public.attendance_events(tenant_id, recorded_at DESC);

-- ----------------------------------------------------------------------------
-- 2. Leave / Outpass Requests & Expiring QR Tokens
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resident_id uuid NOT NULL,
  request_type text NOT NULL DEFAULT 'outpass' CHECK (request_type IN ('outpass', 'leave')),
  departure_at timestamptz NOT NULL,
  expected_return_at timestamptz NOT NULL,
  destination text NOT NULL DEFAULT '',
  reason text NOT NULL,
  status public.leave_status NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  reviewer_remarks text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (resident_id, tenant_id) REFERENCES public.residents(id, tenant_id) ON DELETE CASCADE,
  CHECK (expected_return_at >= departure_at)
);

CREATE INDEX IF NOT EXISTS idx_leave_requests_tenant_status ON public.leave_requests(tenant_id, status);
CREATE TRIGGER trg_leave_requests_updated_at BEFORE UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.qr_attendance_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resident_id uuid NOT NULL,
  direction text NOT NULL CHECK (direction IN ('check_in', 'check_out')),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (resident_id, tenant_id) REFERENCES public.residents(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_qr_tokens_resident ON public.qr_attendance_tokens(resident_id, expires_at DESC);

-- Staff-verified attendance RPC (prevents duplicate check-ins/outs unless manual_correction)
CREATE OR REPLACE FUNCTION public.record_staff_attendance(
  p_tenant_id uuid,
  p_resident_id uuid,
  p_event_type public.attendance_event_type,
  p_effective_presence text,
  p_is_late_return boolean DEFAULT false,
  p_is_overnight_absence boolean DEFAULT false,
  p_remarks text DEFAULT '',
  p_corrected_event_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_last_presence text;
  v_event_id uuid;
BEGIN
  IF NOT public.app_has_permission(p_tenant_id, 'attendance.manage') THEN
    RAISE EXCEPTION 'Forbidden: attendance.manage permission required';
  END IF;

  IF p_event_type <> 'manual_correction' THEN
    SELECT effective_presence INTO v_last_presence
    FROM public.attendance_events
    WHERE tenant_id = p_tenant_id AND resident_id = p_resident_id
    ORDER BY recorded_at DESC
    LIMIT 1;

    IF v_last_presence = p_effective_presence THEN
      RAISE EXCEPTION 'Duplicate event prevented: resident is already marked %', p_effective_presence;
    END IF;
  ELSIF trim(COALESCE(p_remarks, '')) = '' THEN
    RAISE EXCEPTION 'Remarks are required when logging a manual attendance correction';
  END IF;

  INSERT INTO public.attendance_events (
    tenant_id, resident_id, event_type, effective_presence, verification_method,
    recorded_by, is_late_return, is_overnight_absence, remarks, corrected_event_id
  )
  VALUES (
    p_tenant_id, p_resident_id, p_event_type, p_effective_presence, 'staff_manual',
    auth.uid(), COALESCE(p_is_late_return, false), COALESCE(p_is_overnight_absence, false),
    COALESCE(p_remarks, ''), p_corrected_event_id
  )
  RETURNING id INTO v_event_id;

  PERFORM public.app_log_audit(
    p_tenant_id,
    'attendance.' || p_event_type::text,
    'attendance_events',
    v_event_id::text,
    NULL,
    jsonb_build_object('resident_id', p_resident_id, 'presence', p_effective_presence, 'remarks', p_remarks)
  );

  RETURN v_event_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Food & Mess Management (Presence != Meal Intention != Consumption)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.meal_timings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  meal_type public.meal_type NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  cutoff_minutes_before integer NOT NULL DEFAULT 120 CHECK (cutoff_minutes_before >= 0),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (tenant_id, meal_type)
);

CREATE TABLE IF NOT EXISTS public.meal_menus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  menu_date date NOT NULL,
  meal_type public.meal_type NOT NULL,
  items_summary text NOT NULL DEFAULT '',
  is_holiday boolean NOT NULL DEFAULT false,
  holiday_note text NOT NULL DEFAULT '',
  announcement text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, menu_date, meal_type)
);

CREATE INDEX IF NOT EXISTS idx_meal_menus_tenant_date ON public.meal_menus(tenant_id, menu_date);
CREATE TRIGGER trg_meal_menus_updated_at BEFORE UPDATE ON public.meal_menus
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.meal_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resident_id uuid NOT NULL,
  diet_type text NOT NULL DEFAULT 'veg' CHECK (diet_type IN ('veg', 'non_veg', 'jain', 'vegan', 'eggitarian')),
  dietary_notes text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (resident_id),
  FOREIGN KEY (resident_id, tenant_id) REFERENCES public.residents(id, tenant_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.meal_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resident_id uuid NOT NULL,
  meal_date date NOT NULL,
  meal_type public.meal_type NOT NULL,
  will_attend boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, resident_id, meal_date, meal_type),
  FOREIGN KEY (resident_id, tenant_id) REFERENCES public.residents(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_meal_availability_date_meal
  ON public.meal_availability(tenant_id, meal_date, meal_type, will_attend);

CREATE TABLE IF NOT EXISTS public.meal_consumption (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resident_id uuid,
  meal_date date NOT NULL,
  meal_type public.meal_type NOT NULL,
  plates_consumed integer NOT NULL DEFAULT 1 CHECK (plates_consumed >= 1),
  recorded_by uuid REFERENCES auth.users(id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  notes text NOT NULL DEFAULT '',
  FOREIGN KEY (resident_id, tenant_id) REFERENCES public.residents(id, tenant_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_meal_consumption_date_meal
  ON public.meal_consumption(tenant_id, meal_date, meal_type);

-- Resident meal toggle RPC with configurable cutoff enforcement in Asia/Kolkata
CREATE OR REPLACE FUNCTION public.set_resident_meal_availability(
  p_meal_date date,
  p_meal_type public.meal_type,
  p_will_attend boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_resident record;
  v_timing record;
  v_meal_start_ist timestamptz;
  v_cutoff_at timestamptz;
  v_default_start time;
  v_avail_id uuid;
BEGIN
  SELECT id, tenant_id INTO v_resident
  FROM public.residents
  WHERE user_id = auth.uid() AND status = 'active'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active resident profile linked to your account';
  END IF;

  SELECT * INTO v_timing
  FROM public.meal_timings
  WHERE tenant_id = v_resident.tenant_id AND meal_type = p_meal_type;

  v_default_start := CASE p_meal_type
    WHEN 'breakfast' THEN '07:30'::time
    WHEN 'lunch' THEN '12:30'::time
    WHEN 'snacks' THEN '17:00'::time
    WHEN 'dinner' THEN '20:00'::time
  END;

  v_meal_start_ist := ((p_meal_date::text || ' ' || COALESCE(v_timing.start_time, v_default_start)::text)::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_cutoff_at := v_meal_start_ist - make_interval(mins => COALESCE(v_timing.cutoff_minutes_before, 120));

  IF now() > v_cutoff_at THEN
    RAISE EXCEPTION 'Meal selection cutoff has passed for % on %', p_meal_type, p_meal_date;
  END IF;

  INSERT INTO public.meal_availability (tenant_id, resident_id, meal_date, meal_type, will_attend)
  VALUES (v_resident.tenant_id, v_resident.id, p_meal_date, p_meal_type, p_will_attend)
  ON CONFLICT (tenant_id, resident_id, meal_date, meal_type) DO UPDATE
    SET will_attend = EXCLUDED.will_attend,
        updated_at = now()
  RETURNING id INTO v_avail_id;

  RETURN v_avail_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Row Level Security
-- ----------------------------------------------------------------------------
ALTER TABLE public.attendance_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_attendance_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_timings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_consumption ENABLE ROW LEVEL SECURITY;

-- Attendance Events (Append-only: NO update or delete policies)
CREATE POLICY "Wardens and self read attendance events" ON public.attendance_events FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'attendance.manage')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = attendance_events.resident_id AND r.user_id = auth.uid())
  );
CREATE POLICY "Attendance staff insert events only" ON public.attendance_events FOR INSERT
  WITH CHECK (public.app_has_permission(tenant_id, 'attendance.manage'));

-- Leave Requests
CREATE POLICY "Staff and self read leave requests" ON public.leave_requests FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'attendance.manage')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = leave_requests.resident_id AND r.user_id = auth.uid())
  );
CREATE POLICY "Residents insert own leave requests" ON public.leave_requests FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.residents r
      WHERE r.id = leave_requests.resident_id
        AND r.tenant_id = leave_requests.tenant_id
        AND r.user_id = auth.uid()
        AND r.status = 'active'
    )
  );
CREATE POLICY "Wardens approve/reject leave requests; residents may cancel pending" ON public.leave_requests FOR UPDATE
  USING (
    public.app_has_permission(tenant_id, 'attendance.manage')
    OR (
      status = 'pending'
      AND EXISTS (SELECT 1 FROM public.residents r WHERE r.id = leave_requests.resident_id AND r.user_id = auth.uid())
    )
  )
  WITH CHECK (
    public.app_has_permission(tenant_id, 'attendance.manage')
    OR (
      status = 'cancelled'
      AND EXISTS (SELECT 1 FROM public.residents r WHERE r.id = leave_requests.resident_id AND r.user_id = auth.uid())
    )
  );

-- QR Tokens
CREATE POLICY "Residents and wardens read own qr tokens" ON public.qr_attendance_tokens FOR SELECT
  USING (
    public.app_has_permission(tenant_id, 'attendance.manage')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = qr_attendance_tokens.resident_id AND r.user_id = auth.uid())
  );
CREATE POLICY "Residents create short-lived qr tokens" ON public.qr_attendance_tokens FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.residents r
      WHERE r.id = qr_attendance_tokens.resident_id
        AND r.tenant_id = qr_attendance_tokens.tenant_id
        AND r.user_id = auth.uid()
        AND r.status = 'active'
    )
  );

-- Mess & Food
CREATE POLICY "Tenant members read meal timings" ON public.meal_timings FOR SELECT
  USING (public.app_is_platform_admin() OR tenant_id IN (SELECT public.app_user_tenant_ids()));
CREATE POLICY "Mess staff manage meal timings" ON public.meal_timings FOR ALL
  USING (public.app_has_permission(tenant_id, 'mess.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'mess.manage'));

CREATE POLICY "Tenant members read meal menus" ON public.meal_menus FOR SELECT
  USING (public.app_is_platform_admin() OR tenant_id IN (SELECT public.app_user_tenant_ids()));
CREATE POLICY "Mess staff manage meal menus" ON public.meal_menus FOR ALL
  USING (public.app_has_permission(tenant_id, 'mess.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'mess.manage'));

CREATE POLICY "Mess staff and self read meal preferences" ON public.meal_preferences FOR SELECT
  USING (
    public.app_has_permission(tenant_id, 'mess.manage')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = meal_preferences.resident_id AND r.user_id = auth.uid())
  );
CREATE POLICY "Residents and mess staff manage meal preferences" ON public.meal_preferences FOR ALL
  USING (
    public.app_has_permission(tenant_id, 'mess.manage')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = meal_preferences.resident_id AND r.user_id = auth.uid())
  )
  WITH CHECK (
    public.app_has_permission(tenant_id, 'mess.manage')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = meal_preferences.resident_id AND r.user_id = auth.uid())
  );

CREATE POLICY "Mess staff and self read meal availability" ON public.meal_availability FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'mess.manage')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = meal_availability.resident_id AND r.user_id = auth.uid())
  );
CREATE POLICY "Mess staff manage meal availability" ON public.meal_availability FOR ALL
  USING (public.app_has_permission(tenant_id, 'mess.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'mess.manage'));

CREATE POLICY "Mess staff read and record actual consumption" ON public.meal_consumption FOR SELECT
  USING (public.app_is_platform_admin() OR public.app_has_permission(tenant_id, 'mess.manage'));
CREATE POLICY "Mess staff insert consumption" ON public.meal_consumption FOR INSERT
  WITH CHECK (public.app_has_permission(tenant_id, 'mess.manage'));
