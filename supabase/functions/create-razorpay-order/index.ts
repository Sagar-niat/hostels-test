// Supabase Edge Function: create-razorpay-order
// Creates a verified Razorpay order server-side from database balance.
// Requires: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID');
    const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!razorpayKeyId || !razorpayKeySecret) {
      return new Response(
        JSON.stringify({
          error: 'Razorpay credentials are not configured on the server (awaiting RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET).',
          status: 'awaiting_credentials',
        }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUser = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const { data: userData, error: userErr } = await supabaseUser.auth.getUser();
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: 'Invalid session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { invoice_id } = (await req.json()) as { invoice_id?: string };
    if (!invoice_id) {
      return new Response(JSON.stringify({ error: 'invoice_id is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Fetch invoice with RLS enforcing caller authorization
    const { data: invoice, error: invErr } = await supabaseUser
      .from('fee_invoices')
      .select('id, tenant_id, resident_id, invoice_number, total_amount, paid_amount, status')
      .eq('id', invoice_id)
      .single();

    if (invErr || !invoice) {
      return new Response(JSON.stringify({ error: 'Invoice not found or access denied' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const balanceInr = Number(invoice.total_amount) - Number(invoice.paid_amount);
    if (balanceInr <= 0 || invoice.status === 'paid' || invoice.status === 'void') {
      return new Response(JSON.stringify({ error: 'Invoice has no payable balance' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const amountPaise = Math.round(balanceInr * 100);
    const basicAuth = btoa(`${razorpayKeyId}:${razorpayKeySecret}`);
    const rpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: invoice.invoice_number,
        notes: {
          tenant_id: invoice.tenant_id,
          invoice_id: invoice.id,
          resident_id: invoice.resident_id,
        },
      }),
    });

    if (!rpRes.ok) {
      const rpErrText = await rpRes.text();
      return new Response(JSON.stringify({ error: `Razorpay order creation failed: ${rpErrText}` }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const rpOrder = await rpRes.json();

    // Persist pending payment via service role
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    await supabaseAdmin.from('payments').insert({
      tenant_id: invoice.tenant_id,
      resident_id: invoice.resident_id,
      invoice_id: invoice.id,
      amount_inr: balanceInr,
      payment_method: 'razorpay',
      status: 'pending',
      provider_order_id: rpOrder.id,
      recorded_by: userData.user.id,
    });

    return new Response(
      JSON.stringify({
        order_id: rpOrder.id,
        amount_paise: amountPaise,
        currency: 'INR',
        key_id: razorpayKeyId,
        invoice_number: invoice.invoice_number,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Internal error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
