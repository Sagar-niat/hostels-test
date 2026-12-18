import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LifeBuoy, ShieldCheck } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { PREVIEW_SUPER_ADMIN_SUPPORT } from '@/lib/previewData';
import { formatDateTimeIN } from '@/lib/utils';
import type { AuditLog, SupportTicket, TicketStatus } from '@/types/database';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { NativeSelect } from '@/components/ui/select';
import { EmptyState } from '@/components/ui/empty-state';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow, TableRegion } from '@/components/ui/table';

export function SuperAdminSupportAuditPage() {
  const { isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const queryClient = useQueryClient();

  const dataQuery = useQuery({
    queryKey: ['super_admin_support_audit', isPreviewMode],
    enabled: hasBackendOrPreview,
    queryFn: async () => {
      if (isPreviewMode) return PREVIEW_SUPER_ADMIN_SUPPORT;
      const [ticketsRes, auditRes] = await Promise.all([
        supabase
          .from('support_tickets')
          .select('*, tenant:tenants(id, name, slug)')
          .order('created_at', { ascending: false }),
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(50),
      ]);
      if (ticketsRes.error) throw ticketsRes.error;
      if (auditRes.error) throw auditRes.error;
      return {
        tickets: (ticketsRes.data ?? []) as SupportTicket[],
        auditLogs: (auditRes.data ?? []) as AuditLog[],
      };
    },
  });

  const ticketStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: TicketStatus }) => {
      const { error } = await supabase
        .from('support_tickets')
        .update({
          status,
          resolved_at: status === 'resolved' || status === 'closed' ? new Date().toISOString() : null,
        })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['super_admin_support_audit'] });
      void queryClient.invalidateQueries({ queryKey: ['super_admin_overview'] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Support &amp; Security Audit</h1>
        <p className="text-sm text-muted-foreground">
          Manage tenant support requests and review immutable platform audit events.
        </p>
      </div>

      {!hasBackendOrPreview ? (
        <Alert variant="warning">Connect Supabase in <code>.env.local</code> to view support tickets and audit logs.</Alert>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Tenant Support Queue</CardTitle>
              <CardDescription>Issues escalated by Hostel Owners and Managers</CardDescription>
            </CardHeader>
            <CardContent>
              {(dataQuery.data?.tickets ?? []).length === 0 ? (
                <EmptyState
                  icon={LifeBuoy}
                  title="No support tickets"
                  description="All tenant support queues are currently empty."
                />
              ) : (
                <TableRegion label="Tenant support tickets">
                  <Table>
                    <TableCaption>Platform support tickets</TableCaption>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Hostel</TableHead>
                        <TableHead>Subject</TableHead>
                        <TableHead>Priority</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Created</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(dataQuery.data?.tickets ?? []).map((ticket) => (
                        <TableRow key={ticket.id}>
                          <TableCell className="font-medium">{ticket.tenant?.name ?? ticket.tenant_id}</TableCell>
                          <TableCell>
                            <p className="font-medium">{ticket.subject}</p>
                            <p className="text-xs text-muted-foreground">{ticket.description}</p>
                          </TableCell>
                          <TableCell>
                            <Badge variant={ticket.priority === 'urgent' || ticket.priority === 'high' ? 'destructive' : 'secondary'}>
                              {ticket.priority}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <NativeSelect
                              aria-label={`Update status for ${ticket.subject}`}
                              value={ticket.status}
                              onChange={(e) =>
                                ticketStatusMutation.mutate({
                                  id: ticket.id,
                                  status: e.target.value as TicketStatus,
                                })
                              }
                            >
                              <option value="open">Open</option>
                              <option value="in_progress">In Progress</option>
                              <option value="waiting_on_tenant">Waiting on Tenant</option>
                              <option value="resolved">Resolved</option>
                              <option value="closed">Closed</option>
                            </NativeSelect>
                          </TableCell>
                          <TableCell>{formatDateTimeIN(ticket.created_at)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableRegion>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Audit Log</CardTitle>
                <CardDescription>Last 50 immutable platform events</CardDescription>
              </div>
              <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </CardHeader>
            <CardContent>
              {(dataQuery.data?.auditLogs ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No audit entries yet.</p>
              ) : (
                <TableRegion label="Platform audit log">
                  <Table>
                    <TableCaption>Audit trail of sensitive platform and tenant actions</TableCaption>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Timestamp</TableHead>
                        <TableHead>Action</TableHead>
                        <TableHead>Actor Role</TableHead>
                        <TableHead>Entity</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(dataQuery.data?.auditLogs ?? []).map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="whitespace-nowrap">{formatDateTimeIN(log.created_at)}</TableCell>
                          <TableCell className="font-medium">{log.action}</TableCell>
                          <TableCell>{log.actor_role ?? 'system'}</TableCell>
                          <TableCell>
                            {log.entity_type} ({log.entity_id.slice(0, 8)})
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableRegion>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
