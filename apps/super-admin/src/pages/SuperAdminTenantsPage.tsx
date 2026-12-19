import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, CheckCircle2, PauseCircle, RotateCcw, Search } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@shared/lib/supabase';
import { useAuth } from '@shared/contexts/AuthContext';
import { PREVIEW_SUPER_ADMIN_TENANTS } from '@shared/lib/previewData';
import { formatDateIN } from '@shared/lib/utils';
import type { Tenant, TenantStatus } from '@shared/types/database';
import { Button } from '@shared/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@shared/ui/card';
import { Badge } from '@shared/ui/badge';
import { Input } from '@shared/ui/input';
import { Label } from '@shared/ui/label';
import { NativeSelect } from '@shared/ui/select';
import { Alert } from '@shared/ui/alert';
import { EmptyState } from '@shared/ui/empty-state';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/ui/dialog';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow, TableRegion } from '@shared/ui/table';

export function SuperAdminTenantsPage() {
  const { isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'all' | TenantStatus>('all');
  const [suspendTarget, setSuspendTarget] = React.useState<Tenant | null>(null);
  const [suspendReason, setSuspendReason] = React.useState('');
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'destructive'; text: string } | null>(null);

  const tenantsQuery = useQuery({
    queryKey: ['super_admin_tenants', isPreviewMode],
    enabled: hasBackendOrPreview,
    queryFn: async () => {
      if (isPreviewMode) return PREVIEW_SUPER_ADMIN_TENANTS;
      const { data, error } = await supabase
        .from('tenants')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Tenant[];
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({ tenantId, status, reason }: { tenantId: string; status: TenantStatus; reason?: string }) => {
      const { error } = await supabase.rpc('super_admin_update_tenant_status', {
        p_tenant_id: tenantId,
        p_status: status,
        p_reason: reason ?? null,
      });
      if (error) throw error;
    },
    onSuccess: (_data, vars) => {
      setFeedback({ type: 'success', text: `Tenant status updated to ${vars.status.replace('_', ' ')}.` });
      setSuspendTarget(null);
      setSuspendReason('');
      void queryClient.invalidateQueries({ queryKey: ['super_admin_tenants'] });
      void queryClient.invalidateQueries({ queryKey: ['super_admin_overview'] });
    },
    onError: (err) => {
      setFeedback({
        type: 'destructive',
        text: err instanceof Error ? err.message : 'Unable to update tenant status.',
      });
    },
  });

  const filteredTenants = React.useMemo(() => {
    const items = tenantsQuery.data ?? [];
    return items.filter((t) => {
      const matchesStatus = statusFilter === 'all' || t.status === statusFilter;
      const q = searchTerm.trim().toLowerCase();
      const matchesSearch =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.owner_name.toLowerCase().includes(q) ||
        t.city.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [tenantsQuery.data, statusFilter, searchTerm]);

  const pendingTenants = React.useMemo(
    () => (tenantsQuery.data ?? []).filter((t) => t.status === 'pending_approval'),
    [tenantsQuery.data],
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Hostel Tenants</h1>
        <p className="text-sm text-muted-foreground">
          Approve new hostel registrations, suspend delinquent accounts, or reactivate workspaces.
        </p>
      </div>

      {pendingTenants.length > 0 ? (
        <Alert variant="warning" title={`${pendingTenants.length} hostel registration${pendingTenants.length > 1 ? 's' : ''} awaiting acceptance`}>
          <div className="mt-2 space-y-2">
            {pendingTenants.map((pending) => (
              <div
                key={pending.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300/70 bg-white/70 px-3 py-2 text-xs text-foreground"
              >
                <div>
                  <span className="font-semibold">{pending.name}</span> ({pending.owner_name} · {pending.contact_email}) — {pending.city}, {pending.state}
                </div>
                <Button
                  size="sm"
                  disabled={statusMutation.isPending}
                  onClick={() => statusMutation.mutate({ tenantId: pending.id, status: 'active' })}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Accept &amp; Activate
                </Button>
              </div>
            ))}
          </div>
        </Alert>
      ) : null}

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle>Tenant Directory</CardTitle>
          <CardDescription>Filter by lifecycle status or search by hostel, owner, or city.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <search>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Label htmlFor="tenant-search" className="visually-hidden">
                  Search tenants
                </Label>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  id="tenant-search"
                  type="search"
                  placeholder="Search hostel name, owner, slug, or city..."
                  className="pl-9"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <div className="w-full sm:w-52">
                <Label htmlFor="tenant-status-filter" className="visually-hidden">
                  Filter by status
                </Label>
                <NativeSelect
                  id="tenant-status-filter"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | TenantStatus)}
                >
                  <option value="all">All statuses</option>
                  <option value="pending_approval">Pending approval</option>
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                  <option value="archived">Archived</option>
                </NativeSelect>
              </div>
            </div>
          </search>

          {!hasBackendOrPreview ? (
            <Alert variant="warning">Connect Supabase in <code>.env.local</code> to load tenant records.</Alert>
          ) : tenantsQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading tenants...</p>
          ) : filteredTenants.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No matching hostels"
              description="No hostel tenants match your current search or filter."
            />
          ) : (
            <TableRegion label="Registered hostel tenants">
              <Table>
                <TableCaption>List of registered hostel tenants and lifecycle actions</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Hostel</TableHead>
                    <TableHead>Owner &amp; Contact</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredTenants.map((tenant) => (
                    <TableRow key={tenant.id}>
                      <TableCell>
                        <p className="font-semibold">{tenant.name}</p>
                        <p className="text-xs text-muted-foreground">/{tenant.slug}</p>
                      </TableCell>
                      <TableCell>
                        <p className="text-sm">{tenant.owner_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {tenant.contact_email} · {tenant.contact_phone}
                        </p>
                      </TableCell>
                      <TableCell>
                        {tenant.city}, {tenant.state}
                      </TableCell>
                      <TableCell>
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
                        {tenant.approved_at ? (
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            Accepted {formatDateIN(tenant.approved_at)}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell>{formatDateIN(tenant.created_at)}</TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex flex-wrap justify-end gap-2">
                          {tenant.status === 'pending_approval' ? (
                            <Button
                              size="sm"
                              disabled={statusMutation.isPending}
                              onClick={() =>
                                statusMutation.mutate({ tenantId: tenant.id, status: 'active' })
                              }
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Accept &amp; Approve
                            </Button>
                          ) : null}
                          {tenant.status === 'active' ? (
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={statusMutation.isPending}
                              onClick={() => {
                                setSuspendTarget(tenant);
                                setSuspendReason('');
                              }}
                            >
                              <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              Suspend
                            </Button>
                          ) : null}
                          {tenant.status === 'suspended' ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={statusMutation.isPending}
                              onClick={() =>
                                statusMutation.mutate({ tenantId: tenant.id, status: 'active' })
                              }
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              Reactivate
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableRegion>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(suspendTarget)} onOpenChange={(open) => !open && setSuspendTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspend {suspendTarget?.name}</DialogTitle>
            <DialogDescription>
              Suspending a tenant blocks all staff and resident access while preserving historical records.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="suspend-reason">Suspension reason</Label>
            <Input
              id="suspend-reason"
              placeholder="e.g., Subscription overdue or compliance hold"
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!suspendTarget || suspendReason.trim().length < 3 || statusMutation.isPending}
              onClick={() => {
                if (!suspendTarget) return;
                statusMutation.mutate({
                  tenantId: suspendTarget.id,
                  status: 'suspended',
                  reason: suspendReason.trim(),
                });
              }}
            >
              Confirm Suspension
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
