import * as React from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CreditCard, Download } from 'lucide-react';
import { useAuth } from '@shared/contexts/AuthContext';
import { useResidentContext } from '@/hooks/useResidentContext';
import { isSupabaseConfigured, supabase } from '@shared/lib/supabase';
import { PREVIEW_FEES_DATA, PREVIEW_RESIDENT_ID } from '@shared/lib/previewData';
import { computeInvoiceBalance, generateReceiptPdf } from '@shared/lib/finance';
import { formatDateIN, formatINR } from '@shared/lib/utils';
import { Button } from '@shared/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@shared/ui/card';
import { Badge } from '@shared/ui/badge';
import { Alert } from '@shared/ui/alert';

export function ResidentFeesPage() {
  const { activeTenant, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const residentQuery = useResidentContext();
  const resident = residentQuery.data;
  const [feedback, setFeedback] = React.useState<{ type: 'info' | 'destructive'; text: string } | null>(null);

  const feesQuery = useQuery({
    queryKey: ['resident_fees_self', activeTenant?.id, resident?.id, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id && resident?.id),
    queryFn: async () => {
      if (isPreviewMode) {
        return {
          invoices: PREVIEW_FEES_DATA.invoices
            .filter((i) => i.resident.id === PREVIEW_RESIDENT_ID)
            .map((i) => ({
              ...i,
              items: [
                { id: 'ii-1', description: 'Monthly Hostel Rent', amount_inr: 9500 },
                { id: 'ii-2', description: 'Monthly Mess / Food Charges', amount_inr: 3500 },
              ],
            })),
          payments: PREVIEW_FEES_DATA.payments
            .filter((p) => p.resident.resident_code === 'RES-2026-0001')
            .map((p) => ({ ...p, created_at: p.paid_at })),
        };
      }
      const [invRes, payRes] = await Promise.all([
        supabase
          .from('fee_invoices')
          .select('*, items:invoice_items(*)')
          .eq('tenant_id', activeTenant!.id)
          .eq('resident_id', resident!.id)
          .neq('status', 'void')
          .order('due_date', { ascending: false }),
        supabase
          .from('payments')
          .select('*, invoice:fee_invoices(invoice_number)')
          .eq('tenant_id', activeTenant!.id)
          .eq('resident_id', resident!.id)
          .order('created_at', { ascending: false }),
      ]);
      if (invRes.error) throw invRes.error;
      if (payRes.error) throw payRes.error;
      return { invoices: invRes.data ?? [], payments: payRes.data ?? [] };
    },
  });

  const payOnlineMutation = useMutation({
    mutationFn: async (invoiceId: string) => {
      const { data, error } = await supabase.functions.invoke('create-razorpay-order', {
        body: { invoice_id: invoiceId },
      });
      if (error) throw error;
      return data as { order_id: string; amount_paise: number; key_id: string; invoice_number: string };
    },
    onSuccess: (order) => {
      setFeedback({
        type: 'info',
        text: `Razorpay order ${order.order_id} created. Payment is marked paid only after server-side Razorpay webhook verification.`,
      });
    },
    onError: (err) => {
      setFeedback({
        type: 'destructive',
        text: err instanceof Error ? err.message : 'Online payment gateway is awaiting Razorpay credentials.',
      });
    },
  });

  if (!resident) {
    return <Alert variant="info">Resident profile is required to view fees.</Alert>;
  }

  const invoices = feesQuery.data?.invoices ?? [];
  const totalBalance = invoices.reduce(
    (sum, inv) => sum + computeInvoiceBalance(Number(inv.total_amount), Number(inv.paid_amount)),
    0,
  );
  const totalPaid = invoices.reduce((sum, inv) => sum + Number(inv.paid_amount), 0);
  const onlineEnabled = Boolean(activeTenant?.settings?.online_payments_enabled);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Fees &amp; Receipts</h1>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      <div className="grid grid-cols-2 gap-3">
        <Card>
          <CardHeader className="p-4 pb-1">
            <CardDescription className="text-xs">Outstanding Due</CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="text-xl font-bold text-rose-700">{formatINR(totalBalance)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="p-4 pb-1">
            <CardDescription className="text-xs">Total Paid</CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="text-xl font-bold text-emerald-700">{formatINR(totalPaid)}</p>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-3">
        {invoices.length === 0 ? (
          <Card>
            <CardContent className="p-4 text-sm text-muted-foreground">No fee invoices generated yet.</CardContent>
          </Card>
        ) : (
          invoices.map((inv) => {
            const balance = computeInvoiceBalance(Number(inv.total_amount), Number(inv.paid_amount));
            return (
              <Card key={inv.id}>
                <CardHeader className="p-4 pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{inv.invoice_number}</CardTitle>
                      <CardDescription className="text-xs">Due {formatDateIN(inv.due_date)}</CardDescription>
                    </div>
                    <Badge
                      variant={
                        inv.status === 'paid' ? 'success' : inv.status === 'overdue' ? 'destructive' : 'warning'
                      }
                    >
                      {inv.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 p-4 pt-0">
                  <ul className="space-y-1 text-xs text-muted-foreground">
                    {(inv.items ?? []).map((item: { id: string; description: string; amount_inr: number }) => (
                      <li key={item.id} className="flex justify-between">
                        <span>{item.description}</span>
                        <span>{formatINR(Number(item.amount_inr))}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex items-center justify-between border-t border-border pt-2 text-sm font-semibold">
                    <span>Balance Remaining</span>
                    <span>{formatINR(balance)}</span>
                  </div>
                  {balance > 0 && onlineEnabled ? (
                    <Button
                      size="lg"
                      className="w-full"
                      disabled={payOnlineMutation.isPending}
                      onClick={() => payOnlineMutation.mutate(inv.id)}
                    >
                      <CreditCard className="h-4 w-4" aria-hidden="true" />
                      Pay {formatINR(balance)} Online
                    </Button>
                  ) : null}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-base">Payment History &amp; Receipts</CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-0">
          {(feesQuery.data?.payments ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {(feesQuery.data?.payments ?? []).map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                  <div>
                    <p className="font-semibold">{formatINR(Number(p.amount_inr))}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.receipt_number || p.status} · {p.payment_method.toUpperCase()}
                    </p>
                  </div>
                  {p.status === 'verified' && p.receipt_number ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        generateReceiptPdf({
                          hostelName: activeTenant?.name || 'Hostel OS',
                          receiptNumber: p.receipt_number!,
                          invoiceNumber: p.invoice?.invoice_number || 'Advance',
                          residentName: resident.full_name,
                          residentCode: resident.resident_code,
                          amountInr: Number(p.amount_inr),
                          paymentMethod: p.payment_method,
                          paidAt: p.paid_at || p.created_at,
                          referenceNote: p.reference_note,
                        })
                      }
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      PDF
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
