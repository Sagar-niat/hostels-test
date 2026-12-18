import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useResidentContext } from '@/hooks/useResidentContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getPreviewMessData } from '@/lib/previewData';
import { type MealType } from '@/lib/attendanceMess';
import { formatDateIN } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Alert } from '@/components/ui/alert';

const MEALS: { key: MealType; label: string; defaultTime: string }[] = [
  { key: 'breakfast', label: 'Breakfast', defaultTime: '07:30 AM' },
  { key: 'lunch', label: 'Lunch', defaultTime: '12:30 PM' },
  { key: 'snacks', label: 'Evening Snacks', defaultTime: '05:00 PM' },
  { key: 'dinner', label: 'Dinner', defaultTime: '08:00 PM' },
];

export function ResidentFoodPage() {
  const { activeTenant, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const residentQuery = useResidentContext();
  const queryClient = useQueryClient();
  const resident = residentQuery.data;

  const [selectedDate, setSelectedDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'destructive'; text: string } | null>(null);

  const foodQuery = useQuery({
    queryKey: ['resident_food', activeTenant?.id, resident?.id, selectedDate, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id && resident?.id),
    queryFn: async () => {
      if (isPreviewMode) {
        const mess = getPreviewMessData(selectedDate);
        return {
          menus: mess.menus,
          availability: [
            { id: 'rf-1', meal_type: 'breakfast', will_attend: true },
            { id: 'rf-2', meal_type: 'lunch', will_attend: true },
            { id: 'rf-3', meal_type: 'snacks', will_attend: false },
            { id: 'rf-4', meal_type: 'dinner', will_attend: true },
          ],
          preference: { diet_type: 'veg' },
          history: [],
        };
      }
      const tenantId = activeTenant!.id;
      const endDate = new Date(new Date(selectedDate).getTime() + 6 * 86_400_000).toISOString().slice(0, 10);
      const [menusRes, availRes, prefRes, historyRes] = await Promise.all([
        supabase
          .from('meal_menus')
          .select('*')
          .eq('tenant_id', tenantId)
          .gte('menu_date', selectedDate)
          .lte('menu_date', endDate)
          .order('menu_date'),
        supabase
          .from('meal_availability')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('resident_id', resident!.id)
          .eq('meal_date', selectedDate),
        supabase.from('meal_preferences').select('*').eq('resident_id', resident!.id).maybeSingle(),
        supabase
          .from('meal_availability')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('resident_id', resident!.id)
          .order('meal_date', { ascending: false })
          .limit(12),
      ]);

      return {
        menus: menusRes.data ?? [],
        availability: availRes.data ?? [],
        preference: prefRes.data,
        history: historyRes.data ?? [],
      };
    },
  });

  const toggleMealMutation = useMutation({
    mutationFn: async ({ mealType, willAttend }: { mealType: MealType; willAttend: boolean }) => {
      const { error } = await supabase.rpc('set_resident_meal_availability', {
        p_meal_date: selectedDate,
        p_meal_type: mealType,
        p_will_attend: willAttend,
      });
      if (error) throw error;
    },
    onSuccess: (_data, vars) => {
      setFeedback({
        type: 'success',
        text: `Saved: ${vars.willAttend ? 'Eating' : 'Opted out of'} ${vars.mealType} on ${formatDateIN(selectedDate)}.`,
      });
      void queryClient.invalidateQueries({ queryKey: ['resident_food'] });
      void queryClient.invalidateQueries({ queryKey: ['resident_home_feed'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Unable to save meal preference' });
    },
  });

  const saveDietMutation = useMutation({
    mutationFn: async (dietType: string) => {
      const { error } = await supabase.from('meal_preferences').upsert(
        {
          tenant_id: activeTenant!.id,
          resident_id: resident!.id,
          diet_type: dietType,
        },
        { onConflict: 'resident_id' },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Dietary preference updated.' });
      void queryClient.invalidateQueries({ queryKey: ['resident_food'] });
    },
  });

  if (!resident) {
    return <Alert variant="info">Resident profile is required to select meals.</Alert>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Food &amp; Menu</h1>
        <input
          type="date"
          aria-label="Choose meal date"
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
          className="min-h-10 rounded-md border border-input bg-card px-3 text-sm"
        />
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      <div className="space-y-3">
        {MEALS.map((meal) => {
          const menu = (foodQuery.data?.menus ?? []).find(
            (m) => m.menu_date === selectedDate && m.meal_type === meal.key,
          );
          const avail = (foodQuery.data?.availability ?? []).find((a) => a.meal_type === meal.key);
          const statusLabel =
            avail === undefined ? 'Not selected' : avail.will_attend ? 'Confirmed: Eating' : 'Opted Out';

          return (
            <Card key={meal.key}>
              <CardHeader className="p-4 pb-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{meal.label}</CardTitle>
                    <CardDescription className="text-xs">Starts {meal.defaultTime}</CardDescription>
                  </div>
                  <Badge
                    variant={
                      avail === undefined ? 'secondary' : avail.will_attend ? 'success' : 'warning'
                    }
                  >
                    {statusLabel}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 p-4 pt-1">
                <p className="text-sm text-muted-foreground">
                  {menu?.is_holiday
                    ? `Mess Holiday: ${menu.holiday_note || 'Closed'}`
                    : menu?.items_summary || 'Standard hostel menu'}
                </p>
                {!menu?.is_holiday ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    <Button
                      size="lg"
                      variant={avail?.will_attend === true ? 'default' : 'outline'}
                      disabled={toggleMealMutation.isPending}
                      onClick={() => toggleMealMutation.mutate({ mealType: meal.key, willAttend: true })}
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      I&apos;m Eating
                    </Button>
                    <Button
                      size="lg"
                      variant={avail?.will_attend === false ? 'destructive' : 'outline'}
                      disabled={toggleMealMutation.isPending}
                      onClick={() => toggleMealMutation.mutate({ mealType: meal.key, willAttend: false })}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      Skip Meal
                    </Button>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Voluntary Dietary Preference */}
      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-base">Dietary Preference (Optional)</CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-0">
          <Label htmlFor="diet-pref" className="visually-hidden">
            Dietary preference
          </Label>
          <NativeSelect
            id="diet-pref"
            value={foodQuery.data?.preference?.diet_type ?? 'veg'}
            onChange={(e) => saveDietMutation.mutate(e.target.value)}
          >
            <option value="veg">Vegetarian</option>
            <option value="eggitarian">Veg + Egg</option>
            <option value="non_veg">Non-Vegetarian</option>
            <option value="jain">Jain</option>
            <option value="vegan">Vegan</option>
          </NativeSelect>
        </CardContent>
      </Card>

      {/* Upcoming Weekly Menu */}
      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-base">Upcoming 7-Day Menu</CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-0">
          {(foodQuery.data?.menus ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No upcoming menus published yet.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {(foodQuery.data?.menus ?? []).map((m) => (
                <li key={m.id} className="py-2">
                  <span className="font-semibold">
                    {formatDateIN(m.menu_date)} · <span className="capitalize">{m.meal_type}</span>:
                  </span>{' '}
                  <span className="text-muted-foreground">{m.is_holiday ? 'Mess Holiday' : m.items_summary}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
