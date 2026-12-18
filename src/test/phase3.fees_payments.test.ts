import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeInvoiceBalance, computeLateFee, computeNextInvoiceStatus } from '@shared/lib/finance';

describe('Phase 3 — Fees, Invoicing & Payment Security', () => {
  it('calculates remaining balance and partial/paid/overdue invoice statuses accurately', () => {
    expect(computeInvoiceBalance(11500, 4000)).toBe(7500);
    expect(computeInvoiceBalance(11500, 12000)).toBe(0);

    expect(computeNextInvoiceStatus(11500, 11500, '2026-12-05', '2026-12-10')).toBe('paid');
    expect(computeNextInvoiceStatus(11500, 5000, '2026-12-05', '2026-12-10')).toBe('partial');
    expect(computeNextInvoiceStatus(11500, 0, '2026-12-05', '2026-12-10')).toBe('overdue');
    expect(computeNextInvoiceStatus(11500, 0, '2026-12-25', '2026-12-10')).toBe('unpaid');
  });

  it('respects grace period and daily cap when computing overdue late fees', () => {
    expect(computeLateFee('2026-12-05', 5, 50, 2500, '2026-12-10')).toBe(0);
    expect(computeLateFee('2026-12-05', 5, 50, 2500, '2026-12-13')).toBe(150);
    expect(computeLateFee('2026-09-01', 5, 50, 2500, '2026-12-18')).toBe(2500);
  });

  it('verifies immutable financial history and server-side webhook signature checks', () => {
    const sql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/202612180004_fees_payments_reminders.sql'),
      'utf8',
    );
    const webhookFn = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/functions/razorpay-webhook/index.ts'),
      'utf8',
    );

    expect(sql).toContain('payment_webhook_events');
    expect(sql).toContain('provider_event_id text NOT NULL UNIQUE');
    expect(sql).toContain('idx_one_active_monthly_invoice');
    expect(sql).not.toContain('FOR DELETE');

    expect(webhookFn).toContain('x-razorpay-signature');
    expect(webhookFn).toContain('verifyHmacSha256');
    expect(webhookFn).toContain('already_processed');
  });
});
