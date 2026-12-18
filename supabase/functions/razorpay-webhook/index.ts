// Supabase Edge Function: razorpay-webhook
// Verifies x-razorpay-signature via HMAC-SHA256 before reconciling any payment.
// Never trusts frontend success redirects.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

async function verifyHmacSha256(secret: string, body: string, signatureHex: string): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  const computedHex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  if (computedHex.length !== signatureHex.length) return false;
  let diff = 0;
  for (let i = 0; i < computedHex.length; i++) {
    diff |= computedHex.charCodeAt(i) ^ signatureHex.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
  if (!webhookSecret) {
    return new Response(
      JSON.stringify({ error: 'RAZORPAY_WEBHOOK_SECRET not configured', status: 'awaiting_credentials' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } },
    );
  }

  const rawBody = await req.text();
  const signature = req.headers.get('x-razorpay-signature') ?? '';
  const eventId = req.headers.get('x-razorpay-event-id') ?? '';

  const isValid = await verifyHmacSha256(webhookSecret, rawBody, signature);
  if (!isValid) {
    return new Response(JSON.stringify({ error: 'Invalid webhook signature' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const payload = JSON.parse(rawBody);
  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const dedupeKey = eventId || `${payload.event}:${payload?.payload?.payment?.entity?.id ?? Date.now()}`;

  // Idempotency check
  const { data: existingEvent } = await supabaseAdmin
    .from('payment_webhook_events')
    .select('id')
    .eq('provider_event_id', dedupeKey)
    .maybeSingle();

  if (existingEvent) {
    return new Response(JSON.stringify({ status: 'already_processed' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (payload.event === 'payment.captured') {
    const paymentEntity = payload?.payload?.payment?.entity;
    const orderId = paymentEntity?.order_id as string | undefined;
    const paymentId = paymentEntity?.id as string | undefined;
    const amountInr = Number(paymentEntity?.amount ?? 0) / 100;

    if (orderId && paymentId && amountInr > 0) {
      const { data: pendingPayment } = await supabaseAdmin
        .from('payments')
        .select('id, tenant_id, invoice_id, resident_id')
        .eq('provider_order_id', orderId)
        .eq('status', 'pending')
        .maybeSingle();

      if (pendingPayment) {
        const { data: receiptNumber } = await supabaseAdmin.rpc('next_doc_number', {
          p_tenant_id: pendingPayment.tenant_id,
          p_kind: 'receipt',
        });

        await supabaseAdmin
          .from('payments')
          .update({
            status: 'verified',
            provider_payment_id: paymentId,
            receipt_number: receiptNumber,
            paid_at: new Date().toISOString(),
          })
          .eq('id', pendingPayment.id);

        if (pendingPayment.invoice_id) {
          const { data: inv } = await supabaseAdmin
            .from('fee_invoices')
            .select('id, total_amount, paid_amount')
            .eq('id', pendingPayment.invoice_id)
            .single();

          if (inv) {
            const nextPaid = Number(inv.paid_amount) + amountInr;
            const nextStatus = nextPaid >= Number(inv.total_amount) ? 'paid' : 'partial';
            await supabaseAdmin
              .from('fee_invoices')
              .update({ paid_amount: nextPaid, status: nextStatus })
              .eq('id', inv.id);
          }
        }
      }
    }
  }

  await supabaseAdmin.from('payment_webhook_events').insert({
    provider: 'razorpay',
    provider_event_id: dedupeKey,
    event_type: payload.event ?? 'unknown',
    payload,
    status: 'processed',
  });

  return new Response(JSON.stringify({ status: 'ok' }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
