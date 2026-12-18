-- ============================================================================
-- HOSTEL OS - Phase 7 Migration 0007
-- Branch Quota Enforcement & Super Admin Usage / Job Monitoring Telemetry
-- ============================================================================

CREATE OR REPLACE FUNCTION public.enforce_plan_branch_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max_branches integer;
  v_current_branches integer;
BEGIN
  SELECT sp.max_branches INTO v_max_branches
  FROM public.subscriptions s
  JOIN public.subscription_plans sp ON sp.id = s.plan_id
  WHERE s.tenant_id = NEW.tenant_id
    AND s.status IN ('trialing', 'active', 'past_due')
  ORDER BY s.created_at DESC
  LIMIT 1;

  IF v_max_branches IS NOT NULL THEN
    SELECT count(*) INTO v_current_branches
    FROM public.hostel_branches
    WHERE tenant_id = NEW.tenant_id AND is_active = true;

    IF v_current_branches >= v_max_branches THEN
      RAISE EXCEPTION 'Plan limit reached: your current subscription allows up to % branch(es)', v_max_branches;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_plan_branch_limit ON public.hostel_branches;
CREATE TRIGGER trg_enforce_plan_branch_limit
  BEFORE INSERT ON public.hostel_branches
  FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_branch_limit();

CREATE OR REPLACE FUNCTION public.get_platform_usage_summary()
RETURNS TABLE (
  tenant_id uuid,
  tenant_name text,
  tenant_status public.tenant_status,
  plan_name text,
  subscription_status public.subscription_status,
  beds_used bigint,
  max_beds integer,
  staff_used bigint,
  max_staff integer,
  branches_used bigint,
  max_branches integer,
  active_residents bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.app_is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform_super_admin role required';
  END IF;

  RETURN QUERY
  SELECT
    t.id,
    t.name,
    t.status,
    COALESCE(sp.name, 'Unassigned'),
    COALESCE(s.status, 'expired'::public.subscription_status),
    (SELECT count(*) FROM public.beds b WHERE b.tenant_id = t.id),
    COALESCE(sp.max_beds, 0),
    (SELECT count(*) FROM public.staff st WHERE st.tenant_id = t.id AND st.is_active = true),
    COALESCE(sp.max_staff, 0),
    (SELECT count(*) FROM public.hostel_branches hb WHERE hb.tenant_id = t.id AND hb.is_active = true),
    COALESCE(sp.max_branches, 0),
    (SELECT count(*) FROM public.residents r WHERE r.tenant_id = t.id AND r.status = 'active')
  FROM public.tenants t
  LEFT JOIN public.subscriptions s ON s.tenant_id = t.id AND s.status IN ('trialing', 'active', 'past_due')
  LEFT JOIN public.subscription_plans sp ON sp.id = s.plan_id
  ORDER BY t.created_at DESC;
END;
$$;
