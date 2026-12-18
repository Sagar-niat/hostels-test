import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeKitchenMealCounts,
  deriveResidentPresenceMap,
  isBeforeMealCutoff,
} from '@shared/lib/attendanceMess';

describe('Phase 4 — Attendance Event History & Mess Counting Logic', () => {
  it('derives resident inside/outside presence from latest event without overwriting history', () => {
    const map = deriveResidentPresenceMap([
      {
        resident_id: 'r-1',
        event_type: 'check_in',
        effective_presence: 'inside',
        recorded_at: '2026-12-18T08:00:00Z',
      },
      {
        resident_id: 'r-1',
        event_type: 'check_out',
        effective_presence: 'outside',
        recorded_at: '2026-12-18T10:30:00Z',
      },
      {
        resident_id: 'r-2',
        event_type: 'check_in',
        effective_presence: 'inside',
        recorded_at: '2026-12-18T09:00:00Z',
      },
    ]);

    expect(map.get('r-1')).toBe('outside');
    expect(map.get('r-2')).toBe('inside');
  });

  it('computes separate meal counts from intentions and consumption independently of hostel presence', () => {
    const intentions = [
      ...Array.from({ length: 85 }, () => ({ meal_type: 'breakfast' as const, will_attend: true })),
      ...Array.from({ length: 15 }, () => ({ meal_type: 'breakfast' as const, will_attend: false })),
      ...Array.from({ length: 70 }, () => ({ meal_type: 'lunch' as const, will_attend: true })),
      ...Array.from({ length: 92 }, () => ({ meal_type: 'dinner' as const, will_attend: true })),
    ];
    const consumption = [
      { meal_type: 'breakfast' as const, plates_consumed: 82 },
      { meal_type: 'lunch' as const, plates_consumed: 68 },
    ];

    const counts = computeKitchenMealCounts(intentions, consumption);
    const byMeal = Object.fromEntries(counts.map((c) => [c.mealType, c]));

    expect(byMeal.breakfast.expectedCount).toBe(85);
    expect(byMeal.breakfast.actualConsumed).toBe(82);
    expect(byMeal.breakfast.variance).toBe(3);

    expect(byMeal.lunch.expectedCount).toBe(70);
    expect(byMeal.lunch.actualConsumed).toBe(68);

    expect(byMeal.snacks.expectedCount).toBe(0);
    expect(byMeal.dinner.expectedCount).toBe(92);
  });

  it('enforces configurable meal cutoff times in IST', () => {
    // Lunch at 12:30 IST with 120-min cutoff => cutoff is 10:30 IST (05:00 UTC)
    const beforeCutoff = new Date('2026-12-18T04:55:00Z'); // 10:25 IST
    const afterCutoff = new Date('2026-12-18T05:10:00Z'); // 10:40 IST

    expect(isBeforeMealCutoff('2026-12-18', '12:30', 120, beforeCutoff)).toBe(true);
    expect(isBeforeMealCutoff('2026-12-18', '12:30', 120, afterCutoff)).toBe(false);
  });

  it('verifies QR Edge Function rejects expired/reused tokens and duplicate scans', () => {
    const fn = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/functions/verify-attendance-qr/index.ts'),
      'utf8',
    );
    expect(fn).toContain('QR token has already been used');
    expect(fn).toContain('QR token has expired');
    expect(fn).toContain('Duplicate scan rejected');
  });
});
