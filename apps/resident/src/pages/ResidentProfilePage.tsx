import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@shared/contexts/AuthContext';
import { useResidentContext } from '@/hooks/useResidentContext';
import { isSupabaseConfigured, supabase } from '@shared/lib/supabase';
import { formatDateIN } from '@shared/lib/utils';
import { Button } from '@shared/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@shared/ui/card';
import { Alert } from '@shared/ui/alert';

export function ResidentProfilePage() {
  const { user, isPreviewMode } = useAuth();
  const residentQuery = useResidentContext();
  const queryClient = useQueryClient();
  const resident = residentQuery.data;

  const [inApp, setInApp] = React.useState(true);
  const [emailEnabled, setEmailEnabled] = React.useState(true);
  const [whatsappEnabled, setWhatsappEnabled] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const prefQuery = useQuery({
    queryKey: ['resident_notif_prefs', user?.id, isPreviewMode],
    enabled: Boolean((isSupabaseConfigured || isPreviewMode) && user?.id),
    queryFn: async () => {
      if (isPreviewMode) {
        return { in_app_enabled: true, email_enabled: true, whatsapp_enabled: false };
      }
      const { data, error } = await supabase
        .from('notification_preferences')
        .select('*')
        .eq('user_id', user!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  React.useEffect(() => {
    if (prefQuery.data) {
      setInApp(Boolean(prefQuery.data.in_app_enabled));
      setEmailEnabled(Boolean(prefQuery.data.email_enabled));
      setWhatsappEnabled(Boolean(prefQuery.data.whatsapp_enabled));
    }
  }, [prefQuery.data]);

  const savePrefsMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('notification_preferences').upsert(
        {
          user_id: user!.id,
          in_app_enabled: inApp,
          email_enabled: emailEnabled,
          whatsapp_enabled: whatsappEnabled,
        },
        { onConflict: 'user_id' },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback('Notification preferences saved.');
      void queryClient.invalidateQueries({ queryKey: ['resident_notif_prefs'] });
    },
  });

  if (!resident) {
    return <Alert variant="info">Resident profile is required.</Alert>;
  }

  const activeAlloc = resident.allocations?.find((a) => a.is_active);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">My Profile</h1>
      {feedback ? <Alert variant="success">{feedback}</Alert> : null}

      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-base">{resident.full_name}</CardTitle>
          <CardDescription>Resident ID: {resident.resident_code}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 p-4 pt-0 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Phone</span>
            <span>{resident.phone}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Email</span>
            <span>{resident.email || '—'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Room / Bed</span>
            <span>
              {activeAlloc ? `Room ${activeAlloc.room?.room_number} · Bed ${activeAlloc.bed?.bed_label}` : 'Unassigned'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Joined</span>
            <span>{formatDateIN(resident.joining_date)}</span>
          </div>
          <p className="pt-2 text-xs text-muted-foreground">
            To update verified legal name, phone, or guardian records, please submit a request to hostel management.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-base">Emergency &amp; Guardian Contacts</CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-0">
          {(resident.guardians ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No guardian contacts on file.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {(resident.guardians ?? []).map((g) => (
                <li key={g.id} className="py-2">
                  <p className="font-medium">
                    {g.full_name} ({g.relation})
                  </p>
                  <p className="text-xs text-muted-foreground">{g.phone}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-base">Notification Preferences</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 p-4 pt-0 text-sm">
          <label className="flex items-center justify-between py-1">
            <span>In-app notifications</span>
            <input type="checkbox" checked={inApp} onChange={(e) => setInApp(e.target.checked)} className="h-5 w-5" />
          </label>
          <label className="flex items-center justify-between py-1">
            <span>Email receipts &amp; fee reminders</span>
            <input
              type="checkbox"
              checked={emailEnabled}
              onChange={(e) => setEmailEnabled(e.target.checked)}
              className="h-5 w-5"
            />
          </label>
          <label className="flex items-center justify-between py-1">
            <span>WhatsApp updates</span>
            <input
              type="checkbox"
              checked={whatsappEnabled}
              onChange={(e) => setWhatsappEnabled(e.target.checked)}
              className="h-5 w-5"
            />
          </label>
          <Button size="lg" className="w-full" disabled={savePrefsMutation.isPending} onClick={() => savePrefsMutation.mutate()}>
            Save Preferences
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
