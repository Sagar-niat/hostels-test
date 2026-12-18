import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useResidentContext } from '@/hooks/useResidentContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { PREVIEW_COMPLAINTS_DATA } from '@/lib/previewData';
import { formatDateTimeIN } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { Alert } from '@/components/ui/alert';

export function ResidentComplaintsPage() {
  const { activeTenant, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const residentQuery = useResidentContext();
  const queryClient = useQueryClient();
  const resident = residentQuery.data;

  const [category, setCategory] = React.useState('room_maintenance');
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [photoFile, setPhotoFile] = React.useState<File | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'destructive'; text: string } | null>(null);

  const query = useQuery({
    queryKey: ['resident_complaints_self', activeTenant?.id, resident?.id, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id && resident?.id),
    queryFn: async () => {
      if (isPreviewMode) {
        return PREVIEW_COMPLAINTS_DATA.complaints
          .filter((c) => c.resident.resident_code === 'RES-2026-0001')
          .map((c) => ({
            ...c,
            updates: [{ id: 'cu-1', message: 'Technician assigned and inspecting router.' }],
          }));
      }
      const { data, error } = await supabase
        .from('complaints')
        .select('*, updates:complaint_updates(id, message, status_changed_to, created_at)')
        .eq('tenant_id', activeTenant!.id)
        .eq('resident_id', resident!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      const tenantId = activeTenant!.id;
      const roomId = resident?.allocations?.find((a) => a.is_active)?.room_id ?? null;
      const photoPaths: string[] = [];

      if (photoFile) {
        const ext = photoFile.name.split('.').pop() || 'jpg';
        const storagePath = `${tenantId}/complaints/${resident!.id}-${Date.now()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('complaint-photos')
          .upload(storagePath, photoFile);
        if (!uploadErr) {
          photoPaths.push(storagePath);
        }
      }

      const { error } = await supabase.from('complaints').insert({
        tenant_id: tenantId,
        resident_id: resident!.id,
        room_id: roomId,
        category,
        title: title.trim(),
        description: description.trim(),
        photo_paths: photoPaths,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Complaint submitted. Hostel staff will review it shortly.' });
      setTitle('');
      setDescription('');
      setPhotoFile(null);
      void queryClient.invalidateQueries({ queryKey: ['resident_complaints_self'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Failed to submit complaint' });
    },
  });

  if (!resident) {
    return <Alert variant="info">Resident profile is required to raise complaints.</Alert>;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Complaints &amp; Maintenance</h1>
      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-base">Report an Issue</CardTitle>
          <CardDescription>Attach a photo if helpful for maintenance staff.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 p-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="rc-cat">Category</Label>
            <NativeSelect id="rc-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="water">Water Problem</option>
              <option value="electricity">Electricity Problem</option>
              <option value="room_maintenance">Room Maintenance</option>
              <option value="wifi">Wi-Fi Problem</option>
              <option value="cleaning">Cleaning</option>
              <option value="food_quality">Food Quality</option>
              <option value="security">Security Issue</option>
              <option value="other">Other</option>
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rc-title">Short Summary</Label>
            <Input
              id="rc-title"
              placeholder="e.g., Bathroom tap leaking"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rc-desc">Details</Label>
            <Textarea
              id="rc-desc"
              placeholder="Describe the issue and location..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rc-photo">Photo (Optional)</Label>
            <Input
              id="rc-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <Button
            size="lg"
            className="w-full"
            disabled={title.trim().length < 3 || !description.trim() || submitMutation.isPending}
            onClick={() => submitMutation.mutate()}
          >
            {submitMutation.isPending ? 'Submitting...' : 'Submit Complaint'}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-base">My Complaints</CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-0">
          {(query.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No complaints submitted yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {(query.data ?? []).map((c) => (
                <li key={c.id} className="space-y-1.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-sm">{c.title}</p>
                    <Badge variant={c.status === 'resolved' || c.status === 'closed' ? 'success' : 'warning'}>
                      {c.status.replace('_', ' ')}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{c.description}</p>
                  <p className="text-[11px] text-muted-foreground">{formatDateTimeIN(c.created_at)}</p>
                  {(c.updates ?? []).map((u: { id: string; message: string }) => (
                    <p key={u.id} className="rounded bg-muted/60 px-2.5 py-1.5 text-xs">
                      Staff update: {u.message}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
