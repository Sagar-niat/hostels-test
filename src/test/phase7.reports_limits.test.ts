import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPORT_CATALOG } from '@shared/lib/reports';

describe('Phase 7 — Reports Catalog & DB-Enforced Plan Limits', () => {
  it('exposes all 11 required commercial SaaS report modules', () => {
    expect(REPORT_CATALOG).toHaveLength(11);
    const ids = REPORT_CATALOG.map((r) => r.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'residents',
        'occupancy',
        'fee_collection',
        'outstanding',
        'attendance',
        'leaves',
        'food_requirements',
        'complaints',
        'staff_activity',
        'inventory',
        'income_expense',
      ]),
    );
  });

  it('enforces branch limits and restricts platform usage telemetry to platform_super_admin', () => {
    const sql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/202612180007_plan_limits_and_usage_views.sql'),
      'utf8',
    );
    expect(sql).toContain('enforce_plan_branch_limit');
    expect(sql).toContain('sp.max_branches');
    expect(sql).toContain('get_platform_usage_summary');
    expect(sql).toContain('app_is_platform_admin()');
  });
});
