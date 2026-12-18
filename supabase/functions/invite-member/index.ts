// Supabase Edge Function: invite-member
// Allows Hostel Owner/Manager to invite staff or residents into Supabase Auth and link tenant roles.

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

    const { tenant_id, branch_id, email, full_name, phone, role, resident_id } = (await req.json()) as {
      tenant_id: string;
      branch_id?: string | null;
      email: string;
      full_name: string;
      phone?: string;
      role: 'hostel_manager' | 'accountant' | 'warden' | 'kitchen_staff' | 'maintenance_staff' | 'resident';
      resident_id?: string;
    };

    const requiredPerm = role === 'resident' ? 'residents.manage' : 'staff.manage';
    const { data: allowed } = await supabaseUser.rpc('app_has_permission', {
      p_tenant_id: tenant_id,
      p_permission: requiredPerm,
    });

    if (!allowed) {
      return new Response(JSON.stringify({ error: `Forbidden: ${requiredPerm} required` }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const { data: inviteData, error: inviteErr } = await supabaseAdmin.auth.admin.inviteUserByEmail(
      email.trim().toLowerCase(),
      { data: { full_name: full_name.trim(), phone: phone ?? '' } },
    );

    if (inviteErr || !inviteData.user) {
      return new Response(
        JSON.stringify({ error: inviteErr?.message || 'Unable to send user invitation' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    await supabaseAdmin.from('user_roles').upsert(
      {
        user_id: inviteData.user.id,
        tenant_id,
        branch_id: branch_id ?? null,
        role,
        is_active: true,
      },
      { onConflict: 'user_id,tenant_id,role' },
    );

    if (role === 'resident' && resident_id) {
      await supabaseAdmin
        .from('residents')
        .update({ user_id: inviteData.user.id })
        .eq('id', resident_id)
        .eq('tenant_id', tenant_id);
    }

    return new Response(JSON.stringify({ user_id: inviteData.user.id }), {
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
