import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Phase 2 — Rooms, Beds & Resident Lifecycle SQL Invariants', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/202612180003_rooms_beds_residents.sql',
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');

  it('enforces database-level unique partial indexes to prevent double bed and resident allocation', () => {
    expect(sql).toContain('idx_one_active_allocation_per_bed');
    expect(sql).toContain('ON public.resident_allocations(bed_id)');
    expect(sql).toContain('idx_one_active_allocation_per_resident');
    expect(sql).toContain('ON public.resident_allocations(resident_id)');
    expect(sql).toContain('WHERE is_active = true');
  });

  it('uses row-level locking (FOR UPDATE) and maintenance checks in admit_resident and transfer_resident_bed', () => {
    expect(sql).toContain('FOR UPDATE OF b');
    expect(sql).toContain('is_maintenance_blocked');
    expect(sql).toContain('next_resident_code');
    expect(sql).toContain('checkout_resident');
  });

  it('enforces subscription plan max_beds limit via database trigger', () => {
    expect(sql).toContain('enforce_plan_bed_limit');
    expect(sql).toContain('trg_enforce_plan_bed_limit');
    expect(sql).toContain('sp.max_beds');
  });

  it('enables RLS on all Phase 2 tables and creates private resident-files storage bucket', () => {
    const tables = [
      'buildings',
      'floors',
      'rooms',
      'beds',
      'resident_code_counters',
      'residents',
      'guardians',
      'resident_documents',
      'resident_allocations',
    ];
    for (const table of tables) {
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
    expect(sql).toContain("'resident-files'");
    expect(sql).toContain('false');
  });
});
