import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, IndianRupee, Plus, Receipt, Settings2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { PREVIEW_FEES_DATA } from '@/lib/previewData';
import { computeInvoiceBalance, generateReceiptPdf } from '@/lib/finance';
import { formatDateIN, formatINR } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Alert } from '@/components/ui/alert';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow, TableRegion } from '@/components/ui/table';

interface InvoiceRow {
  id: string;
  invoice_number: string;
  billing_month: string;
  due_date: string;
  total_amount: number;
  paid_amount: number;
  late_fee_inr: number;
  status: 'unpaid' | 'partial' | 'paid' | 'overdue' | 'void';
  resident?: { id: string; full_name: string; resident_code: string; security_deposit_inr: number };
}

interface PaymentRow {
  id: string;
  invoice_id: string | null;
  amount_inr: number;
  payment_method: string;
  status: string;
  receipt_number: string | null;
  reference_note: string;
  paid_at: string | null;
  resident?: { full_name: string; resident_code: string };
  invoice?: { invoice_number: string };
}

export function AdminFeesPage() {
  const { activeTenant, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = React.useState<'all' | 'paid' | 'unpaid' | 'partial' | 'overdue'>('all');
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'destructive'; text: string } | null>(null);

  // Monthly invoice generation dialog
  const [genOpen, setGenOpen] = React.useState(false);
  const [billingMonth, setBillingMonth] = React.useState(() => new Date().toISOString().slice(0, 7));
  const [dueDate, setDueDate] = React.useState(() => {
    const d = new Date();
    d.setDate(5);
    return d.toISOString().slice(0, 10);
  });

  // Fee structure dialog
  const [structOpen, setStructOpen] = React.useState(false);
  const [sName, setSName] = React.useState('Standard Monthly Plan');
  const [sRent, setSRent] = React.useState('7500');
  const [sFood, setSFood] = React.useState('3500');
  const [sElec, setSElec] = React.useState('500');
  const [sLatePerDay, setSLatePerDay] = React.useState('50');
  const [sGraceDays, setSGraceDays] = React.useState('5');

  // Record payment dialog
  const [payInvoice, setPayInvoice] = React.useState<InvoiceRow | null>(null);
  const [payAmount, setPayAmount] = React.useState('');
  const [payMethod, setPayMethod] = React.useState<'cash' | 'upi' | 'bank_transfer' | 'cheque'>('upi');
  const [payRef, setPayRef] = React.useState('');

  // Reminder policy dialog
  const [reminderOpen, setReminderOpen] = React.useState(false);
  const [daysBeforeDue, setDaysBeforeDue] = React.useState('3');
  const [overdueRepeatDays, setOverdueRepeatDays] = React.useState('3');
  const [templateUpcoming, setTemplateUpcoming] = React.useState(
    'Reminder: Your hostel fee of {{amount}} is due on {{due_date}}.',
  );

  const feesQuery = useQuery({
    queryKey: ['admin_fees', activeTenant?.id, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id),
    queryFn: async () => {
      if (isPreviewMode) return PREVIEW_FEES_DATA;
      const tenantId = activeTenant!.id;
      const [invRes, payRes, structRes, policyRes] = await Promise.all([
        supabase
          .from('fee_invoices')
          .select('*, resident:residents(id, full_name, resident_code, security_deposit_inr)')
          .eq('tenant_id', tenantId)
          .order('due_date', { ascending: false }),
        supabase
          .from('payments')
          .select('*, resident:residents(full_name, resident_code), invoice:fee_invoices(invoice_number)')
          .eq('tenant_id', tenantId)
          .order('created_at', { ascending: false })
          .limit(30),
        supabase.from('fee_structures').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false }),
        supabase.from('reminder_policies').select('*').eq('tenant_id', tenantId).maybeSingle(),
      ]);

      if (invRes.error) throw invRes.error;
      if (payRes.error) throw payRes.error;
      if (structRes.error) throw structRes.error;

      return {
        invoices: (invRes.data ?? []) as unknown as InvoiceRow[],
        payments: (payRes.data ?? []) as unknown as PaymentRow[],
        structures: structRes.data ?? [],
        reminderPolicy: policyRes.data,
      };
    },
  });

  React.useEffect(() => {
    const p = feesQuery.data?.reminderPolicy;
    if (p) {
      setDaysBeforeDue(String(p.days_before_due ?? 3));
      setOverdueRepeatDays(String(p.overdue_repeat_days ?? 3));
      if (p.template_upcoming) setTemplateUpcoming(p.template_upcoming);
    }
  }, [feesQuery.data?.reminderPolicy]);

  const generateMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('generate_monthly_invoices', {
        p_tenant_id: activeTenant!.id,
        p_billing_month: `${billingMonth}-01`,
        p_due_date: dueDate,
      });
      if (error) throw error;
      return data as number;
    },
    onSuccess: (count) => {
      setFeedback({ type: 'success', text: `Generated ${count} monthly invoice(s).` });
      setGenOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['admin_fees'] });
      void queryClient.invalidateQueries({ queryKey: ['admin_dashboard'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Generation failed' });
    },
  });

  const lateFeeMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('apply_overdue_late_fees', {
        p_tenant_id: activeTenant!.id,
      });
      if (error) throw error;
      return data as number;
    },
    onSuccess: (count) => {
      setFeedback({ type: 'success', text: `Updated ${count} overdue invoice(s) with late fee policy.` });
      void queryClient.invalidateQueries({ queryKey: ['admin_fees'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Late fee update failed' });
    },
  });

  const saveStructureMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('fee_structures').insert({
        tenant_id: activeTenant!.id,
        name: sName.trim(),
        monthly_rent_inr: Number(sRent),
        food_fee_inr: Number(sFood),
        electricity_fee_inr: Number(sElec),
        late_fee_per_day_inr: Number(sLatePerDay),
        grace_days: Number(sGraceDays),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Default fee structure saved.' });
      setStructOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['admin_fees'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Failed to save fee structure' });
    },
  });

  const recordPayMutation = useMutation({
    mutationFn: async () => {
      if (!payInvoice) return;
      const { error } = await supabase.rpc('record_manual_payment', {
        p_tenant_id: activeTenant!.id,
        p_invoice_id: payInvoice.id,
        p_amount_inr: Number(payAmount),
        p_method: payMethod,
        p_reference_note: payRef.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Payment recorded and receipt issued.' });
      setPayInvoice(null);
      setPayAmount('');
      setPayRef('');
      void queryClient.invalidateQueries({ queryKey: ['admin_fees'] });
      void queryClient.invalidateQueries({ queryKey: ['admin_dashboard'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Payment recording failed' });
    },
  });

  const saveReminderMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('reminder_policies').upsert(
        {
          tenant_id: activeTenant!.id,
          days_before_due: Number(daysBeforeDue),
          overdue_repeat_days: Number(overdueRepeatDays),
          template_upcoming: templateUpcoming.trim(),
        },
        { onConflict: 'tenant_id' },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Automated reminder policy saved.' });
      setReminderOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['admin_fees'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Failed to save policy' });
    },
  });

  const invoices = feesQuery.data?.invoices ?? [];
  const filteredInvoices = invoices.filter((i) => statusFilter === 'all' || i.status === statusFilter);
  const totalCollected = invoices.reduce((sum, i) => sum + Number(i.paid_amount), 0);
  const totalOutstanding = invoices
    .filter((i) => i.status !== 'void')
    .reduce((sum, i) => sum + computeInvoiceBalance(Number(i.total_amount), Number(i.paid_amount)), 0);

  const razorpayConfigured = Boolean(import.meta.env.VITE_RAZORPAY_KEY_ID && !String(import.meta.env.VITE_RAZORPAY_KEY_ID).includes('placeholder'));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Fees &amp; Payments</h1>
          <p className="text-sm text-muted-foreground">
            Fee structures, monthly invoices, verified payments, receipts, and overdue reminders.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setReminderOpen(true)}>
            <Settings2 className="h-4 w-4" aria-hidden="true" />
            Reminder Rules
          </Button>
          <Button variant="outline" onClick={() => setStructOpen(true)}>
            Fee Structure
          </Button>
          <Button variant="outline" disabled={lateFeeMutation.isPending} onClick={() => lateFeeMutation.mutate()}>
            Apply Late Fees
          </Button>
          <Button onClick={() => setGenOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Generate Monthly Bills
          </Button>
        </div>
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      {!razorpayConfigured ? (
        <Alert variant="info" title="Razorpay online checkout awaiting credentials">
          Server-side Razorpay order creation and HMAC-SHA256 webhook verification functions are implemented in <code>supabase/functions/</code>. Configure <code>VITE_RAZORPAY_KEY_ID</code> and the server-side Edge Function payment &amp; webhook secrets (see <code>.env.example</code>) to activate online payments. Manual UPI/cash/bank reconciliation works immediately.
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Collected</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{formatINR(totalCollected)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Outstanding Balance</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{formatINR(totalOutstanding)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Overdue Invoices</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{invoices.filter((i) => i.status === 'overdue').length}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Invoices</CardTitle>
            <CardDescription>Track paid, unpaid, partial, and overdue resident dues.</CardDescription>
          </div>
          <div className="w-full sm:w-48">
            <Label htmlFor="inv-status-filter" className="visually-hidden">
              Filter invoices
            </Label>
            <NativeSelect
              id="inv-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            >
              <option value="all">All invoices</option>
              <option value="unpaid">Unpaid</option>
              <option value="partial">Partially paid</option>
              <option value="overdue">Overdue</option>
              <option value="paid">Paid</option>
            </NativeSelect>
          </div>
        </CardHeader>
        <CardContent>
          {!hasBackendOrPreview ? (
            <Alert variant="warning">Connect Supabase in <code>.env.local</code> to manage invoices.</Alert>
          ) : filteredInvoices.length === 0 ? (
            <EmptyState
              icon={IndianRupee}
              title="No invoices found"
              description="Configure a fee structure and click Generate Monthly Bills to bill active residents."
            />
          ) : (
            <TableRegion label="Hostel fee invoices">
              <Table>
                <TableCaption>Monthly fee invoices and payment balances</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Resident</TableHead>
                    <TableHead>Due Date</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Paid</TableHead>
                    <TableHead>Balance</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredInvoices.map((inv) => {
                    const balance = computeInvoiceBalance(Number(inv.total_amount), Number(inv.paid_amount));
                    return (
                      <TableRow key={inv.id}>
                        <TableCell>
                          <p className="font-semibold">{inv.invoice_number}</p>
                          <p className="text-xs text-muted-foreground">{inv.billing_month.slice(0, 7)}</p>
                        </TableCell>
                        <TableCell>
                          <p>{inv.resident?.full_name ?? '—'}</p>
                          <p className="text-xs text-muted-foreground">{inv.resident?.resident_code}</p>
                        </TableCell>
                        <TableCell>{formatDateIN(inv.due_date)}</TableCell>
                        <TableCell>{formatINR(Number(inv.total_amount))}</TableCell>
                        <TableCell>{formatINR(Number(inv.paid_amount))}</TableCell>
                        <TableCell className="font-semibold">{formatINR(balance)}</TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              inv.status === 'paid'
                                ? 'success'
                                : inv.status === 'overdue'
                                  ? 'destructive'
                                  : 'warning'
                            }
                          >
                            {inv.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {balance > 0 ? (
                            <Button
                              size="sm"
                              onClick={() => {
                                setPayInvoice(inv);
                                setPayAmount(String(balance));
                              }}
                            >
                              Record Payment
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">Settled</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableRegion>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent Payment Receipts</CardTitle>
          <CardDescription>Verified payments with downloadable PDF receipts</CardDescription>
        </CardHeader>
        <CardContent>
          {(feesQuery.data?.payments ?? []).length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No payments recorded yet"
              description="Recorded cash, UPI, bank, and Razorpay webhook payments appear here."
            />
          ) : (
            <TableRegion label="Recent payments">
              <Table>
                <TableCaption>Verified payment ledger</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Receipt #</TableHead>
                    <TableHead>Resident</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">PDF</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(feesQuery.data?.payments ?? []).map((pay) => (
                    <TableRow key={pay.id}>
                      <TableCell className="font-medium">{pay.receipt_number || 'Pending'}</TableCell>
                      <TableCell>{pay.resident?.full_name ?? '—'}</TableCell>
                      <TableCell className="uppercase text-xs">{pay.payment_method}</TableCell>
                      <TableCell>{formatINR(Number(pay.amount_inr))}</TableCell>
                      <TableCell>
                        <Badge variant={pay.status === 'verified' ? 'success' : 'warning'}>{pay.status}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {pay.status === 'verified' && pay.receipt_number ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              generateReceiptPdf({
                                hostelName: activeTenant?.name || 'Hostel OS',
                                receiptNumber: pay.receipt_number!,
                                invoiceNumber: pay.invoice?.invoice_number || 'Advance',
                                residentName: pay.resident?.full_name || 'Resident',
                                residentCode: pay.resident?.resident_code || '',
                                amountInr: Number(pay.amount_inr),
                                paymentMethod: pay.payment_method,
                                paidAt: pay.paid_at || new Date().toISOString(),
                                referenceNote: pay.reference_note,
                              })
                            }
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            Receipt
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableRegion>
          )}
        </CardContent>
      </Card>

      {/* Generate Monthly Invoices Dialog */}
      <Dialog open={genOpen} onOpenChange={setGenOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Generate Monthly Invoices</DialogTitle>
            <DialogDescription>
              Creates idempotent monthly bills for active residents not yet invoiced for the selected month.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="gen-month">Billing Month</Label>
              <Input id="gen-month" type="month" value={billingMonth} onChange={(e) => setBillingMonth(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gen-due">Due Date</Label>
              <Input id="gen-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGenOpen(false)}>
              Cancel
            </Button>
            <Button disabled={generateMutation.isPending} onClick={() => generateMutation.mutate()}>
              {generateMutation.isPending ? 'Generating...' : 'Generate Invoices'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Fee Structure Dialog */}
      <Dialog open={structOpen} onOpenChange={setStructOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Configure Default Fee Structure</DialogTitle>
            <DialogDescription>Applied to monthly invoice generation alongside resident rent.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="fs-name">Plan Name</Label>
              <Input id="fs-name" value={sName} onChange={(e) => setSName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fs-rent">Fallback Monthly Rent (INR)</Label>
              <Input id="fs-rent" inputMode="decimal" value={sRent} onChange={(e) => setSRent(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fs-food">Monthly Food Fee (INR)</Label>
              <Input id="fs-food" inputMode="decimal" value={sFood} onChange={(e) => setSFood(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fs-elec">Electricity / Utilities (INR)</Label>
              <Input id="fs-elec" inputMode="decimal" value={sElec} onChange={(e) => setSElec(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fs-late">Late Fee / Day (INR)</Label>
              <Input id="fs-late" inputMode="decimal" value={sLatePerDay} onChange={(e) => setSLatePerDay(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fs-grace">Grace Days</Label>
              <Input id="fs-grace" inputMode="numeric" value={sGraceDays} onChange={(e) => setSGraceDays(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStructOpen(false)}>
              Cancel
            </Button>
            <Button disabled={saveStructureMutation.isPending} onClick={() => saveStructureMutation.mutate()}>
              {saveStructureMutation.isPending ? 'Saving...' : 'Save Fee Structure'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Record Payment Dialog */}
      <Dialog open={Boolean(payInvoice)} onOpenChange={(open) => !open && setPayInvoice(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Payment — {payInvoice?.invoice_number}</DialogTitle>
            <DialogDescription>Supports full and partial payments with immutable receipt generation.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="pay-amt">Amount Received (INR)</Label>
              <Input id="pay-amt" inputMode="decimal" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-method">Method</Label>
              <NativeSelect
                id="pay-method"
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
              >
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer / NEFT / IMPS</option>
                <option value="cheque">Cheque</option>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-ref">Transaction / UTR / Reference Note</Label>
              <Input id="pay-ref" value={payRef} onChange={(e) => setPayRef(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayInvoice(null)}>
              Cancel
            </Button>
            <Button
              disabled={!payAmount || Number(payAmount) <= 0 || recordPayMutation.isPending}
              onClick={() => recordPayMutation.mutate()}
            >
              {recordPayMutation.isPending ? 'Recording...' : 'Confirm & Issue Receipt'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reminder Policy Dialog */}
      <Dialog open={reminderOpen} onOpenChange={setReminderOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Automated Payment Reminder Rules</DialogTitle>
            <DialogDescription>Configure reminder timing and message templates.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rem-before">Days Before Due Date</Label>
                <Input
                  id="rem-before"
                  inputMode="numeric"
                  value={daysBeforeDue}
                  onChange={(e) => setDaysBeforeDue(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rem-repeat">Overdue Repeat (Days)</Label>
                <Input
                  id="rem-repeat"
                  inputMode="numeric"
                  value={overdueRepeatDays}
                  onChange={(e) => setOverdueRepeatDays(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rem-tpl">Upcoming Due Template</Label>
              <Input id="rem-tpl" value={templateUpcoming} onChange={(e) => setTemplateUpcoming(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReminderOpen(false)}>
              Cancel
            </Button>
            <Button disabled={saveReminderMutation.isPending} onClick={() => saveReminderMutation.mutate()}>
              Save Rules
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
