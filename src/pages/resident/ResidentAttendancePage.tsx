import * as React from 'react';
import QRCode from 'qrcode';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QrCode } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useResidentContext } from '@/hooks/useResidentContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { PREVIEW_ATTENDANCE_DATA, PREVIEW_RESIDENT_ID } from '@/lib/previewData';
import { deriveResidentPresenceMap } from '@/lib/attendanceMess';
import { formatDateTimeIN } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Alert } from '@/components/ui/alert';

async function sha256Hex(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function ResidentAttendancePage() {
  const { activeTenant, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const residentQuery = useResidentContext();
  const queryClient = useQueryClient();
  const resident = residentQuery.data;

  const [requestType, setRequestType] = React.useState<'outpass' | 'leave'>('outpass');
  const [departureAt, setDepartureAt] = React.useState('');
  const [returnAt, setReturnAt] = React.useState('');
  const [destination, setDestination] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'destructive'; text: string } | null>(null);
  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(null);
  const [qrRawToken, setQrRawToken] = React.useState<string | null>(null);

  const query = useQuery({
    queryKey: ['resident_attendance_self', activeTenant?.id, resident?.id, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id && resident?.id),
    queryFn: async () => {
      if (isPreviewMode) {
        return {
          events: PREVIEW_ATTENDANCE_DATA.events.filter((e) => e.resident_id === PREVIEW_RESIDENT_ID),
          leaves: PREVIEW_ATTENDANCE_DATA.leaves.filter((l) => l.resident_id === PREVIEW_RESIDENT_ID),
        };
      }
      const [eventsRes, leavesRes] = await Promise.all([
        supabase
          .from('attendance_events')
          .select('*')
          .eq('tenant_id', activeTenant!.id)
          .eq('resident_id', resident!.id)
          .order('recorded_at', { ascending: false })
          .limit(20),
        supabase
          .from('leave_requests')
          .select('*')
          .eq('tenant_id', activeTenant!.id)
          .eq('resident_id', resident!.id)
          .order('created_at', { ascending: false })
          .limit(15),
      ]);
      if (eventsRes.error) throw eventsRes.error;
      if (leavesRes.error) throw leavesRes.error;
      return { events: eventsRes.data ?? [], leaves: leavesRes.data ?? [] };
    },
  });

  const submitLeaveMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('leave_requests').insert({
        tenant_id: activeTenant!.id,
        resident_id: resident!.id,
        request_type: requestType,
        departure_at: new Date(departureAt).toISOString(),
        expected_return_at: new Date(returnAt).toISOString(),
        destination: destination.trim(),
        reason: reason.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Leave / outpass request submitted for warden approval.' });
      setDestination('');
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['resident_attendance_self'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Submission failed' });
    },
  });

  const generateQrMutation = useMutation({
    mutationFn: async (direction: 'check_in' | 'check_out') => {
      const raw = crypto.randomUUID() + '-' + Date.now();
      const tokenHash = await sha256Hex(raw);
      const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
      const { error } = await supabase.from('qr_attendance_tokens').insert({
        tenant_id: activeTenant!.id,
        resident_id: resident!.id,
        direction,
        token_hash: tokenHash,
        expires_at: expiresAt,
      });
      if (error) throw error;
      const url = await QRCode.toDataURL(raw, { width: 220, margin: 1 });
      setQrDataUrl(url);
      setQrRawToken(raw);
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'QR generation failed' });
    },
  });

  if (!resident) {
    return <Alert variant="info">Resident profile is required to view attendance.</Alert>;
  }

  const presenceMap = deriveResidentPresenceMap(query.data?.events ?? []);
  const currentPresence = presenceMap.get(resident.id) ?? 'inside';
  const qrEnabled = Boolean(activeTenant?.settings?.qr_attendance_enabled);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Attendance &amp; Outpass</h1>
        <Badge variant={currentPresence === 'inside' ? 'success' : 'warning'}>
          Verified: {currentPresence === 'inside' ? 'Inside Hostel' : 'Outside Hostel'}
        </Badge>
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      {qrEnabled ? (
        <Card>
          <CardHeader className="p-4 pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <QrCode className="h-4 w-4" aria-hidden="true" />
              Gate Pass QR (5-min expiry)
            </CardTitle>
            <CardDescription>Show this single-use QR to the gate warden to verify entry or exit.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 p-4 pt-2">
            <div className="grid grid-cols-2 gap-2">
              <Button size="lg" onClick={() => generateQrMutation.mutate('check_out')}>
                Exit QR
              </Button>
              <Button size="lg" variant="outline" onClick={() => generateQrMutation.mutate('check_in')}>
                Entry QR
              </Button>
            </div>
            {qrDataUrl ? (
              <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-white p-4">
                <img src={qrDataUrl} alt="Expiring gate attendance QR code" className="h-44 w-44" />
                <code className="text-[10px] text-muted-foreground">{qrRawToken}</code>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* Leave / Outpass Form */}
      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-base">Request Leave or Outpass</CardTitle>
          <CardDescription>Wardens verify physical gate entry/exit upon approval.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 p-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="lv-type">Request Type</Label>
            <NativeSelect
              id="lv-type"
              value={requestType}
              onChange={(e) => setRequestType(e.target.value as 'outpass' | 'leave')}
            >
              <option value="outpass">Day Outpass</option>
              <option value="leave">Overnight / Home Leave</option>
            </NativeSelect>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="lv-dep">Departure Date &amp; Time</Label>
              <Input
                id="lv-dep"
                type="datetime-local"
                value={departureAt}
                onChange={(e) => setDepartureAt(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lv-ret">Expected Return</Label>
              <Input
                id="lv-ret"
                type="datetime-local"
                value={returnAt}
                onChange={(e) => setReturnAt(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lv-dest">Destination</Label>
            <Input id="lv-dest" placeholder="e.g., Home / City Library" value={destination} onChange={(e) => setDestination(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lv-reason">Reason</Label>
            <Input id="lv-reason" placeholder="Reason for leave" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <Button
            size="lg"
            className="w-full"
            disabled={!departureAt || !returnAt || !reason.trim() || submitLeaveMutation.isPending}
            onClick={() => submitLeaveMutation.mutate()}
          >
            {submitLeaveMutation.isPending ? 'Submitting...' : 'Submit Request'}
          </Button>
        </CardContent>
      </Card>

      {/* Leave Statuses */}
      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-base">My Leave Requests</CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-0">
          {(query.data?.leaves ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No requests submitted yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {(query.data?.leaves ?? []).map((lv) => (
                <li key={lv.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                  <div>
                    <p className="font-medium capitalize">
                      {lv.request_type} · {lv.destination || 'Local'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Return: {formatDateTimeIN(lv.expected_return_at)}
                    </p>
                  </div>
                  <Badge
                    variant={
                      lv.status === 'approved' ? 'success' : lv.status === 'rejected' ? 'destructive' : 'warning'
                    }
                  >
                    {lv.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
