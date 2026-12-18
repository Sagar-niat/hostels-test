import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BedDouble,
  Building2,
  CalendarRange,
  CheckCircle2,
  IndianRupee,
  MessageSquareWarning,
  Users,
  Utensils,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { PREVIEW_ADMIN_DASHBOARD } from '@/lib/previewData';
import { formatDateIN, formatDateTimeIN, formatINR } from '@/lib/utils';
import type { AuditLog, Bed, Resident, Room } from '@/types/database';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';

function getDefaultDateRange() {
  const end = new Date();
  const start = new Date(end.getFullYear(), end.getMonth(), 1);
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

export function AdminDashboardPage() {
  const { activeTenant, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const defaults = React.useMemo(() => getDefaultDateRange(), []);
  const [startDate, setStartDate] = React.useState(defaults.startDate);
  const [endDate, setEndDate] = React.useState(defaults.endDate);

  const dashboardQuery = useQuery({
    queryKey: ['admin_dashboard', activeTenant?.id, startDate, endDate, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id),
    queryFn: async () => {
      if (isPreviewMode) return PREVIEW_ADMIN_DASHBOARD;
      const tenantId = activeTenant!.id;
      const today = new Date().toISOString().slice(0, 10);

      const [residentsRes, roomsRes, bedsRes, auditRes] = await Promise.all([
        supabase
          .from('residents')
          .select('id, status, joining_date, checkout_date, monthly_rent_inr, created_at')
          .eq('tenant_id', tenantId),
        supabase
          .from('rooms')
          .select('id, room_number, room_type, capacity, is_maintenance_blocked')
          .eq('tenant_id', tenantId),
        supabase.from('beds').select('id, status').eq('tenant_id', tenantId),
        supabase
          .from('audit_logs')
          .select('*')
          .eq('tenant_id', tenantId)
          .order('created_at', { ascending: false })
          .limit(8),
      ]);

      if (residentsRes.error) throw residentsRes.error;
      if (roomsRes.error) throw roomsRes.error;
      if (bedsRes.error) throw bedsRes.error;
      if (auditRes.error) throw auditRes.error;

      // Optional queries for modules added in Phases 3-5; degrade cleanly if migrations not yet applied
      const [invoicesRes, complaintsRes, mealAvailRes, attendanceRes] = await Promise.all([
        supabase
          .from('fee_invoices')
          .select('id, total_amount, paid_amount, status, due_date, billing_month')
          .eq('tenant_id', tenantId),
        supabase
          .from('complaints')
          .select('id, status')
          .eq('tenant_id', tenantId),
        supabase
          .from('meal_availability')
          .select('meal_type, will_attend')
          .eq('tenant_id', tenantId)
          .eq('meal_date', today)
          .eq('will_attend', true),
        supabase
          .from('attendance_events')
          .select('resident_id, event_type, recorded_at')
          .eq('tenant_id', tenantId)
          .order('recorded_at', { ascending: false }),
      ]);

      const residents = (residentsRes.data ?? []) as Pick<
        Resident,
        'id' | 'status' | 'joining_date' | 'checkout_date' | 'monthly_rent_inr' | 'created_at'
      >[];
      const rooms = (roomsRes.data ?? []) as Pick<
        Room,
        'id' | 'room_number' | 'room_type' | 'capacity' | 'is_maintenance_blocked'
      >[];
      const beds = (bedsRes.data ?? []) as Pick<Bed, 'id' | 'status'>[];
      const audits = (auditRes.data ?? []) as AuditLog[];

      const activeResidents = residents.filter((r) => r.status === 'active');
      const occupiedBeds = beds.filter((b) => b.status === 'occupied').length;
      const availableBeds = beds.filter((b) => b.status === 'available').length;
      const todayCheckIns = residents.filter((r) => r.joining_date === today).length;
      const todayCheckOuts = residents.filter((r) => r.checkout_date === today).length;

      const invoices = invoicesRes.error ? [] : (invoicesRes.data ?? []);
      const feesCollected = invoices
        .filter((inv) => inv.due_date >= startDate && inv.due_date <= endDate)
        .reduce((acc, inv) => acc + Number(inv.paid_amount ?? 0), 0);
      const outstandingFees = invoices
        .filter((inv) => inv.status !== 'void' && inv.status !== 'paid')
        .reduce((acc, inv) => acc + Math.max(0, Number(inv.total_amount ?? 0) - Number(inv.paid_amount ?? 0)), 0);
      const overdueCount = invoices.filter((inv) => inv.status === 'overdue').length;

      const complaints = complaintsRes.error ? [] : (complaintsRes.data ?? []);
      const pendingComplaints = complaints.filter((c) => c.status !== 'resolved' && c.status !== 'closed').length;

      const meals = mealAvailRes.error ? [] : (mealAvailRes.data ?? []);
      const breakfastCount = meals.filter((m) => m.meal_type === 'breakfast').length;
      const lunchCount = meals.filter((m) => m.meal_type === 'lunch').length;
      const dinnerCount = meals.filter((m) => m.meal_type === 'dinner').length;

      // Compute latest inside/outside state per active resident from attendance_events
      const latestEventByResident = new Map<string, string>();
      if (!attendanceRes.error && attendanceRes.data) {
        for (const ev of attendanceRes.data) {
          if (!latestEventByResident.has(ev.resident_id)) {
            latestEventByResident.set(ev.resident_id, ev.event_type);
          }
        }
      }
      let insideCount = 0;
      let outsideCount = 0;
      for (const r of activeResidents) {
        const last = latestEventByResident.get(r.id);
        if (last === 'check_out') outsideCount += 1;
        else if (last === 'check_in') insideCount += 1;
      }

      const roomTypeMap = new Map<string, { type: string; capacity: number; rooms: number }>();
      for (const rm of rooms) {
        const cur = roomTypeMap.get(rm.room_type) ?? { type: rm.room_type, capacity: 0, rooms: 0 };
        cur.capacity += rm.capacity;
        cur.rooms += 1;
        roomTypeMap.set(rm.room_type, cur);
      }

      return {
        totalActiveResidents: activeResidents.length,
        occupiedBeds,
        availableBeds,
        totalRooms: rooms.length,
        todayCheckIns,
        todayCheckOuts,
        insideCount,
        outsideCount,
        breakfastCount,
        lunchCount,
        dinnerCount,
        feesCollected,
        outstandingFees,
        overdueCount,
        pendingComplaints,
        upcomingDeadlines: invoices
          .filter((i) => i.status === 'unpaid' || i.status === 'partial' || i.status === 'overdue')
          .slice(0, 5),
        audits,
        roomTypeBreakdown: Array.from(roomTypeMap.values()),
      };
    },
  });

  if (!hasBackendOrPreview) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">Hostel Dashboard</h1>
        <Alert variant="warning" title="Database not configured">
          Connect Supabase in <code>.env.local</code> to load live hostel metrics.
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Hostel Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Live operational overview for {activeTenant?.name}.
          </p>
        </div>

        <form className="flex flex-wrap items-end gap-3" aria-label="Dashboard date filter">
          <div className="space-y-1">
            <Label htmlFor="dash-start" className="text-xs">
              From
            </Label>
            <Input
              id="dash-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="min-h-9 w-auto text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dash-end" className="text-xs">
              To
            </Label>
            <Input
              id="dash-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="min-h-9 w-auto text-xs"
            />
          </div>
        </form>
      </div>

      {dashboardQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <Skeleton key={idx} className="h-28 w-full" />
          ))}
        </div>
      ) : dashboardQuery.isError ? (
        <Alert variant="destructive" title="Could not load dashboard metrics">
          {dashboardQuery.error instanceof Error ? dashboardQuery.error.message : 'Query error'}
        </Alert>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Total Active Residents</CardDescription>
                <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{dashboardQuery.data!.totalActiveResidents}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Today: {dashboardQuery.data!.todayCheckIns} check-ins · {dashboardQuery.data!.todayCheckOuts} check-outs
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Bed Occupancy</CardDescription>
                <BedDouble className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">
                  {dashboardQuery.data!.occupiedBeds} / {dashboardQuery.data!.occupiedBeds + dashboardQuery.data!.availableBeds}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {dashboardQuery.data!.availableBeds} available across {dashboardQuery.data!.totalRooms} rooms
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Fees Collected (Range)</CardDescription>
                <IndianRupee className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{formatINR(dashboardQuery.data!.feesCollected)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Outstanding: {formatINR(dashboardQuery.data!.outstandingFees)} ({dashboardQuery.data!.overdueCount} overdue)
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Today&apos;s Meal Intentions</CardDescription>
                <Utensils className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <p className="text-lg font-bold">
                  B: {dashboardQuery.data!.breakfastCount} · L: {dashboardQuery.data!.lunchCount} · D: {dashboardQuery.data!.dinnerCount}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  In/Out verified: {dashboardQuery.data!.insideCount} inside · {dashboardQuery.data!.outsideCount} outside
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Pending Complaints</CardDescription>
                <MessageSquareWarning className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">{dashboardQuery.data!.pendingComplaints}</p>
                <p className="text-xs text-muted-foreground">Open, assigned, or in-progress issues</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Upcoming Fee Deadlines</CardDescription>
                <CalendarRange className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                {dashboardQuery.data!.upcomingDeadlines.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No pending fee deadlines.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {dashboardQuery.data!.upcomingDeadlines.map((inv) => (
                      <li key={inv.id} className="flex items-center justify-between">
                        <span>Due {formatDateIN(inv.due_date)}</span>
                        <Badge variant={inv.status === 'overdue' ? 'destructive' : 'warning'}>
                          {formatINR(Number(inv.total_amount) - Number(inv.paid_amount))}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Capacity by Room Type</CardTitle>
                  <CardDescription>Total beds configured per room category</CardDescription>
                </div>
                <Building2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                {dashboardQuery.data!.roomTypeBreakdown.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Add rooms in Rooms &amp; Beds to visualize capacity.</p>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dashboardQuery.data!.roomTypeBreakdown}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="type" tick={{ fontSize: 12 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="capacity" name="Bed Capacity" fill="#0f172a" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Recent Activity</CardTitle>
                  <CardDescription>Latest audited actions in this hostel</CardDescription>
                </div>
                <CheckCircle2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                {dashboardQuery.data!.audits.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No activity logged yet.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {dashboardQuery.data!.audits.map((a) => (
                      <li key={a.id} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium">{a.action}</span>
                          <span className="text-xs text-muted-foreground">{formatDateTimeIN(a.created_at)}</span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {a.entity_type} · {a.actor_role ?? 'system'}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
