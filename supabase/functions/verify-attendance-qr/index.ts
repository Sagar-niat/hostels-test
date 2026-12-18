// Supabase Edge Function: verify-attendance-qr
// Validates single-use, expiring QR tokens and prevents duplicate consecutive check-ins.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function sha256Hex(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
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

    const { data: userData } = await supabaseUser.auth.getUser();
    if (!userData.user) {
      return new Response(JSON.stringify({ error: 'Invalid session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { token, tenant_id } = (await req.json()) as { token?: string; tenant_id?: string };
    if (!token || !tenant_id) {
      return new Response(JSON.stringify({ error: 'token and tenant_id are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Check caller has attendance.manage permission for tenant_id
    const { data: allowed } = await supabaseUser.rpc('app_has_permission', {
      p_tenant_id: tenant_id,
      p_permission: 'attendance.manage',
    });

    if (!allowed) {
      return new Response(JSON.stringify({ error: 'Forbidden: attendance.manage required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const tokenHash = await sha256Hex(token);
    const { data: qrRow } = await supabaseAdmin
      .from('qr_attendance_tokens')
      .select('*')
      .eq('token_hash', tokenHash)
      .eq('tenant_id', tenant_id)
      .maybeSingle();

    if (!qrRow) {
      return new Response(JSON.stringify({ error: 'Invalid QR token' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (qrRow.used_at) {
      return new Response(JSON.stringify({ error: 'QR token has already been used' }), {
        status: 409,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (new Date(qrRow.expires_at).getTime() < Date.now()) {
      return new Response(JSON.stringify({ error: 'QR token has expired' }), {
        status: 410,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const expectedPresence = qrRow.direction === 'check_in' ? 'inside' : 'outside';

    const { data: latestEvent } = await supabaseAdmin
      .from('attendance_events')
      .select('effective_presence')
      .eq('tenant_id', tenant_id)
      .eq('resident_id', qrRow.resident_id)
      .order('recorded_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestEvent?.effective_presence === expectedPresence) {
      return new Response(
        JSON.stringify({ error: `Duplicate scan rejected: resident is already ${expectedPresence}` }),
        { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    await supabaseAdmin
      .from('qr_attendance_tokens')
      .update({ used_at: new Date().toISOString() })
      .eq('id', qrRow.id);

    const { data: inserted } = await supabaseAdmin
      .from('attendance_events')
      .insert({
        tenant_id,
        resident_id: qrRow.resident_id,
        event_type: qrRow.direction,
        effective_presence: expectedPresence,
        verification_method: 'qr_scan',
        recorded_by: userData.user.id,
        remarks: 'Verified via expiring QR token',
      })
      .select()
      .single();

    return new Response(JSON.stringify({ event: inserted }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Internal error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
