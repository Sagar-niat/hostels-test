import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquareWarning } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { PREVIEW_COMPLAINTS_DATA } from '@/lib/previewData';
import { formatDateTimeIN } from '@/lib/utils';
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

type ComplaintStatus = 'open' | 'assigned' | 'in_progress' | 'resolved' | 'closed';

interface ComplaintRow {
  id: string;
  category: string;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: ComplaintStatus;
  assigned_to_staff_id: string | null;
  resolved_at: string | null;
  created_at: string;
  resident?: { full_name: string; resident_code: string };
  staff?: { id: string; full_name: string };
}

export function AdminComplaintsPage() {
  const { activeTenant, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = React.useState<'all' | ComplaintStatus>('all');
  const [selected, setSelected] = React.useState<ComplaintRow | null>(null);
  const [nextStatus, setNextStatus] = React.useState<ComplaintStatus>('in_progress');
  const [assignedStaffId, setAssignedStaffId] = React.useState('');
  const [noteMessage, setNoteMessage] = React.useState('');
  const [isInternal, setIsInternal] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'destructive'; text: string } | null>(null);

  const query = useQuery({
    queryKey: ['admin_complaints', activeTenant?.id, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id),
    queryFn: async () => {
      if (isPreviewMode) return PREVIEW_COMPLAINTS_DATA;
      const tenantId = activeTenant!.id;
      const [compRes, staffRes] = await Promise.all([
        supabase
          .from('complaints')
          .select('*, resident:residents(full_name, resident_code), staff:staff(id, full_name)')
          .eq('tenant_id', tenantId)
          .order('created_at', { ascending: false }),
        supabase.from('staff').select('id, full_name, department').eq('tenant_id', tenantId).eq('is_active', true),
      ]);
      if (compRes.error) throw compRes.error;
      if (staffRes.error) throw staffRes.error;
      return {
        complaints: (compRes.data ?? []) as unknown as ComplaintRow[],
        staff: (staffRes.data ?? []) as { id: string; full_name: string; department: string }[],
      };
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!selected) return;
      const tenantId = activeTenant!.id;
      const { error: updErr } = await supabase
        .from('complaints')
        .update({
          status: nextStatus,
          assigned_to_staff_id: assignedStaffId || null,
          resolved_at: nextStatus === 'resolved' || nextStatus === 'closed' ? new Date().toISOString() : null,
        })
        .eq('id', selected.id);
      if (updErr) throw updErr;

      if (noteMessage.trim()) {
        const { error: msgErr } = await supabase.from('complaint_updates').insert({
          tenant_id: tenantId,
          complaint_id: selected.id,
          is_internal_note: isInternal,
          status_changed_to: nextStatus,
          message: noteMessage.trim(),
        });
        if (msgErr) throw msgErr;
      }
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Complaint updated and logged.' });
      setSelected(null);
      setNoteMessage('');
      void queryClient.invalidateQueries({ queryKey: ['admin_complaints'] });
      void queryClient.invalidateQueries({ queryKey: ['admin_dashboard'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Update failed' });
    },
  });

  const complaints = (query.data?.complaints ?? []).filter((c) => statusFilter === 'all' || c.status === statusFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Complaints &amp; Maintenance</h1>
          <p className="text-sm text-muted-foreground">
            Assign staff, track resolution SLA, and record public or internal notes.
          </p>
        </div>
        <NativeSelect
          aria-label="Filter complaints by status"
          className="w-48"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
        >
          <option value="all">All statuses</option>
          <option value="open">Open</option>
          <option value="assigned">Assigned</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </NativeSelect>
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle>Issue Queue</CardTitle>
          <CardDescription>Internal notes stay hidden from resident views.</CardDescription>
        </CardHeader>
        <CardContent>
          {!hasBackendOrPreview ? (
            <Alert variant="warning">Connect Supabase in <code>.env.local</code> to manage complaints.</Alert>
          ) : complaints.length === 0 ? (
            <EmptyState
              icon={MessageSquareWarning}
              title="No complaints in this view"
              description="Resident-submitted maintenance and hostel complaints appear here."
            />
          ) : (
            <TableRegion label="Hostel complaints table">
              <Table>
                <TableCaption>Hostel maintenance and resident complaints</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Issue</TableHead>
                    <TableHead>Resident</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead>Assigned To</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {complaints.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        <p className="font-semibold">{c.title}</p>
                        <p className="text-xs text-muted-foreground capitalize">{c.category.replace('_', ' ')}</p>
                      </TableCell>
                      <TableCell>{c.resident?.full_name ?? '—'}</TableCell>
                      <TableCell>
                        <Badge variant={c.priority === 'urgent' || c.priority === 'high' ? 'destructive' : 'secondary'}>
                          {c.priority}
                        </Badge>
                      </TableCell>
                      <TableCell>{c.staff?.full_name ?? 'Unassigned'}</TableCell>
                      <TableCell>
                        <Badge variant={c.status === 'resolved' || c.status === 'closed' ? 'success' : 'warning'}>
                          {c.status.replace('_', ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatDateTimeIN(c.created_at)}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelected(c);
                            setNextStatus(c.status);
                            setAssignedStaffId(c.assigned_to_staff_id ?? '');
                          }}
                        >
                          Manage
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableRegion>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selected?.title}</DialogTitle>
            <DialogDescription>{selected?.description}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="comp-staff">Assign Staff</Label>
              <NativeSelect
                id="comp-staff"
                value={assignedStaffId}
                onChange={(e) => setAssignedStaffId(e.target.value)}
              >
                <option value="">Unassigned</option>
                {(query.data?.staff ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.department})
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="comp-status">Status</Label>
              <NativeSelect
                id="comp-status"
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as ComplaintStatus)}
              >
                <option value="open">Open</option>
                <option value="assigned">Assigned</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="comp-note">Update Note</Label>
              <Input
                id="comp-note"
                placeholder="Technician update or resolution note..."
                value={noteMessage}
                onChange={(e) => setNoteMessage(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={isInternal} onChange={(e) => setIsInternal(e.target.checked)} />
              Internal staff-only note (hidden from resident)
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelected(null)}>
              Cancel
            </Button>
            <Button disabled={updateMutation.isPending} onClick={() => updateMutation.mutate()}>
              Save Update
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
