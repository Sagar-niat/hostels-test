import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function walkFiles(dir: string): string[] {
  const results: string[] = [];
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

describe('Phase 8 — Security Audit, RLS Completeness & Business Workflows', () => {
  it('never exposes service-role keys, Razorpay secrets, or provider API tokens in frontend src/', () => {
    const srcFiles = walkFiles(path.resolve(process.cwd(), 'src')).filter(
      (f) => !f.endsWith('phase8.security_workflows.test.ts'),
    );

    const forbiddenPatterns = [
      'SUPABASE_SERVICE_ROLE_KEY',
      'RAZORPAY_KEY_SECRET',
      'RAZORPAY_WEBHOOK_SECRET',
      'RESEND_API_KEY',
      'WHATSAPP_API_TOKEN',
      'service_role',
    ];

    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const secret of forbiddenPatterns) {
        expect(content, `${file} must not reference ${secret}`).not.toContain(secret);
      }
    }
  });

  it('verifies every database table across all 7 migrations has Row Level Security enabled', () => {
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

    // Workflow 1: Hostel onboarding & approval
    expect(allSql).toContain('register_hostel_tenant');
    expect(allSql).toContain('super_admin_update_tenant_status');
    // Workflow 2: Resident admission & room/bed allocation
    expect(allSql).toContain('admit_resident');
    expect(allSql).toContain('transfer_resident_bed');
    // Workflow 3: Monthly fee cycle
    expect(allSql).toContain('generate_monthly_invoices');
    expect(allSql).toContain('record_manual_payment');
    expect(allSql).toContain('apply_overdue_late_fees');
    // Workflow 4: Food planning
    expect(allSql).toContain('set_resident_meal_availability');
    // Workflow 5: Attendance
    expect(allSql).toContain('record_staff_attendance');
    // Workflow 6: Complaints
    expect(allSql).toContain('complaint_updates');
    // Workflow 7: Checkout
    expect(allSql).toContain('checkout_resident');
  });

  it('verifies production vercel.json security headers and SPA fallback exist', () => {
    const vercelConfig = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8'),
    );
    expect(vercelConfig.rewrites[0].destination).toBe('/index.html');
    const headerKeys = vercelConfig.headers[0].headers.map((h: { key: string }) => h.key);
    expect(headerKeys).toContain('X-Content-Type-Options');
    expect(headerKeys).toContain('X-Frame-Options');
  });
});
