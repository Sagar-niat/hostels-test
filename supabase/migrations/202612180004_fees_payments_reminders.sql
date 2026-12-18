-- ============================================================================
-- HOSTEL OS - Phase 3 Migration 0004
-- Fee Structures, Invoices, Payments, Razorpay Webhooks, Settlements & Reminders
-- ============================================================================

DO $$ BEGIN
  CREATE TYPE public.invoice_status AS ENUM ('unpaid', 'partial', 'paid', 'overdue', 'void');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_method AS ENUM ('cash', 'upi', 'bank_transfer', 'razorpay', 'cheque', 'advance_applied');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_status AS ENUM ('pending', 'verified', 'failed', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 1. Fee Structures (Tenant Defaults & Resident-Specific Overrides)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fee_structures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resident_id uuid,
  name text NOT NULL,
  monthly_rent_inr numeric(10, 2) NOT NULL DEFAULT 0 CHECK (monthly_rent_inr >= 0),
  food_fee_inr numeric(10, 2) NOT NULL DEFAULT 0 CHECK (food_fee_inr >= 0),
  electricity_fee_inr numeric(10, 2) NOT NULL DEFAULT 0 CHECK (electricity_fee_inr >= 0),
  other_fee_inr numeric(10, 2) NOT NULL DEFAULT 0 CHECK (other_fee_inr >= 0),
  late_fee_per_day_inr numeric(10, 2) NOT NULL DEFAULT 50 CHECK (late_fee_per_day_inr >= 0),
  grace_days integer NOT NULL DEFAULT 5 CHECK (grace_days >= 0),
  due_day_of_month integer NOT NULL DEFAULT 5 CHECK (due_day_of_month BETWEEN 1 AND 28),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (resident_id, tenant_id) REFERENCES public.residents(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fee_structures_tenant ON public.fee_structures(tenant_id, is_active);
CREATE TRIGGER trg_fee_structures_updated_at BEFORE UPDATE ON public.fee_structures
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Invoices & Line Items (Immutable Financial History)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.invoice_counters (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  last_invoice_seq integer NOT NULL DEFAULT 0,
  last_receipt_seq integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.fee_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resident_id uuid NOT NULL,
  invoice_number text NOT NULL,
  billing_month date NOT NULL,
  due_date date NOT NULL,
  subtotal_inr numeric(10, 2) NOT NULL CHECK (subtotal_inr >= 0),
  discount_inr numeric(10, 2) NOT NULL DEFAULT 0 CHECK (discount_inr >= 0),
  late_fee_inr numeric(10, 2) NOT NULL DEFAULT 0 CHECK (late_fee_inr >= 0),
  total_amount numeric(10, 2) NOT NULL CHECK (total_amount >= 0),
  paid_amount numeric(10, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  status public.invoice_status NOT NULL DEFAULT 'unpaid',
  late_fee_applied_at timestamptz,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, invoice_number),
  FOREIGN KEY (resident_id, tenant_id) REFERENCES public.residents(id, tenant_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_monthly_invoice
  ON public.fee_invoices(tenant_id, resident_id, billing_month)
  WHERE status <> 'void';

CREATE INDEX IF NOT EXISTS idx_fee_invoices_tenant_status ON public.fee_invoices(tenant_id, status, due_date);
CREATE TRIGGER trg_fee_invoices_updated_at BEFORE UPDATE ON public.fee_invoices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL,
  item_type text NOT NULL CHECK (item_type IN ('rent', 'food', 'electricity', 'admission', 'deposit', 'late_fee', 'discount', 'other')),
  description text NOT NULL,
  amount_inr numeric(10, 2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (invoice_id, tenant_id) REFERENCES public.fee_invoices(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON public.invoice_items(invoice_id);

-- ----------------------------------------------------------------------------
-- 3. Payments & Verified Webhook Events
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resident_id uuid NOT NULL,
  invoice_id uuid,
  amount_inr numeric(10, 2) NOT NULL CHECK (amount_inr > 0),
  payment_method public.payment_method NOT NULL,
  status public.payment_status NOT NULL DEFAULT 'pending',
  provider_order_id text,
  provider_payment_id text UNIQUE,
  receipt_number text,
  reference_note text NOT NULL DEFAULT '',
  recorded_by uuid REFERENCES auth.users(id),
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, receipt_number),
  FOREIGN KEY (resident_id, tenant_id) REFERENCES public.residents(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (invoice_id, tenant_id) REFERENCES public.fee_invoices(id, tenant_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_payments_tenant_created ON public.payments(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_invoice ON public.payments(invoice_id);
CREATE TRIGGER trg_payments_updated_at BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'razorpay',
  provider_event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'processed' CHECK (status IN ('processed', 'ignored', 'failed')),
  error_message text,
  processed_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 4. Deposit Settlements & Automated Reminder Policies
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.deposit_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resident_id uuid NOT NULL,
  deposit_held_inr numeric(10, 2) NOT NULL CHECK (deposit_held_inr >= 0),
  deductions_inr numeric(10, 2) NOT NULL DEFAULT 0 CHECK (deductions_inr >= 0),
  deduction_reason text NOT NULL DEFAULT '',
  refund_amount_inr numeric(10, 2) NOT NULL CHECK (refund_amount_inr >= 0),
  settlement_status text NOT NULL DEFAULT 'pending' CHECK (settlement_status IN ('pending', 'refunded', 'forfeited')),
  settled_by uuid REFERENCES auth.users(id),
  settled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (resident_id, tenant_id) REFERENCES public.residents(id, tenant_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.reminder_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  days_before_due integer NOT NULL DEFAULT 3 CHECK (days_before_due BETWEEN 0 AND 15),
  send_on_due_day boolean NOT NULL DEFAULT true,
  overdue_repeat_days integer NOT NULL DEFAULT 3 CHECK (overdue_repeat_days BETWEEN 1 AND 30),
  template_upcoming text NOT NULL DEFAULT 'Reminder: Your hostel fee of {{amount}} is due on {{due_date}}.',
  template_due_today text NOT NULL DEFAULT 'Your hostel fee of {{amount}} is due today ({{due_date}}).',
  template_overdue text NOT NULL DEFAULT 'Overdue notice: Fee of {{amount}} for {{month}} is past due. Please pay promptly.',
  template_receipt text NOT NULL DEFAULT 'Payment of {{amount}} received. Receipt #{{receipt_number}}.',
  channels jsonb NOT NULL DEFAULT '{"in_app": true, "email": true, "whatsapp": false}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_reminder_policies_updated_at BEFORE UPDATE ON public.reminder_policies
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Transactional Financial RPCs
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.next_doc_number(p_tenant_id uuid, p_kind text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seq integer;
BEGIN
  INSERT INTO public.invoice_counters (tenant_id, last_invoice_seq, last_receipt_seq)
  VALUES (p_tenant_id, 0, 0)
  ON CONFLICT (tenant_id) DO NOTHING;

  IF p_kind = 'invoice' THEN
    UPDATE public.invoice_counters
    SET last_invoice_seq = last_invoice_seq + 1
    WHERE tenant_id = p_tenant_id
    RETURNING last_invoice_seq INTO v_seq;
    RETURN 'INV-' || to_char(CURRENT_DATE, 'YYYYMM') || '-' || lpad(v_seq::text, 4, '0');
  ELSE
    UPDATE public.invoice_counters
    SET last_receipt_seq = last_receipt_seq + 1
    WHERE tenant_id = p_tenant_id
    RETURNING last_receipt_seq INTO v_seq;
    RETURN 'RCP-' || to_char(CURRENT_DATE, 'YYYYMM') || '-' || lpad(v_seq::text, 4, '0');
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_monthly_invoices(
  p_tenant_id uuid,
  p_billing_month date,
  p_due_date date
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_month_start date := date_trunc('month', p_billing_month)::date;
  v_res record;
  v_struct record;
  v_rent numeric(10, 2);
  v_food numeric(10, 2);
  v_elec numeric(10, 2);
  v_other numeric(10, 2);
  v_subtotal numeric(10, 2);
  v_invoice_id uuid;
  v_inv_no text;
  v_count integer := 0;
BEGIN
  IF NOT public.app_has_permission(p_tenant_id, 'fees.manage') THEN
    RAISE EXCEPTION 'Forbidden: fees.manage permission required';
  END IF;

  FOR v_res IN
    SELECT id, monthly_rent_inr
    FROM public.residents
    WHERE tenant_id = p_tenant_id AND status = 'active'
  LOOP
    -- Skip if already billed for this month
    IF EXISTS (
      SELECT 1 FROM public.fee_invoices
      WHERE tenant_id = p_tenant_id
        AND resident_id = v_res.id
        AND billing_month = v_month_start
        AND status <> 'void'
    ) THEN
      CONTINUE;
    END IF;

    SELECT * INTO v_struct
    FROM public.fee_structures
    WHERE tenant_id = p_tenant_id
      AND is_active = true
      AND (resident_id = v_res.id OR resident_id IS NULL)
    ORDER BY (resident_id IS NOT NULL) DESC, created_at DESC
    LIMIT 1;

    v_rent := COALESCE(NULLIF(v_res.monthly_rent_inr, 0), v_struct.monthly_rent_inr, 0);
    v_food := COALESCE(v_struct.food_fee_inr, 0);
    v_elec := COALESCE(v_struct.electricity_fee_inr, 0);
    v_other := COALESCE(v_struct.other_fee_inr, 0);
    v_subtotal := v_rent + v_food + v_elec + v_other;

    IF v_subtotal <= 0 THEN
      CONTINUE;
    END IF;

    v_inv_no := public.next_doc_number(p_tenant_id, 'invoice');

    INSERT INTO public.fee_invoices (
      tenant_id, resident_id, invoice_number, billing_month, due_date,
      subtotal_inr, discount_inr, late_fee_inr, total_amount, paid_amount, status
    )
    VALUES (
      p_tenant_id, v_res.id, v_inv_no, v_month_start, p_due_date,
      v_subtotal, 0, 0, v_subtotal, 0,
      CASE WHEN p_due_date < CURRENT_DATE THEN 'overdue'::public.invoice_status ELSE 'unpaid'::public.invoice_status END
    )
    RETURNING id INTO v_invoice_id;

    IF v_rent > 0 THEN
      INSERT INTO public.invoice_items (tenant_id, invoice_id, item_type, description, amount_inr)
      VALUES (p_tenant_id, v_invoice_id, 'rent', 'Monthly Hostel Rent', v_rent);
    END IF;
    IF v_food > 0 THEN
      INSERT INTO public.invoice_items (tenant_id, invoice_id, item_type, description, amount_inr)
      VALUES (p_tenant_id, v_invoice_id, 'food', 'Monthly Mess / Food Charges', v_food);
    END IF;
    IF v_elec > 0 THEN
      INSERT INTO public.invoice_items (tenant_id, invoice_id, item_type, description, amount_inr)
      VALUES (p_tenant_id, v_invoice_id, 'electricity', 'Electricity & Utilities', v_elec);
    END IF;
    IF v_other > 0 THEN
      INSERT INTO public.invoice_items (tenant_id, invoice_id, item_type, description, amount_inr)
      VALUES (p_tenant_id, v_invoice_id, 'other', 'Additional Charges', v_other);
    END IF;

    v_count := v_count + 1;
  END LOOP;

  PERFORM public.app_log_audit(
    p_tenant_id,
    'invoices.monthly_generated',
    'fee_invoices',
    v_month_start::text,
    NULL,
    jsonb_build_object('count', v_count, 'due_date', p_due_date)
  );

  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_manual_payment(
  p_tenant_id uuid,
  p_invoice_id uuid,
  p_amount_inr numeric,
  p_method public.payment_method,
  p_reference_note text DEFAULT ''
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_inv record;
  v_payment_id uuid;
  v_receipt text;
  v_new_paid numeric(10, 2);
  v_new_status public.invoice_status;
BEGIN
  IF NOT public.app_has_permission(p_tenant_id, 'fees.manage') THEN
    RAISE EXCEPTION 'Forbidden: fees.manage permission required';
  END IF;

  IF p_amount_inr <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  SELECT * INTO v_inv
  FROM public.fee_invoices
  WHERE id = p_invoice_id AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  IF v_inv.status = 'void' THEN
    RAISE EXCEPTION 'Cannot record payment against a void invoice';
  END IF;

  v_receipt := public.next_doc_number(p_tenant_id, 'receipt');

  INSERT INTO public.payments (
    tenant_id, resident_id, invoice_id, amount_inr, payment_method,
    status, receipt_number, reference_note, recorded_by, paid_at
  )
  VALUES (
    p_tenant_id, v_inv.resident_id, v_inv.id, p_amount_inr, p_method,
    'verified', v_receipt, COALESCE(p_reference_note, ''), auth.uid(), now()
  )
  RETURNING id INTO v_payment_id;

  v_new_paid := v_inv.paid_amount + p_amount_inr;
  IF v_new_paid >= v_inv.total_amount THEN
    v_new_status := 'paid';
  ELSE
    v_new_status := 'partial';
  END IF;

  UPDATE public.fee_invoices
  SET paid_amount = v_new_paid,
      status = v_new_status
  WHERE id = v_inv.id;

  PERFORM public.app_log_audit(
    p_tenant_id,
    'payment.recorded',
    'payments',
    v_payment_id::text,
    NULL,
    jsonb_build_object('invoice_id', v_inv.id, 'amount_inr', p_amount_inr, 'receipt_number', v_receipt)
  );

  RETURN v_payment_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_overdue_late_fees(p_tenant_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_struct record;
  v_inv record;
  v_days_late integer;
  v_penalty numeric(10, 2);
  v_updated integer := 0;
BEGIN
  IF NOT public.app_has_permission(p_tenant_id, 'fees.manage') THEN
    RAISE EXCEPTION 'Forbidden: fees.manage permission required';
  END IF;

  SELECT * INTO v_struct
  FROM public.fee_structures
  WHERE tenant_id = p_tenant_id AND is_active = true AND resident_id IS NULL
  ORDER BY created_at DESC
  LIMIT 1;

  FOR v_inv IN
    SELECT * FROM public.fee_invoices
    WHERE tenant_id = p_tenant_id
      AND status IN ('unpaid', 'partial', 'overdue')
      AND due_date < CURRENT_DATE
    FOR UPDATE
  LOOP
    v_days_late := (CURRENT_DATE - v_inv.due_date) - COALESCE(v_struct.grace_days, 5);
    IF v_days_late > 0 AND v_inv.late_fee_applied_at IS NULL AND COALESCE(v_struct.late_fee_per_day_inr, 50) > 0 THEN
      v_penalty := LEAST(v_days_late * COALESCE(v_struct.late_fee_per_day_inr, 50), 2500);
      INSERT INTO public.invoice_items (tenant_id, invoice_id, item_type, description, amount_inr)
      VALUES (p_tenant_id, v_inv.id, 'late_fee', 'Late payment penalty (' || v_days_late || ' days)', v_penalty);

      UPDATE public.fee_invoices
      SET late_fee_inr = late_fee_inr + v_penalty,
          total_amount = total_amount + v_penalty,
          status = 'overdue',
          late_fee_applied_at = now()
      WHERE id = v_inv.id;
      v_updated := v_updated + 1;
    ELSIF v_inv.status IN ('unpaid', 'partial') THEN
      UPDATE public.fee_invoices SET status = 'overdue' WHERE id = v_inv.id;
      v_updated := v_updated + 1;
    END IF;
  END LOOP;

  RETURN v_updated;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Row Level Security (Immutable Financial Ledger)
-- ----------------------------------------------------------------------------
ALTER TABLE public.fee_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deposit_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_policies ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff and residents read fee structures" ON public.fee_structures FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'fees.manage')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = fee_structures.resident_id AND r.user_id = auth.uid())
  );
CREATE POLICY "Finance managers manage fee structures" ON public.fee_structures FOR ALL
  USING (public.app_has_permission(tenant_id, 'fees.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'fees.manage'));

CREATE POLICY "Finance managers read counters" ON public.invoice_counters FOR SELECT
  USING (public.app_has_permission(tenant_id, 'fees.manage'));

CREATE POLICY "Finance staff and self read invoices" ON public.fee_invoices FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'fees.manage')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = fee_invoices.resident_id AND r.user_id = auth.uid())
  );
CREATE POLICY "Finance staff insert/update invoices (no delete)" ON public.fee_invoices FOR INSERT
  WITH CHECK (public.app_has_permission(tenant_id, 'fees.manage'));
CREATE POLICY "Finance staff update invoices (no delete)" ON public.fee_invoices FOR UPDATE
  USING (public.app_has_permission(tenant_id, 'fees.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'fees.manage'));

CREATE POLICY "Finance staff and self read invoice items" ON public.invoice_items FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'fees.manage')
    OR EXISTS (
      SELECT 1 FROM public.fee_invoices i
      JOIN public.residents r ON r.id = i.resident_id
      WHERE i.id = invoice_items.invoice_id AND r.user_id = auth.uid()
    )
  );
CREATE POLICY "Finance staff insert invoice items" ON public.invoice_items FOR INSERT
  WITH CHECK (public.app_has_permission(tenant_id, 'fees.manage'));

CREATE POLICY "Finance staff and self read payments" ON public.payments FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'fees.manage')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = payments.resident_id AND r.user_id = auth.uid())
  );

CREATE POLICY "Super admin reads webhook events" ON public.payment_webhook_events FOR SELECT
  USING (public.app_is_platform_admin());

CREATE POLICY "Finance staff and self read settlements" ON public.deposit_settlements FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_has_permission(tenant_id, 'fees.manage')
    OR EXISTS (SELECT 1 FROM public.residents r WHERE r.id = deposit_settlements.resident_id AND r.user_id = auth.uid())
  );
CREATE POLICY "Finance staff manage settlements" ON public.deposit_settlements FOR ALL
  USING (public.app_has_permission(tenant_id, 'fees.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'fees.manage'));

CREATE POLICY "Finance staff manage reminder policies" ON public.reminder_policies FOR ALL
  USING (public.app_has_permission(tenant_id, 'fees.manage'))
  WITH CHECK (public.app_has_permission(tenant_id, 'fees.manage'));
