import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BedDouble, IndianRupee, Megaphone, Utensils } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useResidentContext } from '@/hooks/useResidentContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getPreviewMessData, PREVIEW_ATTENDANCE_DATA, PREVIEW_FEES_DATA, PREVIEW_RESIDENT_ID, PREVIEW_STAFF_COMMS_DATA } from '@/lib/previewData';
import { computeInvoiceBalance } from '@/lib/finance';
import { deriveResidentPresenceMap } from '@/lib/attendanceMess';
import { formatDateIN, formatINR } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';

export function ResidentHomePage() {
  const { activeTenant, profile, user, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const residentQuery = useResidentContext();
  const queryClient = useQueryClient();
  const resident = residentQuery.data;

  const homeQuery = useQuery({
    queryKey: ['resident_home_feed', activeTenant?.id, resident?.id, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id && resident?.id),
    queryFn: async () => {
      const today = new Date().toISOString().slice(0, 10);
      if (isPreviewMode) {
        const mess = getPreviewMessData(today);
        return {
          menus: mess.menus,
          availability: [
            { id: 'ma-1', meal_type: 'breakfast', will_attend: true },
            { id: 'ma-2', meal_type: 'lunch', will_attend: true },
            { id: 'ma-3', meal_type: 'dinner', will_attend: true },
          ],
          invoices: PREVIEW_FEES_DATA.invoices.filter((i) => i.resident.id === PREVIEW_RESIDENT_ID),
          attendance: PREVIEW_ATTENDANCE_DATA.events.filter((e) => e.resident_id === PREVIEW_RESIDENT_ID),
          announcements: PREVIEW_STAFF_COMMS_DATA.announcements,
          notifications: [
            {
              id: 'n-1',
              title: 'Payment Receipt Issued',
              body: 'Receipt RCP-202612-0001 for ₹13,000 has been recorded.',
              is_read: false,
            },
          ],
        };
      }
      const tenantId = activeTenant!.id;

      const residentId = resident!.id;
      const [menusRes, availRes, invRes, attRes, annRes, notifRes] = await Promise.all([
        supabase.from('meal_menus').select('*').eq('tenant_id', tenantId).eq('menu_date', today),
        supabase
          .from('meal_availability')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('resident_id', residentId)
          .eq('meal_date', today),
        supabase
          .from('fee_invoices')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('resident_id', residentId)
          .neq('status', 'void')
          .order('due_date', { ascending: true }),
        supabase
          .from('attendance_events')
          .select('resident_id, event_type, effective_presence, recorded_at')
          .eq('tenant_id', tenantId)
          .eq('resident_id', residentId)
          .order('recorded_at', { ascending: false })
          .limit(5),
        supabase.from('announcements').select('*').eq('tenant_id', tenantId).order('published_at', { ascending: false }).limit(4),
        supabase
          .from('notifications')
          .select('*')
          .eq('recipient_user_id', user!.id)
          .order('created_at', { ascending: false })
          .limit(5),
      ]);

      return {
        menus: menusRes.data ?? [],
        availability: availRes.data ?? [],
        invoices: invRes.data ?? [],
        attendance: attRes.data ?? [],
        announcements: annRes.data ?? [],
        notifications: notifRes.data ?? [],
      };
    },
  });

  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      await supabase
        .from('notifications')
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq('id', id);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['resident_home_feed'] });
    },
  });

  if (residentQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (!hasBackendOrPreview) {
    return (
      <Alert variant="warning" title="Database not configured">
        Configure Supabase in <code>.env.local</code> to load your resident dashboard.
      </Alert>
    );
  }

  if (!resident) {
    return (
      <Alert variant="info" title="Resident profile not linked yet">
        Your account is authenticated, but an administrator has not linked your resident admission record yet.
      </Alert>
    );
  }

  const activeAlloc = resident.allocations?.find((a) => a.is_active);
  const presenceMap = deriveResidentPresenceMap(homeQuery.data?.attendance ?? []);
  const currentPresence = presenceMap.get(resident.id) ?? 'inside';

  const outstanding = (homeQuery.data?.invoices ?? []).reduce(
    (sum, i) => sum + computeInvoiceBalance(Number(i.total_amount), Number(i.paid_amount)),
    0,
  );
  const nextDue = (homeQuery.data?.invoices ?? []).find((i) => i.status !== 'paid');
  const confirmedMeals = (homeQuery.data?.availability ?? []).filter((a) => a.will_attend).length;

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-primary p-5 text-primary-foreground shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs uppercase tracking-wider text-primary-foreground/80">
              {resident.resident_code}
            </p>
            <h1 className="mt-0.5 text-xl font-bold">
              Namaste, {(profile?.full_name || resident.full_name).split(' ')[0]}
            </h1>
          </div>
          <Badge variant={currentPresence === 'inside' ? 'success' : 'warning'}>
            {currentPresence === 'inside' ? 'In Hostel' : 'Outside'}
          </Badge>
        </div>
        <div className="mt-3 flex items-center gap-2 text-sm text-primary-foreground/90">
          <BedDouble className="h-4 w-4" aria-hidden="true" />
          {activeAlloc ? (
            <span>
              Room {activeAlloc.room?.room_number} · Bed {activeAlloc.bed?.bed_label}
            </span>
          ) : (
            <span>Bed pending assignment</span>
          )}
        </div>
      </div>

      {/* Quick Summary Cards */}
      <div className="grid grid-cols-2 gap-3">
        <Card>
          <CardHeader className="p-4 pb-1">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <IndianRupee className="h-3.5 w-3.5" aria-hidden="true" />
              Due Balance
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="text-xl font-bold">{formatINR(outstanding)}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {nextDue ? `Due ${formatDateIN(nextDue.due_date)}` : 'All dues paid'}
            </p>
            <Button asChild size="sm" variant="outline" className="mt-3 w-full">
              <Link to="/resident/fees">View Fees</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Utensils className="h-3.5 w-3.5" aria-hidden="true" />
              Today&apos;s Meals
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="text-xl font-bold">{confirmedMeals} confirmed</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Tap to opt in or out</p>
            <Button asChild size="sm" variant="default" className="mt-3 w-full">
              <Link to="/resident/food">Select Meals</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Today's Menu */}
      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-base">Today&apos;s Menu</CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-0">
          {(homeQuery.data?.menus ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Today&apos;s menu has not been posted yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {(homeQuery.data?.menus ?? []).map((m) => (
                <li key={m.id} className="flex justify-between gap-2 border-b border-border pb-1.5 last:border-none last:pb-0">
                  <span className="font-medium capitalize">{m.meal_type}</span>
                  <span className="text-right text-muted-foreground">
                    {m.is_holiday ? `Holiday: ${m.holiday_note}` : m.items_summary}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Announcements */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between p-4 pb-2">
          <CardTitle className="text-base">Hostel Announcements</CardTitle>
          <Megaphone className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        </CardHeader>
        <CardContent className="p-4 pt-0">
          {(homeQuery.data?.announcements ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No announcements right now.</p>
          ) : (
            <ul className="space-y-2.5">
              {(homeQuery.data?.announcements ?? []).map((a) => (
                <li key={a.id} className="rounded-lg bg-muted/50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{a.title}</span>
                    <Badge variant={a.category === 'emergency' ? 'destructive' : 'secondary'}>
                      {a.category}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{a.body}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Notifications */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between p-4 pb-2">
          <CardTitle className="text-base">Recent Notifications</CardTitle>
          <Bell className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        </CardHeader>
        <CardContent className="p-4 pt-0">
          {(homeQuery.data?.notifications ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">You are all caught up.</p>
          ) : (
            <ul className="divide-y divide-border">
              {(homeQuery.data?.notifications ?? []).map((n) => (
                <li key={n.id} className="flex items-start justify-between gap-2 py-2.5">
                  <div>
                    <p className="text-sm font-medium">{n.title}</p>
                    <p className="text-xs text-muted-foreground">{n.body}</p>
                  </div>
                  {!n.is_read ? (
                    <Button size="sm" variant="ghost" onClick={() => markReadMutation.mutate(n.id)}>
                      Mark read
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
