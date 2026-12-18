import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Plus, UserCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { PREVIEW_STAFF_COMMS_DATA } from '@/lib/previewData';
import { ROLE_LABELS } from '@/lib/rbac';
import { formatDateTimeIN } from '@/lib/utils';
import type { HostelBranch } from '@/types/database';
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

type StaffRole = 'hostel_manager' | 'accountant' | 'warden' | 'kitchen_staff' | 'maintenance_staff';

export function AdminStaffPage() {
  const { activeTenant, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'destructive'; text: string } | null>(null);

  // Add staff modal
  const [staffOpen, setStaffOpen] = React.useState(false);
  const [fullName, setFullName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [designation, setDesignation] = React.useState('');
  const [department, setDepartment] = React.useState('warden');
  const [role, setRole] = React.useState<StaffRole>('warden');
  const [shift, setShift] = React.useState('Day (09:00-18:00)');

  // Announcement modal
  const [annOpen, setAnnOpen] = React.useState(false);
  const [annTitle, setAnnTitle] = React.useState('');
  const [annBody, setAnnBody] = React.useState('');
  const [annCategory, setAnnCategory] = React.useState('general');

  const query = useQuery({
    queryKey: ['admin_staff_comms', activeTenant?.id, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id),
    queryFn: async () => {
      if (isPreviewMode) return PREVIEW_STAFF_COMMS_DATA;
      const tenantId = activeTenant!.id;
      const [staffRes, branchesRes, annRes, logsRes] = await Promise.all([
        supabase.from('staff').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false }),
        supabase.from('hostel_branches').select('*').eq('tenant_id', tenantId),
        supabase.from('announcements').select('*').eq('tenant_id', tenantId).order('published_at', { ascending: false }).limit(15),
        supabase.from('notification_delivery_logs').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(15),
      ]);
      if (staffRes.error) throw staffRes.error;
      if (branchesRes.error) throw branchesRes.error;
      if (annRes.error) throw annRes.error;
      if (logsRes.error) throw logsRes.error;
      return {
        staff: staffRes.data ?? [],
        branches: (branchesRes.data ?? []) as HostelBranch[],
        announcements: annRes.data ?? [],
        deliveryLogs: logsRes.data ?? [],
      };
    },
  });

  const addStaffMutation = useMutation({
    mutationFn: async () => {
      const branchId = query.data?.branches[0]?.id;
      if (!branchId) throw new Error('No branch found for hostel');
      const { error } = await supabase.from('staff').insert({
        tenant_id: activeTenant!.id,
        branch_id: branchId,
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        designation: designation.trim(),
        department,
        role,
        duty_schedule: { shift },
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Staff member added. Plan staff quota enforced.' });
      setStaffOpen(false);
      setFullName('');
      setEmail('');
      setPhone('');
      setDesignation('');
      void queryClient.invalidateQueries({ queryKey: ['admin_staff_comms'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Failed to add staff' });
    },
  });

  const publishAnnouncementMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('announcements').insert({
        tenant_id: activeTenant!.id,
        title: annTitle.trim(),
        body: annBody.trim(),
        category: annCategory,
        target_audience: 'all',
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Announcement published to hostel noticeboard.' });
      setAnnOpen(false);
      setAnnTitle('');
      setAnnBody('');
      void queryClient.invalidateQueries({ queryKey: ['admin_staff_comms'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Failed to publish' });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Staff, Roles &amp; Announcements</h1>
          <p className="text-sm text-muted-foreground">
            Manage hostel staff RBAC, duty schedules, noticeboard announcements, and delivery logs.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setAnnOpen(true)}>
            <Megaphone className="h-4 w-4" aria-hidden="true" />
            New Announcement
          </Button>
          <Button onClick={() => setStaffOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Staff Member
          </Button>
        </div>
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle>Staff Directory</CardTitle>
          <CardDescription>Each staff role enforces database-level permissions via RLS.</CardDescription>
        </CardHeader>
        <CardContent>
          {!hasBackendOrPreview ? (
            <Alert variant="warning">Connect Supabase in <code>.env.local</code> to manage staff.</Alert>
          ) : (query.data?.staff ?? []).length === 0 ? (
            <EmptyState
              icon={UserCheck}
              title="No staff members added"
              description="Add wardens, accountants, kitchen, and maintenance staff with scoped roles."
            />
          ) : (
            <TableRegion label="Hostel staff directory">
              <Table>
                <TableCaption>Hostel staff members, designations, and duty shifts</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Designation &amp; Dept</TableHead>
                    <TableHead>RBAC Role</TableHead>
                    <TableHead>Duty Shift</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(query.data?.staff ?? []).map((s) => (
                    <TableRow key={s.id}>
                      <TableCell>
                        <p className="font-semibold">{s.full_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {s.email} · {s.phone}
                        </p>
                      </TableCell>
                      <TableCell>
                        <p>{s.designation}</p>
                        <p className="text-xs text-muted-foreground capitalize">{s.department}</p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{ROLE_LABELS[s.role as StaffRole] ?? s.role}</Badge>
                      </TableCell>
                      <TableCell className="text-xs">{s.duty_schedule?.shift ?? 'General'}</TableCell>
                      <TableCell>
                        <Badge variant={s.is_active ? 'success' : 'secondary'}>
                          {s.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableRegion>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Published Announcements</CardTitle>
            <CardDescription>Visible to residents and staff immediately</CardDescription>
          </CardHeader>
          <CardContent>
            {(query.data?.announcements ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No announcements published yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {(query.data?.announcements ?? []).map((a) => (
                  <li key={a.id} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm">{a.title}</span>
                      <Badge variant="secondary">{a.category}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{a.body}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{formatDateTimeIN(a.published_at)}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Notification Delivery Logs</CardTitle>
            <CardDescription>Provider responses across In-App, Email, Push, and WhatsApp</CardDescription>
          </CardHeader>
          <CardContent>
            {(query.data?.deliveryLogs ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No notification deliveries logged yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {(query.data?.deliveryLogs ?? []).map((log) => (
                  <li key={log.id} className="flex items-center justify-between py-2 text-xs">
                    <div>
                      <span className="font-semibold uppercase">{log.channel}</span> · {log.provider_name}
                      <p className="text-muted-foreground">{formatDateTimeIN(log.created_at)}</p>
                    </div>
                    <Badge variant={log.status === 'sent' ? 'success' : log.status === 'failed' ? 'destructive' : 'warning'}>
                      {log.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Add Staff Dialog */}
      <Dialog open={staffOpen} onOpenChange={setStaffOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Staff Member</DialogTitle>
            <DialogDescription>Creates a staff profile scoped to this hostel and enforces plan staff quota.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="st-name">Full Name</Label>
              <Input id="st-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-phone">Phone</Label>
              <Input id="st-phone" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-email">Work Email</Label>
              <Input id="st-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-desig">Designation</Label>
              <Input id="st-desig" placeholder="Chief Warden" value={designation} onChange={(e) => setDesignation(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-dept">Department</Label>
              <NativeSelect id="st-dept" value={department} onChange={(e) => setDepartment(e.target.value)}>
                <option value="warden">Warden</option>
                <option value="administration">Administration</option>
                <option value="accounts">Accounts</option>
                <option value="kitchen">Kitchen</option>
                <option value="maintenance">Maintenance</option>
                <option value="security">Security</option>
                <option value="housekeeping">Housekeeping</option>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-role">Permission Role</Label>
              <NativeSelect id="st-role" value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
                <option value="warden">Warden</option>
                <option value="hostel_manager">Hostel Manager</option>
                <option value="accountant">Accountant</option>
                <option value="kitchen_staff">Kitchen Staff</option>
                <option value="maintenance_staff">Maintenance Staff</option>
              </NativeSelect>
            </div>
            <div className="col-span-full space-y-1.5">
              <Label htmlFor="st-shift">Duty Schedule</Label>
              <Input id="st-shift" value={shift} onChange={(e) => setShift(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStaffOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!fullName.trim() || !email.trim() || addStaffMutation.isPending}
              onClick={() => addStaffMutation.mutate()}
            >
              Add Staff
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Announcement Dialog */}
      <Dialog open={annOpen} onOpenChange={setAnnOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publish Hostel Announcement</DialogTitle>
            <DialogDescription>Displayed across Admin and Resident home dashboards.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="ann-title">Title</Label>
              <Input id="ann-title" value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ann-cat">Category</Label>
              <NativeSelect id="ann-cat" value={annCategory} onChange={(e) => setAnnCategory(e.target.value)}>
                <option value="general">General</option>
                <option value="emergency">Emergency Notice</option>
                <option value="fees">Fees</option>
                <option value="menu">Menu</option>
                <option value="rules">Hostel Rules</option>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ann-body">Message</Label>
              <Input id="ann-body" value={annBody} onChange={(e) => setAnnBody(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAnnOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!annTitle.trim() || !annBody.trim() || publishAnnouncementMutation.isPending}
              onClick={() => publishAnnouncementMutation.mutate()}
            >
              Publish
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
