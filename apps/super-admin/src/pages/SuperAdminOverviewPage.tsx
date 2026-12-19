import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Building2, Clock, CreditCard, LifeBuoy, ShieldCheck } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@shared/lib/supabase';
import { useAuth } from '@shared/contexts/AuthContext';
import { PREVIEW_SUPER_ADMIN_OVERVIEW } from '@shared/lib/previewData';
import { formatDateTimeIN } from '@shared/lib/utils';
import type { AuditLog, Tenant } from '@shared/types/database';
import { Button } from '@shared/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@shared/ui/card';
import { Badge } from '@shared/ui/badge';
import { Alert } from '@shared/ui/alert';
import { Skeleton } from '@shared/ui/skeleton';

export function SuperAdminOverviewPage() {
  const { isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const overviewQuery = useQuery({
    queryKey: ['super_admin_overview', isPreviewMode],
    enabled: hasBackendOrPreview,
    queryFn: async () => {
      if (isPreviewMode) return PREVIEW_SUPER_ADMIN_OVERVIEW;
      const [tenantsRes, subsRes, ticketsRes, auditRes, usageRes, failedLogsRes] = await Promise.all([
        supabase.from('tenants').select('id, name, status, city, state, created_at').order('created_at', { ascending: false }),
        supabase.from('subscriptions').select('id, status'),
        supabase.from('support_tickets').select('id, status'),
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(8),
        supabase.rpc('get_platform_usage_summary'),
        supabase.from('notification_delivery_logs').select('id, channel, status').eq('status', 'failed'),
      ]);

      if (tenantsRes.error) throw tenantsRes.error;
      if (subsRes.error) throw subsRes.error;
      if (ticketsRes.error) throw ticketsRes.error;
      if (auditRes.error) throw auditRes.error;

      const tenants = (tenantsRes.data ?? []) as Pick<Tenant, 'id' | 'name' | 'status' | 'city' | 'state' | 'created_at'>[];
      const subs = subsRes.data ?? [];
      const tickets = ticketsRes.data ?? [];
      const auditLogs = (auditRes.data ?? []) as AuditLog[];

      return {
        totalTenants: tenants.length,
        activeTenants: tenants.filter((t) => t.status === 'active').length,
        pendingApprovals: tenants.filter((t) => t.status === 'pending_approval').length,
        activeSubscriptions: subs.filter((s) => s.status === 'active' || s.status === 'trialing').length,
        openTickets: tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
        failedDeliveries: failedLogsRes.error ? 0 : (failedLogsRes.data ?? []).length,
        usageRows: (usageRes.error ? [] : (usageRes.data ?? [])) as {
          tenant_id: string;
          tenant_name: string;
          plan_name: string;
          beds_used: number;
          max_beds: number;
          staff_used: number;
          max_staff: number;
          branches_used: number;
          max_branches: number;
          active_residents: number;
        }[],
        recentTenants: tenants.slice(0, 5),
        auditLogs,
      };
    },
  });

  if (!hasBackendOrPreview) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">Platform Overview</h1>
        <Alert variant="warning" title="Database not connected">
          Configure Supabase credentials in <code>.env.local</code> to load live multi-tenant telemetry.
        </Alert>
      </div>
    );
  }

  if (overviewQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-56" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (overviewQuery.isError) {
    return (
      <Alert variant="destructive" title="Failed to load platform metrics">
        {overviewQuery.error instanceof Error ? overviewQuery.error.message : 'Unknown error'}
      </Alert>
    );
  }

  const data = overviewQuery.data!;

  const stats = [
    { label: 'Active Hostels', value: data.activeTenants, sub: `${data.totalTenants} total registered`, icon: Building2 },
    { label: 'Pending Approvals', value: data.pendingApprovals, sub: 'Awaiting KYC/review', icon: Clock },
    { label: 'Active / Trial Subs', value: data.activeSubscriptions, sub: 'Live tenant plans', icon: CreditCard },
    { label: 'Open Support Tickets', value: data.openTickets, sub: `${data.failedDeliveries} failed notifications`, icon: LifeBuoy },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Platform Overview</h1>
          <p className="text-sm text-muted-foreground">
            Live SaaS control plane metrics queried directly from PostgreSQL.
          </p>
        </div>
        {data.pendingApprovals > 0 ? (
          <Button asChild size="sm">
            <Link to="/tenants">
              Review {data.pendingApprovals} Pending Hostel Approval{data.pendingApprovals > 1 ? 's' : ''}
            </Link>
          </Button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription className="font-medium">{stat.label}</CardDescription>
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold tracking-tight">{stat.value}</p>
                <p className="mt-1 text-xs text-muted-foreground">{stat.sub}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent Hostel Registrations</CardTitle>
            <CardDescription>Newest hostels onboarded to Hostel OS</CardDescription>
          </CardHeader>
          <CardContent>
            {data.recentTenants.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hostel tenants registered yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {data.recentTenants.map((tenant) => (
                  <li key={tenant.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{tenant.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {tenant.city}, {tenant.state}
                      </p>
                    </div>
                    <Badge
                      variant={
                        tenant.status === 'active'
                          ? 'success'
                          : tenant.status === 'pending_approval'
                            ? 'warning'
                            : 'destructive'
                      }
                    >
                      {tenant.status.replace('_', ' ')}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Audit Events</CardTitle>
              <CardDescription>Immutable security &amp; lifecycle trail</CardDescription>
            </div>
            <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {data.auditLogs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No audit events recorded yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {data.auditLogs.map((log) => (
                  <li key={log.id} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-foreground">{log.action}</span>
                      <span className="text-xs text-muted-foreground">{formatDateTimeIN(log.created_at)}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {log.entity_type} · {log.entity_id.slice(0, 8)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Tenant Quota &amp; Plan Usage</CardTitle>
          <CardDescription>Live usage vs database-enforced subscription plan limits</CardDescription>
        </CardHeader>
        <CardContent>
          {data.usageRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No tenant usage records yet.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {data.usageRows.map((u) => (
                <li key={u.tenant_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-semibold">{u.tenant_name}</p>
                    <p className="text-xs text-muted-foreground">{u.plan_name} · {u.active_residents} active residents</p>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge variant="outline">Beds: {u.beds_used}/{u.max_beds}</Badge>
                    <Badge variant="outline">Staff: {u.staff_used}/{u.max_staff}</Badge>
                    <Badge variant="outline">Branches: {u.branches_used}/{u.max_branches}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
