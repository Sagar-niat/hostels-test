import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase 8 — 3-App Monorepo Security Audit, RLS Completeness & Workflows', () => {
  it('never exposes service-role keys, Razorpay secrets, or provider API tokens in any of the 3 frontend apps or shared package', () => {
    const frontendFiles = [
      ...walkFiles(path.resolve(process.cwd(), 'packages/shared/src')),
      ...walkFiles(path.resolve(process.cwd(), 'apps/admin/src')),
      ...walkFiles(path.resolve(process.cwd(), 'apps/resident/src')),
      ...walkFiles(path.resolve(process.cwd(), 'apps/super-admin/src')),
    ];

    const forbiddenPatterns = [
      'SUPABASE_SERVICE_ROLE_KEY',
      'RAZORPAY_KEY_SECRET',
      'RAZORPAY_WEBHOOK_SECRET',
      'RESEND_API_KEY',
      'WHATSAPP_API_TOKEN',
      'service_role',
    ];

    for (const file of frontendFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const secret of forbiddenPatterns) {
        expect(content, `${file} must not reference ${secret}`).not.toContain(secret);
      }
    }
  });

  it('verifies all 3 standalone frontend applications exist with independent Vite + Vercel configs', () => {
    for (const app of ['admin', 'resident', 'super-admin']) {
      expect(fs.existsSync(path.resolve(process.cwd(), `apps/${app}/package.json`))).toBe(true);
      expect(fs.existsSync(path.resolve(process.cwd(), `apps/${app}/vite.config.ts`))).toBe(true);
      expect(fs.existsSync(path.resolve(process.cwd(), `apps/${app}/index.html`))).toBe(true);
      expect(fs.existsSync(path.resolve(process.cwd(), `apps/${app}/vercel.json`))).toBe(true);
    }
  });

  it('verifies every database table across all 8 migrations has Row Level Security enabled', () => {
    const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
    const migrationFiles = fs.readdirSync(migrationsDir).sort();
    expect(migrationFiles).toHaveLength(8);

    const allSql = migrationFiles
      .map((f) => fs.readFileSync(path.join(migrationsDir, f), 'utf8'))
      .join('\n');

    const createdTables = [...allSql.matchAll(/CREATE TABLE IF NOT EXISTS public\.([a-z_]+)/g)].map(
      (m) => m[1],
    );
    expect(createdTables.length).toBeGreaterThanOrEqual(30);

    for (const table of createdTables) {
      expect(allSql, `Missing RLS on ${table}`).toContain(
        `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`,
      );
    }
  });

  it('verifies all 7 critical business workflows have complete backend RPC/function coverage', () => {
    const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
    const allSql = fs
      .readdirSync(migrationsDir)
      .map((f) => fs.readFileSync(path.join(migrationsDir, f), 'utf8'))
      .join('\n');

    expect(allSql).toContain('register_hostel_tenant');
    expect(allSql).toContain('super_admin_update_tenant_status');
    expect(allSql).toContain('admit_resident');
    expect(allSql).toContain('transfer_resident_bed');
    expect(allSql).toContain('generate_monthly_invoices');
    expect(allSql).toContain('record_manual_payment');
    expect(allSql).toContain('apply_overdue_late_fees');
    expect(allSql).toContain('set_resident_meal_availability');
    expect(allSql).toContain('record_staff_attendance');
    expect(allSql).toContain('complaint_updates');
    expect(allSql).toContain('checkout_resident');
  });
});
