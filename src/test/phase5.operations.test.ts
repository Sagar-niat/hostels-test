import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Phase 5 — Complaints, Staff RBAC, Inventory & Notification Security', () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/202612180006_complaints_staff_inventory_comms.sql'),
    'utf8',
  );
  const dispatchFn = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/functions/dispatch-notification/index.ts'),
    'utf8',
  );

  it('hides internal complaint notes from residents in RLS policies', () => {
    expect(sql).toContain('is_internal_note = false');
    expect(sql).toContain('ALTER TABLE public.complaint_updates ENABLE ROW LEVEL SECURITY;');
  });

  it('enforces plan staff limit and atomic non-negative inventory stock checks', () => {
    expect(sql).toContain('enforce_plan_staff_limit');
    expect(sql).toContain('record_inventory_transaction');
    expect(sql).toContain('Insufficient stock');
  });

  it('logs honest provider delivery status and prevents duplicate notifications via dedupe_key', () => {
    expect(sql).toContain('dedupe_key text UNIQUE');
    expect(sql).toContain("'awaiting_credentials'");
    expect(dispatchFn).toContain('deduplicated');
    expect(dispatchFn).toContain('awaiting_credentials');
    expect(dispatchFn).toContain('notification_delivery_logs');
  });
});
