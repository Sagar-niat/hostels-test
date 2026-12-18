import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Utensils } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getPreviewMessData } from '@/lib/previewData';
import { computeKitchenMealCounts, type MealType } from '@/lib/attendanceMess';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Alert } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const MEALS: { key: MealType; label: string }[] = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'snacks', label: 'Evening Snacks' },
  { key: 'dinner', label: 'Dinner' },
];

export function AdminMessPage() {
  const { activeTenant, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const queryClient = useQueryClient();
  const [selectedDate, setSelectedDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'destructive'; text: string } | null>(null);

  // Menu dialog
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [menuMeal, setMenuMeal] = React.useState<MealType>('breakfast');
  const [menuItems, setMenuItems] = React.useState('');
  const [isHoliday, setIsHoliday] = React.useState(false);
  const [holidayNote, setHolidayNote] = React.useState('');

  // Actual consumption dialog
  const [consumeOpen, setConsumeOpen] = React.useState(false);
  const [consumeMeal, setConsumeMeal] = React.useState<MealType>('lunch');
  const [consumePlates, setConsumePlates] = React.useState('1');
  const [consumeNotes, setConsumeNotes] = React.useState('');

  const messQuery = useQuery({
    queryKey: ['admin_mess', activeTenant?.id, selectedDate, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id),
    queryFn: async () => {
      if (isPreviewMode) return getPreviewMessData(selectedDate);
      const tenantId = activeTenant!.id;
      const [availRes, consRes, menusRes, prefsRes] = await Promise.all([
        supabase
          .from('meal_availability')
          .select('meal_type, will_attend')
          .eq('tenant_id', tenantId)
          .eq('meal_date', selectedDate),
        supabase
          .from('meal_consumption')
          .select('meal_type, plates_consumed')
          .eq('tenant_id', tenantId)
          .eq('meal_date', selectedDate),
        supabase
          .from('meal_menus')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('menu_date', selectedDate),
        supabase.from('meal_preferences').select('diet_type').eq('tenant_id', tenantId),
      ]);

      if (availRes.error) throw availRes.error;
      if (consRes.error) throw consRes.error;
      if (menusRes.error) throw menusRes.error;
      if (prefsRes.error) throw prefsRes.error;

      return {
        availability: availRes.data ?? [],
        consumption: consRes.data ?? [],
        menus: menusRes.data ?? [],
        preferences: prefsRes.data ?? [],
      };
    },
  });

  const kitchenCounts = React.useMemo(() => {
    return computeKitchenMealCounts(
      (messQuery.data?.availability ?? []) as { meal_type: MealType; will_attend: boolean }[],
      (messQuery.data?.consumption ?? []) as { meal_type: MealType; plates_consumed: number }[],
    );
  }, [messQuery.data]);

  const saveMenuMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('meal_menus').upsert(
        {
          tenant_id: activeTenant!.id,
          menu_date: selectedDate,
          meal_type: menuMeal,
          items_summary: menuItems.trim(),
          is_holiday: isHoliday,
          holiday_note: holidayNote.trim(),
        },
        { onConflict: 'tenant_id,menu_date,meal_type' },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Meal menu updated.' });
      setMenuOpen(false);
      setMenuItems('');
      setIsHoliday(false);
      setHolidayNote('');
      void queryClient.invalidateQueries({ queryKey: ['admin_mess'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Failed to save menu' });
    },
  });

  const recordConsumptionMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('meal_consumption').insert({
        tenant_id: activeTenant!.id,
        meal_date: selectedDate,
        meal_type: consumeMeal,
        plates_consumed: Math.max(1, Number(consumePlates) || 1),
        notes: consumeNotes.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Actual meal consumption recorded.' });
      setConsumeOpen(false);
      setConsumeNotes('');
      void queryClient.invalidateQueries({ queryKey: ['admin_mess'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Failed to record consumption' });
    },
  });

  const dietCounts = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const p of messQuery.data?.preferences ?? []) {
      map.set(p.diet_type, (map.get(p.diet_type) ?? 0) + 1);
    }
    return Array.from(map.entries());
  }, [messQuery.data?.preferences]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Food &amp; Mess Kitchen Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Expected meal counts are computed directly from resident meal intentions — independent of gate presence.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            aria-label="Select mess date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="w-auto"
          />
          <Button variant="outline" onClick={() => setConsumeOpen(true)}>
            Log Actual Plates
          </Button>
          <Button onClick={() => setMenuOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Set Daily Menu
          </Button>
        </div>
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      {!hasBackendOrPreview ? (
        <Alert variant="warning">Connect Supabase in <code>.env.local</code> to load kitchen counts and menus.</Alert>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {kitchenCounts.map((mc) => {
              const label = MEALS.find((m) => m.key === mc.mealType)?.label ?? mc.mealType;
              const menu = (messQuery.data?.menus ?? []).find((m) => m.meal_type === mc.mealType);
              return (
                <Card key={mc.mealType}>
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-base">{label}</CardTitle>
                    <Utensils className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <div>
                      <p className="text-3xl font-bold">{mc.expectedCount}</p>
                      <p className="text-xs text-muted-foreground">Expected plates (confirmed intentions)</p>
                    </div>
                    <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
                      <span>Actual served: {mc.actualConsumed}</span>
                      <Badge variant={mc.variance > 0 ? 'warning' : 'secondary'}>
                        Diff: {mc.variance}
                      </Badge>
                    </div>
                    {menu?.is_holiday ? (
                      <Badge variant="destructive">Mess Holiday: {menu.holiday_note || 'Closed'}</Badge>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Menu: {menu?.items_summary || 'Not published yet'}
                      </p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Voluntary Resident Dietary Preferences</CardTitle>
              <CardDescription>Helps kitchen staff plan vegetarian, Jain, vegan, and non-veg portions.</CardDescription>
            </CardHeader>
            <CardContent>
              {dietCounts.length === 0 ? (
                <p className="text-sm text-muted-foreground">No resident dietary preferences submitted yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {dietCounts.map(([diet, count]) => (
                    <Badge key={diet} variant="outline" className="px-3 py-1 text-sm capitalize">
                      {diet.replace('_', '-')}: {count}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* Set Menu Dialog */}
      <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Configure Menu ({selectedDate})</DialogTitle>
            <DialogDescription>Residents see this menu immediately in their Food &amp; Menu tab.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="menu-meal">Meal</Label>
              <NativeSelect
                id="menu-meal"
                value={menuMeal}
                onChange={(e) => setMenuMeal(e.target.value as MealType)}
              >
                {MEALS.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="menu-items">Menu Items</Label>
              <Input
                id="menu-items"
                placeholder="e.g., Idli, Sambar, Coconut Chutney, Tea"
                value={menuItems}
                onChange={(e) => setMenuItems(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={isHoliday} onChange={(e) => setIsHoliday(e.target.checked)} />
              Mark as Food Holiday (Mess Closed)
            </label>
            {isHoliday ? (
              <div className="space-y-1.5">
                <Label htmlFor="menu-holiday-note">Holiday Notice</Label>
                <Input
                  id="menu-holiday-note"
                  placeholder="e.g., Festival holiday"
                  value={holidayNote}
                  onChange={(e) => setHolidayNote(e.target.value)}
                />
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMenuOpen(false)}>
              Cancel
            </Button>
            <Button disabled={saveMenuMutation.isPending} onClick={() => saveMenuMutation.mutate()}>
              Save Menu
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Log Consumption Dialog */}
      <Dialog open={consumeOpen} onOpenChange={setConsumeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Actual Meal Collection ({selectedDate})</DialogTitle>
            <DialogDescription>
              Logged separately from attendance and expected meal intentions to reduce food waste.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="cons-meal">Meal</Label>
              <NativeSelect
                id="cons-meal"
                value={consumeMeal}
                onChange={(e) => setConsumeMeal(e.target.value as MealType)}
              >
                {MEALS.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cons-plates">Actual Plates Served</Label>
              <Input
                id="cons-plates"
                inputMode="numeric"
                value={consumePlates}
                onChange={(e) => setConsumePlates(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cons-notes">Kitchen Notes</Label>
              <Input id="cons-notes" value={consumeNotes} onChange={(e) => setConsumeNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConsumeOpen(false)}>
              Cancel
            </Button>
            <Button disabled={recordConsumptionMutation.isPending} onClick={() => recordConsumptionMutation.mutate()}>
              Save Consumption
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
