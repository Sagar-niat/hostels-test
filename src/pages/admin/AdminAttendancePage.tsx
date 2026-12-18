import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ClipboardCheck, LogIn, LogOut, QrCode, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { PREVIEW_ATTENDANCE_DATA } from '@/lib/previewData';
import { deriveResidentPresenceMap } from '@/lib/attendanceMess';
import { formatDateTimeIN } from '@/lib/utils';
import type { Resident } from '@/types/database';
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

interface AttendanceEventRow {
  id: string;
  resident_id: string;
  event_type: 'check_in' | 'check_out' | 'manual_correction';
  effective_presence: 'inside' | 'outside';
  verification_method: 'staff_manual' | 'qr_scan';
  recorded_at: string;
  is_late_return: boolean;
  is_overnight_absence: boolean;
  remarks: string;
  resident?: { full_name: string; resident_code: string };
}

interface LeaveRow {
  id: string;
  resident_id: string;
  request_type: 'outpass' | 'leave';
  departure_at: string;
  expected_return_at: string;
  destination: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  resident?: { full_name: string; resident_code: string };
}

export function AdminAttendancePage() {
  const { activeTenant, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const queryClient = useQueryClient();
  const [dateFilter, setDateFilter] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [presenceFilter, setPresenceFilter] = React.useState<'all' | 'inside' | 'outside'>('all');
  const [searchTerm, setSearchTerm] = React.useState('');
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'destructive'; text: string } | null>(null);

  // Correction modal
  const [correctResident, setCorrectResident] = React.useState<Resident | null>(null);
  const [correctPresence, setCorrectPresence] = React.useState<'inside' | 'outside'>('inside');
  const [correctLate, setCorrectLate] = React.useState(false);
  const [correctOvernight, setCorrectOvernight] = React.useState(false);
  const [correctRemarks, setCorrectRemarks] = React.useState('');

  // QR Verification modal
  const [qrOpen, setQrOpen] = React.useState(false);
  const [qrTokenInput, setQrTokenInput] = React.useState('');

  const attendanceQuery = useQuery({
    queryKey: ['admin_attendance', activeTenant?.id, dateFilter, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id),
    queryFn: async () => {
      if (isPreviewMode) return PREVIEW_ATTENDANCE_DATA;
      const tenantId = activeTenant!.id;
      const [resRes, eventsRes, leavesRes] = await Promise.all([
        supabase
          .from('residents')
          .select('id, resident_code, full_name, phone, status, allocations:resident_allocations(is_active, room:rooms(room_number))')
          .eq('tenant_id', tenantId)
          .eq('status', 'active')
          .order('full_name'),
        supabase
          .from('attendance_events')
          .select('*, resident:residents(full_name, resident_code)')
          .eq('tenant_id', tenantId)
          .order('recorded_at', { ascending: false })
          .limit(200),
        supabase
          .from('leave_requests')
          .select('*, resident:residents(full_name, resident_code)')
          .eq('tenant_id', tenantId)
          .order('created_at', { ascending: false })
          .limit(50),
      ]);
      if (resRes.error) throw resRes.error;
      if (eventsRes.error) throw eventsRes.error;
      if (leavesRes.error) throw leavesRes.error;

      return {
        residents: (resRes.data ?? []) as unknown as (Resident & {
          allocations?: { is_active: boolean; room?: { room_number: string } }[];
        })[],
        events: (eventsRes.data ?? []) as unknown as AttendanceEventRow[],
        leaves: (leavesRes.data ?? []) as unknown as LeaveRow[],
      };
    },
  });

  const presenceMap = React.useMemo(() => {
    return deriveResidentPresenceMap(attendanceQuery.data?.events ?? []);
  }, [attendanceQuery.data?.events]);

  const recordMutation = useMutation({
    mutationFn: async (params: {
      residentId: string;
      eventType: 'check_in' | 'check_out' | 'manual_correction';
      presence: 'inside' | 'outside';
      late?: boolean;
      overnight?: boolean;
      remarks?: string;
    }) => {
      const { error } = await supabase.rpc('record_staff_attendance', {
        p_tenant_id: activeTenant!.id,
        p_resident_id: params.residentId,
        p_event_type: params.eventType,
        p_effective_presence: params.presence,
        p_is_late_return: params.late ?? false,
        p_is_overnight_absence: params.overnight ?? false,
        p_remarks: params.remarks ?? '',
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Attendance event logged to immutable history.' });
      setCorrectResident(null);
      setCorrectRemarks('');
      void queryClient.invalidateQueries({ queryKey: ['admin_attendance'] });
      void queryClient.invalidateQueries({ queryKey: ['admin_dashboard'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Attendance update failed' });
    },
  });

  const reviewLeaveMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'approved' | 'rejected' }) => {
      const { error } = await supabase
        .from('leave_requests')
        .update({ status, reviewed_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Leave request updated.' });
      void queryClient.invalidateQueries({ queryKey: ['admin_attendance'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Failed to update leave' });
    },
  });

  const verifyQrMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('verify-attendance-qr', {
        body: { token: qrTokenInput.trim(), tenant_id: activeTenant!.id },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'QR token verified and attendance event recorded.' });
      setQrOpen(false);
      setQrTokenInput('');
      void queryClient.invalidateQueries({ queryKey: ['admin_attendance'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'QR verification failed' });
    },
  });

  const residents = attendanceQuery.data?.residents ?? [];
  const filteredResidents = residents.filter((r) => {
    const cur = presenceMap.get(r.id) ?? 'inside';
    const matchesPresence = presenceFilter === 'all' || cur === presenceFilter;
    const q = searchTerm.trim().toLowerCase();
    const roomNo = r.allocations?.find((a) => a.is_active)?.room?.room_number ?? '';
    const matchesQuery =
      !q ||
      r.full_name.toLowerCase().includes(q) ||
      r.resident_code.toLowerCase().includes(q) ||
      roomNo.toLowerCase().includes(q);
    return matchesPresence && matchesQuery;
  });

  const insideTotal = residents.filter((r) => presenceMap.get(r.id) === 'inside').length;
  const outsideTotal = residents.filter((r) => presenceMap.get(r.id) === 'outside').length;
  const dayEvents = (attendanceQuery.data?.events ?? []).filter((ev) => ev.recorded_at.startsWith(dateFilter));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Attendance &amp; In/Out</h1>
          <p className="text-sm text-muted-foreground">
            Staff-verified entry/exit ledger, leave approvals, and expiring QR verification.
          </p>
        </div>
        <Button variant="outline" onClick={() => setQrOpen(true)}>
          <QrCode className="h-4 w-4" aria-hidden="true" />
          Verify QR Token
        </Button>
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Verified Inside</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-emerald-700">{insideTotal}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Verified Outside</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-amber-700">{outsideTotal}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Pending Outpass / Leave</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">
              {(attendanceQuery.data?.leaves ?? []).filter((l) => l.status === 'pending').length}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Live Gate Roster */}
      <Card>
        <CardHeader>
          <CardTitle>Gate Roster &amp; Quick Entry/Exit</CardTitle>
          <CardDescription>
            Record staff-verified entry or exit. Corrections create an audited event rather than overwriting history.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input
              type="search"
              aria-label="Filter residents by name, code, or room"
              placeholder="Filter by resident name, ID, or room..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            <NativeSelect
              aria-label="Filter by current presence"
              className="sm:w-48"
              value={presenceFilter}
              onChange={(e) => setPresenceFilter(e.target.value as typeof presenceFilter)}
            >
              <option value="all">All residents</option>
              <option value="inside">Currently inside</option>
              <option value="outside">Currently outside</option>
            </NativeSelect>
          </div>

          {!hasBackendOrPreview ? (
            <Alert variant="warning">Connect Supabase in <code>.env.local</code> to manage attendance.</Alert>
          ) : filteredResidents.length === 0 ? (
            <EmptyState
              icon={ClipboardCheck}
              title="No active residents"
              description="Admit residents first to record gate entry and exit events."
            />
          ) : (
            <TableRegion label="Resident attendance gate roster">
              <Table>
                <TableCaption>Active residents and verified in/out controls</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Resident</TableHead>
                    <TableHead>Room</TableHead>
                    <TableHead>Current Status</TableHead>
                    <TableHead className="text-right">Staff Verification</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredResidents.map((res) => {
                    const current = presenceMap.get(res.id);
                    const roomNo = res.allocations?.find((a) => a.is_active)?.room?.room_number ?? '—';
                    return (
                      <TableRow key={res.id}>
                        <TableCell>
                          <p className="font-semibold">{res.full_name}</p>
                          <p className="text-xs text-muted-foreground">{res.resident_code}</p>
                        </TableCell>
                        <TableCell>Room {roomNo}</TableCell>
                        <TableCell>
                          <Badge variant={current === 'outside' ? 'warning' : current === 'inside' ? 'success' : 'secondary'}>
                            {current ? current : 'unrecorded'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={current === 'inside' || recordMutation.isPending}
                              onClick={() =>
                                recordMutation.mutate({
                                  residentId: res.id,
                                  eventType: 'check_in',
                                  presence: 'inside',
                                })
                              }
                            >
                              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                              Check In
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={current === 'outside' || recordMutation.isPending}
                              onClick={() =>
                                recordMutation.mutate({
                                  residentId: res.id,
                                  eventType: 'check_out',
                                  presence: 'outside',
                                })
                              }
                            >
                              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                              Check Out
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setCorrectResident(res);
                                setCorrectPresence(current === 'outside' ? 'inside' : 'outside');
                              }}
                            >
                              Correct
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableRegion>
          )}
        </CardContent>
      </Card>

      {/* Leave Requests */}
      <Card>
        <CardHeader>
          <CardTitle>Leave &amp; Outpass Requests</CardTitle>
          <CardDescription>Review resident-submitted leave declarations before gate clearance.</CardDescription>
        </CardHeader>
        <CardContent>
          {(attendanceQuery.data?.leaves ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No outpass or leave requests submitted yet.</p>
          ) : (
            <TableRegion label="Leave requests">
              <Table>
                <TableCaption>Resident leave and outpass approval queue</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Resident</TableHead>
                    <TableHead>Type &amp; Destination</TableHead>
                    <TableHead>Expected Return</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Decision</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(attendanceQuery.data?.leaves ?? []).map((lv) => (
                    <TableRow key={lv.id}>
                      <TableCell className="font-medium">{lv.resident?.full_name ?? '—'}</TableCell>
                      <TableCell>
                        <p className="capitalize">{lv.request_type} · {lv.destination || 'Local'}</p>
                        <p className="text-xs text-muted-foreground">{lv.reason}</p>
                      </TableCell>
                      <TableCell>{formatDateTimeIN(lv.expected_return_at)}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            lv.status === 'approved'
                              ? 'success'
                              : lv.status === 'rejected'
                                ? 'destructive'
                                : 'warning'
                          }
                        >
                          {lv.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {lv.status === 'pending' ? (
                          <div className="inline-flex gap-1.5">
                            <Button
                              size="sm"
                              onClick={() => reviewLeaveMutation.mutate({ id: lv.id, status: 'approved' })}
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => reviewLeaveMutation.mutate({ id: lv.id, status: 'rejected' })}
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                              Reject
                            </Button>
                          </div>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableRegion>
          )}
        </CardContent>
      </Card>

      {/* Daily Event History */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Attendance Event History</CardTitle>
            <CardDescription>Immutable chronological log of verified entries, exits, and corrections.</CardDescription>
          </div>
          <Input
            type="date"
            aria-label="Filter history by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-auto"
          />
        </CardHeader>
        <CardContent>
          {dayEvents.length === 0 ? (
            <p className="text-sm text-muted-foreground">No attendance events recorded on {dateFilter}.</p>
          ) : (
            <ul className="divide-y divide-border">
              {dayEvents.map((ev) => (
                <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                  <div>
                    <span className="font-semibold">{ev.resident?.full_name}</span>{' '}
                    <span className="text-muted-foreground">
                      ({ev.event_type.replace('_', ' ')} → {ev.effective_presence})
                    </span>
                    {ev.remarks ? <p className="text-xs text-muted-foreground">Remarks: {ev.remarks}</p> : null}
                  </div>
                  <div className="flex items-center gap-2">
                    {ev.is_late_return ? <Badge variant="destructive">Late Return</Badge> : null}
                    {ev.is_overnight_absence ? <Badge variant="warning">Overnight</Badge> : null}
                    <span className="text-xs text-muted-foreground">{formatDateTimeIN(ev.recorded_at)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Correction Dialog */}
      <Dialog open={Boolean(correctResident)} onOpenChange={(open) => !open && setCorrectResident(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Manual Attendance Correction — {correctResident?.full_name}</DialogTitle>
            <DialogDescription>Appends a correction event with an audit trail.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="corr-presence">Corrected Status</Label>
              <NativeSelect
                id="corr-presence"
                value={correctPresence}
                onChange={(e) => setCorrectPresence(e.target.value as 'inside' | 'outside')}
              >
                <option value="inside">Inside Hostel</option>
                <option value="outside">Outside Hostel</option>
              </NativeSelect>
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={correctLate}
                  onChange={(e) => setCorrectLate(e.target.checked)}
                />
                Flag late return
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={correctOvernight}
                  onChange={(e) => setCorrectOvernight(e.target.checked)}
                />
                Flag overnight absence
              </label>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="corr-remarks">Audit Remarks (Required)</Label>
              <Input
                id="corr-remarks"
                placeholder="Reason for correction..."
                value={correctRemarks}
                onChange={(e) => setCorrectRemarks(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCorrectResident(null)}>
              Cancel
            </Button>
            <Button
              disabled={!correctResident || correctRemarks.trim().length < 3 || recordMutation.isPending}
              onClick={() => {
                if (!correctResident) return;
                recordMutation.mutate({
                  residentId: correctResident.id,
                  eventType: 'manual_correction',
                  presence: correctPresence,
                  late: correctLate,
                  overnight: correctOvernight,
                  remarks: correctRemarks.trim(),
                });
              }}
            >
              Save Correction
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* QR Verify Dialog */}
      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Verify Resident QR Token</DialogTitle>
            <DialogDescription>Validates expiring single-use QR tokens via server-side Edge Function.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="qr-token-input">Scanned QR Token</Label>
            <Input
              id="qr-token-input"
              placeholder="Paste token from resident QR code"
              value={qrTokenInput}
              onChange={(e) => setQrTokenInput(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setQrOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!qrTokenInput.trim() || verifyQrMutation.isPending} onClick={() => verifyQrMutation.mutate()}>
              {verifyQrMutation.isPending ? 'Verifying...' : 'Verify & Record'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
