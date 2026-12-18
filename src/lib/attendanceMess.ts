export type MealType = 'breakfast' | 'lunch' | 'snacks' | 'dinner';

export interface AttendanceEventSummary {
  resident_id: string;
  event_type: 'check_in' | 'check_out' | 'manual_correction';
  effective_presence: 'inside' | 'outside';
  recorded_at: string;
}

export function deriveResidentPresenceMap(
  events: AttendanceEventSummary[],
): Map<string, 'inside' | 'outside'> {
  const sorted = [...events].sort(
    (a, b) => new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime(),
  );
  const map = new Map<string, 'inside' | 'outside'>();
  for (const ev of sorted) {
    if (!map.has(ev.resident_id)) {
      map.set(ev.resident_id, ev.effective_presence);
    }
  }
  return map;
}

export interface MealIntentionRecord {
  meal_type: MealType;
  will_attend: boolean;
}

export interface MealConsumptionRecord {
  meal_type: MealType;
  plates_consumed: number;
}

export interface KitchenMealCounts {
  mealType: MealType;
  expectedCount: number;
  actualConsumed: number;
  variance: number;
}

/**
 * Separates resident meal intentions from hostel attendance and actual meal consumption.
 */
export function computeKitchenMealCounts(
  intentions: MealIntentionRecord[],
  consumptions: MealConsumptionRecord[],
): KitchenMealCounts[] {
  const meals: MealType[] = ['breakfast', 'lunch', 'snacks', 'dinner'];
  return meals.map((mealType) => {
    const expectedCount = intentions.filter((i) => i.meal_type === mealType && i.will_attend).length;
    const actualConsumed = consumptions
      .filter((c) => c.meal_type === mealType)
      .reduce((acc, c) => acc + c.plates_consumed, 0);
    return {
      mealType,
      expectedCount,
      actualConsumed,
      variance: expectedCount - actualConsumed,
    };
  });
}

export function isBeforeMealCutoff(
  mealDateIso: string,
  startTimeHhMm: string,
  cutoffMinutesBefore: number,
  now = new Date(),
): boolean {
  // Interpret hostel meal schedule in Asia/Kolkata (+05:30)
  const mealStart = new Date(`${mealDateIso}T${startTimeHhMm}:00+05:30`);
  const cutoffMs = mealStart.getTime() - cutoffMinutesBefore * 60_000;
  return now.getTime() <= cutoffMs;
}
