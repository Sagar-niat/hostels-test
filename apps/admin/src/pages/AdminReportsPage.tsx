import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { useAuth } from '@shared/contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '@shared/lib/supabase';
import { getPreviewReport } from '@shared/lib/previewData';
import {
  exportReportToExcel,
  exportReportToPdf,
  REPORT_CATALOG,
  type ReportKind,
  type TabularReport,
} from '@shared/lib/reports';
import { computeInvoiceBalance } from '@shared/lib/finance';
import { formatDateIN, formatDateTimeIN, formatINR } from '@shared/lib/utils';
import { Button } from '@shared/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@shared/ui/card';
import { Input } from '@shared/ui/input';
import { Label } from '@shared/ui/label';
import { NativeSelect } from '@shared/ui/select';
import { Alert } from '@shared/ui/alert';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow, TableRegion } from '@shared/ui/table';

export function AdminReportsPage() {
  const { activeTenant, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const [selectedKind, setSelectedKind] = React.useState<ReportKind>('fee_collection');
  const [startDate, setStartDate] = React.useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = React.useState(() => new Date().toISOString().slice(0, 10));

  const reportQuery = useQuery<TabularReport>({
    queryKey: ['admin_report', activeTenant?.id, selectedKind, startDate, endDate, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id),
    queryFn: async () => {
      if (isPreviewMode) return getPreviewReport(selectedKind);
      const tenantId = activeTenant!.id;
      const meta = REPORT_CATALOG.find((r) => r.id === selectedKind)!;

      switch (selectedKind) {
        case 'residents': {
          const { data, error } = await supabase
            .from('residents')
            .select('resident_code, full_name, phone, status, joining_date, monthly_rent_inr')
            .eq('tenant_id', tenantId)
            .order('full_name');
          if (error) throw error;
          return {
            title: meta.title,
            columns: ['Code', 'Name', 'Phone', 'Status', 'Joined', 'Monthly Rent'],
            rows: (data ?? []).map((r) => [
              r.resident_code,
              r.full_name,
              r.phone,
              r.status,
              formatDateIN(r.joining_date),
              formatINR(Number(r.monthly_rent_inr)),
            ]),
          };
        }
        case 'occupancy': {
          const { data, error } = await supabase
            .from('rooms')
            .select('room_number, room_type, capacity, monthly_rent_inr, beds(status)')
            .eq('tenant_id', tenantId)
            .order('room_number');
          if (error) throw error;
          return {
            title: meta.title,
            columns: ['Room', 'Type', 'Capacity', 'Occupied', 'Available', 'Monthly Rent'],
            rows: (data ?? []).map((rm) => {
              const beds = (rm.beds ?? []) as { status: string }[];
              const occ = beds.filter((b) => b.status === 'occupied').length;
              const avail = beds.filter((b) => b.status === 'available').length;
              return [rm.room_number, rm.room_type, rm.capacity, occ, avail, formatINR(Number(rm.monthly_rent_inr))];
            }),
          };
        }
        case 'fee_collection': {
          const { data, error } = await supabase
            .from('payments')
            .select('receipt_number, amount_inr, payment_method, paid_at, resident:residents(full_name, resident_code)')
            .eq('tenant_id', tenantId)
            .eq('status', 'verified')
            .gte('created_at', `${startDate}T00:00:00Z`)
            .lte('created_at', `${endDate}T23:59:59Z`)
            .order('created_at', { ascending: false });
          if (error) throw error;
          return {
            title: meta.title,
            columns: ['Receipt', 'Resident', 'Method', 'Amount (INR)', 'Date'],
            rows: (data ?? []).map((p) => {
              const res = p.resident as unknown as { full_name?: string; resident_code?: string } | null;
              return [
                p.receipt_number || '—',
                `${res?.full_name ?? '—'} (${res?.resident_code ?? ''})`,
                p.payment_method,
                Number(p.amount_inr),
                formatDateIN(p.paid_at),
              ];
            }),
          };
        }
        case 'outstanding': {
          const { data, error } = await supabase
            .from('fee_invoices')
            .select('invoice_number, due_date, total_amount, paid_amount, status, resident:residents(full_name, phone)')
            .eq('tenant_id', tenantId)
            .in('status', ['unpaid', 'partial', 'overdue'])
            .order('due_date');
          if (error) throw error;
          return {
            title: meta.title,
            columns: ['Invoice', 'Resident', 'Phone', 'Due Date', 'Balance (INR)', 'Status'],
            rows: (data ?? []).map((inv) => {
              const res = inv.resident as unknown as { full_name?: string; phone?: string } | null;
              return [
                inv.invoice_number,
                res?.full_name ?? '—',
                res?.phone ?? '—',
                formatDateIN(inv.due_date),
                computeInvoiceBalance(Number(inv.total_amount), Number(inv.paid_amount)),
                inv.status,
              ];
            }),
          };
        }
        case 'attendance': {
          const { data, error } = await supabase
            .from('attendance_events')
            .select('event_type, effective_presence, verification_method, recorded_at, resident:residents(full_name)')
            .eq('tenant_id', tenantId)
            .gte('recorded_at', `${startDate}T00:00:00Z`)
            .lte('recorded_at', `${endDate}T23:59:59Z`)
            .order('recorded_at', { ascending: false });
          if (error) throw error;
          return {
            title: meta.title,
            columns: ['Resident', 'Event', 'Presence', 'Method', 'Timestamp'],
            rows: (data ?? []).map((ev) => {
              const res = ev.resident as unknown as { full_name?: string } | null;
              return [
                res?.full_name ?? '—',
                ev.event_type,
                ev.effective_presence,
                ev.verification_method,
                formatDateTimeIN(ev.recorded_at),
              ];
            }),
          };
        }
        case 'leaves': {
          const { data, error } = await supabase
            .from('leave_requests')
            .select('request_type, departure_at, expected_return_at, destination, status, resident:residents(full_name)')
            .eq('tenant_id', tenantId)
            .gte('created_at', `${startDate}T00:00:00Z`)
            .lte('created_at', `${endDate}T23:59:59Z`)
            .order('created_at', { ascending: false });
          if (error) throw error;
          return {
            title: meta.title,
            columns: ['Resident', 'Type', 'Destination', 'Expected Return', 'Status'],
            rows: (data ?? []).map((l) => {
              const res = l.resident as unknown as { full_name?: string } | null;
              return [
                res?.full_name ?? '—',
                l.request_type,
                l.destination || '—',
                formatDateTimeIN(l.expected_return_at),
                l.status,
              ];
            }),
          };
        }
        case 'food_requirements': {
          const [availRes, consRes] = await Promise.all([
            supabase
              .from('meal_availability')
              .select('meal_date, meal_type, will_attend')
              .eq('tenant_id', tenantId)
              .gte('meal_date', startDate)
              .lte('meal_date', endDate)
              .eq('will_attend', true),
            supabase
              .from('meal_consumption')
              .select('meal_date, meal_type, plates_consumed')
              .eq('tenant_id', tenantId)
              .gte('meal_date', startDate)
              .lte('meal_date', endDate),
          ]);
          if (availRes.error) throw availRes.error;
          if (consRes.error) throw consRes.error;
          const map = new Map<string, { date: string; meal: string; expected: number; actual: number }>();
          for (const a of availRes.data ?? []) {
            const k = `${a.meal_date}:${a.meal_type}`;
            const cur = map.get(k) ?? { date: a.meal_date, meal: a.meal_type, expected: 0, actual: 0 };
            cur.expected += 1;
            map.set(k, cur);
          }
          for (const c of consRes.data ?? []) {
            const k = `${c.meal_date}:${c.meal_type}`;
            const cur = map.get(k) ?? { date: c.meal_date, meal: c.meal_type, expected: 0, actual: 0 };
            cur.actual += c.plates_consumed;
            map.set(k, cur);
          }
          return {
            title: meta.title,
            columns: ['Date', 'Meal', 'Expected (Confirmed)', 'Actual Served', 'Difference'],
            rows: Array.from(map.values()).map((r) => [r.date, r.meal, r.expected, r.actual, r.expected - r.actual]),
          };
        }
        case 'complaints': {
          const { data, error } = await supabase
            .from('complaints')
            .select('title, category, priority, status, created_at, resident:residents(full_name)')
            .eq('tenant_id', tenantId)
            .gte('created_at', `${startDate}T00:00:00Z`)
            .lte('created_at', `${endDate}T23:59:59Z`)
            .order('created_at', { ascending: false });
          if (error) throw error;
          return {
            title: meta.title,
            columns: ['Title', 'Category', 'Priority', 'Status', 'Resident', 'Created'],
            rows: (data ?? []).map((c) => {
              const res = c.resident as unknown as { full_name?: string } | null;
              return [c.title, c.category, c.priority, c.status, res?.full_name ?? '—', formatDateIN(c.created_at)];
            }),
          };
        }
        case 'staff_activity': {
          const { data, error } = await supabase
            .from('audit_logs')
            .select('action, actor_role, entity_type, created_at')
            .eq('tenant_id', tenantId)
            .gte('created_at', `${startDate}T00:00:00Z`)
            .lte('created_at', `${endDate}T23:59:59Z`)
            .order('created_at', { ascending: false })
            .limit(100);
          if (error) throw error;
          return {
            title: meta.title,
            columns: ['Timestamp', 'Action', 'Role', 'Entity'],
            rows: (data ?? []).map((a) => [
              formatDateTimeIN(a.created_at),
              a.action,
              a.actor_role ?? 'system',
              a.entity_type,
            ]),
          };
        }
        case 'inventory': {
          const { data, error } = await supabase
            .from('inventory_items')
            .select('name, category, unit, current_stock, low_stock_threshold, unit_cost_inr')
            .eq('tenant_id', tenantId)
            .order('name');
          if (error) throw error;
          return {
            title: meta.title,
            columns: ['Item', 'Category', 'Current Stock', 'Unit', 'Min Threshold', 'Unit Cost (INR)'],
            rows: (data ?? []).map((i) => [
              i.name,
              i.category,
              Number(i.current_stock),
              i.unit,
              Number(i.low_stock_threshold),
              Number(i.unit_cost_inr),
            ]),
          };
        }
        case 'income_expense': {
          const [payRes, expRes] = await Promise.all([
            supabase
              .from('payments')
              .select('amount_inr')
              .eq('tenant_id', tenantId)
              .eq('status', 'verified')
              .gte('created_at', `${startDate}T00:00:00Z`)
              .lte('created_at', `${endDate}T23:59:59Z`),
            supabase
              .from('expenses')
              .select('category, description, amount_inr, expense_date')
              .eq('tenant_id', tenantId)
              .gte('expense_date', startDate)
              .lte('expense_date', endDate),
          ]);
          if (payRes.error) throw payRes.error;
          if (expRes.error) throw expRes.error;
          const totalIncome = (payRes.data ?? []).reduce((s, p) => s + Number(p.amount_inr), 0);
          const totalExpense = (expRes.data ?? []).reduce((s, e) => s + Number(e.amount_inr), 0);
          return {
            title: meta.title,
            columns: ['Type', 'Category / Description', 'Date', 'Amount (INR)'],
            rows: [
              ['INCOME', 'Verified Fee Collections', `${startDate} to ${endDate}`, totalIncome],
              ...(expRes.data ?? []).map((e) => [
                'EXPENSE',
                `${e.category}: ${e.description}`,
                formatDateIN(e.expense_date),
                Number(e.amount_inr),
              ]),
              ['NET', 'Net Surplus / Deficit', `${startDate} to ${endDate}`, totalIncome - totalExpense],
            ],
          };
        }
      }
    },
  });

  const report = reportQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports &amp; Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Live database reports with PDF and Excel (<code>.xlsx</code>) exports.
          </p>
        </div>
        {report ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() =>
                exportReportToPdf(report, activeTenant?.name || 'Hostel OS', `${startDate} to ${endDate}`)
              }
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              Export PDF
            </Button>
            <Button variant="outline" onClick={() => exportReportToExcel(report)}>
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              Export Excel
            </Button>
          </div>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Report Builder</CardTitle>
          <CardDescription>Select a report type and date range.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="rep-kind">Report Type</Label>
              <NativeSelect
                id="rep-kind"
                value={selectedKind}
                onChange={(e) => setSelectedKind(e.target.value as ReportKind)}
              >
                {REPORT_CATALOG.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-start">From Date</Label>
              <Input id="rep-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-end">To Date</Label>
              <Input id="rep-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>

          {!hasBackendOrPreview ? (
            <Alert variant="warning">Connect Supabase in <code>.env.local</code> to generate live reports.</Alert>
          ) : reportQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">Running database report query...</p>
          ) : reportQuery.isError ? (
            <Alert variant="destructive">
              {reportQuery.error instanceof Error ? reportQuery.error.message : 'Report query failed'}
            </Alert>
          ) : report && report.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No records matched for the selected date range.</p>
          ) : report ? (
            <TableRegion label={report.title}>
              <Table>
                <TableCaption>{report.title}</TableCaption>
                <TableHeader>
                  <TableRow>
                    {report.columns.map((col) => (
                      <TableHead key={col}>{col}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.rows.map((row, idx) => (
                    <TableRow key={idx}>
                      {row.map((cell, cIdx) => (
                        <TableCell key={cIdx}>{cell}</TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableRegion>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
