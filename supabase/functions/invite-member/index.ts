// Supabase Edge Function: invite-member
// Provisions resident mobile+default-password portal accounts (with forced first-login password change)
// and invites hostel staff into Supabase Auth with tenant RBAC role assignments.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function normalizeIndianMobile(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  let ten = digits;
  if (digits.length === 12 && digits.startsWith('91')) {
    ten = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    ten = digits.slice(1);
  }
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

function residentMobileToAuthEmail(mobile10: string): string {
  return `resident.${mobile10}@resident.hostelos.local`;
}

async function ensureTenantRole(
  supabaseAdmin: ReturnType<typeof createClient>,
  params: {
    userId: string;
    tenantId: string;
    branchId: string | null;
    role: string;
    grantedBy: string | null;
  },
) {
  const { data: existing, error: findErr } = await supabaseAdmin
    .from('user_roles')
    .select('id')
    .eq('user_id', params.userId)
    .eq('tenant_id', params.tenantId)
    .eq('role', params.role)
    .maybeSingle();

  if (findErr) throw findErr;

  if (existing?.id) {
    const { error: updErr } = await supabaseAdmin
      .from('user_roles')
      .update({
        branch_id: params.branchId,
        is_active: true,
      })
      .eq('id', existing.id);
    if (updErr) throw updErr;
  } else {
    const { error: insErr } = await supabaseAdmin.from('user_roles').insert({
      user_id: params.userId,
      tenant_id: params.tenantId,
      branch_id: params.branchId,
      role: params.role,
      is_active: true,
      granted_by: params.grantedBy,
    });
    if (insErr) throw insErr;
  }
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

    const { data: callerData } = await supabaseUser.auth.getUser();
    const callerUserId = callerData.user?.id ?? null;

    const {
      tenant_id,
      branch_id,
      email,
      full_name,
      phone,
      role,
      resident_id,
      default_password,
      reset_password,
    } = (await req.json()) as {
      tenant_id: string;
      branch_id?: string | null;
      email?: string | null;
      full_name: string;
      phone?: string;
      role: 'hostel_manager' | 'accountant' | 'warden' | 'kitchen_staff' | 'maintenance_staff' | 'resident';
      resident_id?: string;
      default_password?: string;
      reset_password?: boolean;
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

    if (role === 'resident') {
      const mobile10 = normalizeIndianMobile(phone ?? '');
      if (!mobile10) {
        return new Response(
          JSON.stringify({ error: 'A valid 10-digit Indian mobile number is required for resident login.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      const authEmail = residentMobileToAuthEmail(mobile10);
      const password =
        default_password && default_password.trim().length >= 8
          ? default_password.trim()
          : `Hostel@${mobile10.slice(-4)}`;
      const cleanName = full_name.trim();
      const contactEmail = email?.trim().toLowerCase() || null;

      let userId: string | null = null;

      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email: authEmail,
        phone: `+91${mobile10}`,
        password,
        email_confirm: true,
        phone_confirm: true,
        user_metadata: {
          full_name: cleanName,
          phone: mobile10,
          contact_email: contactEmail,
          must_change_password: true,
        },
      });

      if (created?.user) {
        userId = created.user.id;
      } else {
        if (resident_id) {
          const { data: existingResident } = await supabaseAdmin
            .from('residents')
            .select('user_id')
            .eq('id', resident_id)
            .eq('tenant_id', tenant_id)
            .maybeSingle();
          if (existingResident?.user_id) {
            userId = existingResident.user_id;
          }
        }

        if (!userId) {
          const { data: existingProfile } = await supabaseAdmin
            .from('profiles')
            .select('id')
            .eq('phone', mobile10)
            .limit(1)
            .maybeSingle();
          if (existingProfile?.id) {
            userId = existingProfile.id;
          }
        }

        if (!userId) {
          const { data: listed } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
          const matched = listed?.users?.find(
            (u) => u.email?.toLowerCase() === authEmail || u.phone === `+91${mobile10}` || u.phone === `91${mobile10}` || u.phone === mobile10,
          );
          if (matched) userId = matched.id;
        }

        if (!userId) {
          return new Response(
            JSON.stringify({ error: createErr?.message || 'Unable to create resident login account' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }

        if (reset_password !== false) {
          const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
            password,
            email_confirm: true,
            user_metadata: {
              full_name: cleanName,
              phone: mobile10,
              contact_email: contactEmail,
              must_change_password: true,
            },
          });
          if (updateErr) {
            return new Response(
              JSON.stringify({ error: updateErr.message }),
              { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
            );
          }
        }
      }

      const { error: profileErr } = await supabaseAdmin.from('profiles').upsert(
        {
          id: userId,
          email: contactEmail || authEmail,
          full_name: cleanName,
          phone: mobile10,
          default_tenant_id: tenant_id,
          is_active: true,
        },
        { onConflict: 'id' },
      );
      if (profileErr) throw profileErr;

      await ensureTenantRole(supabaseAdmin, {
        userId,
        tenantId: tenant_id,
        branchId: branch_id ?? null,
        role: 'resident',
        grantedBy: callerUserId,
      });

      if (resident_id) {
        const { error: resLinkErr } = await supabaseAdmin
          .from('residents')
          .update({ user_id: userId })
          .eq('id', resident_id)
          .eq('tenant_id', tenant_id);
        if (resLinkErr) throw resLinkErr;
      }

      await supabaseAdmin.from('audit_logs').insert({
        tenant_id,
        actor_user_id: callerUserId,
        action: reset_password ? 'resident.password_reset_default' : 'resident.portal_credentials_provisioned',
        entity_type: 'residents',
        entity_id: resident_id || userId,
        new_data: { login_mobile: mobile10, must_change_password: true },
      });

      return new Response(
        JSON.stringify({
          user_id: userId,
          login_mobile: mobile10,
          default_password: password,
          must_change_password: true,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    if (!email || !email.trim()) {
      return new Response(JSON.stringify({ error: 'Email is required for staff invitations.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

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

    await ensureTenantRole(supabaseAdmin, {
      userId: inviteData.user.id,
      tenantId: tenant_id,
      branchId: branch_id ?? null,
      role,
      grantedBy: callerUserId,
    });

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
