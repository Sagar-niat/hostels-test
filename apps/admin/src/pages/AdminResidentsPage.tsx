import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, KeyRound, LogOut, Plus, Search, Upload, Users } from 'lucide-react';
import { useAuth } from '@shared/contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '@shared/lib/supabase';
import { getPortalAppUrl } from '@shared/lib/rbac';
import { getDefaultResidentPassword, normalizeIndianMobile } from '@shared/lib/residentAuth';
import {
  PREVIEW_BEDS,
  PREVIEW_BRANCHES,
  PREVIEW_BUILDINGS,
  PREVIEW_RESIDENTS,
  PREVIEW_ROOMS,
} from '@shared/lib/previewData';
import { formatDateIN, formatINR } from '@shared/lib/utils';
import type { Bed, Building, HostelBranch, Resident, ResidentStatus, Room } from '@shared/types/database';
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

interface AvailableBedOption {
  bedId: string;
  label: string;
  monthlyRent: number;
  deposit: number;
  branchId: string;
}

export function AdminResidentsPage() {
  const { activeTenant, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const queryClient = useQueryClient();

  const [searchTerm, setSearchTerm] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'all' | ResidentStatus>('active');
  const [page, setPage] = React.useState(1);
  const pageSize = 15;
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'destructive'; text: string } | null>(null);

  // Admission dialog state
  const [admitOpen, setAdmitOpen] = React.useState(false);
  const [fullName, setFullName] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [course, setCourse] = React.useState('');
  const [institution, setInstitution] = React.useState('');
  const [guardianName, setGuardianName] = React.useState('');
  const [guardianPhone, setGuardianPhone] = React.useState('');
  const [defaultPassword, setDefaultPassword] = React.useState('');
  const [selectedBedId, setSelectedBedId] = React.useState('');
  const [rent, setRent] = React.useState('');
  const [deposit, setDeposit] = React.useState('');
  const [photoFile, setPhotoFile] = React.useState<File | null>(null);
  const [issuedCreds, setIssuedCreds] = React.useState<{
    name: string;
    mobile: string;
    password: string;
  } | null>(null);

  // Transfer & Checkout dialogs
  const [transferTarget, setTransferTarget] = React.useState<Resident | null>(null);
  const [transferBedId, setTransferBedId] = React.useState('');
  const [transferReason, setTransferReason] = React.useState('');
  const [checkoutTarget, setCheckoutTarget] = React.useState<Resident | null>(null);
  const [checkoutNotes, setCheckoutNotes] = React.useState('');

  const dataQuery = useQuery({
    queryKey: ['admin_residents', activeTenant?.id, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id),
    queryFn: async () => {
      if (isPreviewMode) {
        return {
          residents: PREVIEW_RESIDENTS,
          branches: PREVIEW_BRANCHES,
          buildings: PREVIEW_BUILDINGS,
          rooms: PREVIEW_ROOMS,
          beds: PREVIEW_BEDS,
        };
      }
      const tenantId = activeTenant!.id;
      const [residentsRes, branchesRes, buildingsRes, roomsRes, bedsRes] = await Promise.all([
        supabase
          .from('residents')
          .select('*, guardians(*), allocations:resident_allocations(*, room:rooms(id, room_number, building_id), bed:beds(id, bed_label))')
          .eq('tenant_id', tenantId)
          .order('created_at', { ascending: false }),
        supabase.from('hostel_branches').select('*').eq('tenant_id', tenantId),
        supabase.from('buildings').select('*').eq('tenant_id', tenantId),
        supabase.from('rooms').select('*').eq('tenant_id', tenantId),
        supabase.from('beds').select('*').eq('tenant_id', tenantId),
      ]);

      if (residentsRes.error) throw residentsRes.error;
      if (branchesRes.error) throw branchesRes.error;
      if (buildingsRes.error) throw buildingsRes.error;
      if (roomsRes.error) throw roomsRes.error;
      if (bedsRes.error) throw bedsRes.error;

      return {
        residents: (residentsRes.data ?? []) as Resident[],
        branches: (branchesRes.data ?? []) as HostelBranch[],
        buildings: (buildingsRes.data ?? []) as Building[],
        rooms: (roomsRes.data ?? []) as Room[],
        beds: (bedsRes.data ?? []) as Bed[],
      };
    },
  });

  const availableBedOptions = React.useMemo<AvailableBedOption[]>(() => {
    if (!dataQuery.data) return [];
    const { buildings, rooms, beds } = dataQuery.data;
    const buildingMap = new Map(buildings.map((b) => [b.id, b]));
    const roomMap = new Map(rooms.map((r) => [r.id, r]));

    return beds
      .filter((b) => b.status === 'available')
      .map((bed) => {
        const room = roomMap.get(bed.room_id);
        if (!room || room.is_maintenance_blocked) return null;
        const bld = buildingMap.get(room.building_id);
        return {
          bedId: bed.id,
          label: `${bld?.name ?? 'Block'} · Room ${room.room_number} · Bed ${bed.bed_label} (${formatINR(room.monthly_rent_inr)}/mo)`,
          monthlyRent: room.monthly_rent_inr,
          deposit: room.security_deposit_inr,
          branchId: room.branch_id,
        };
      })
      .filter((x): x is AvailableBedOption => Boolean(x));
  }, [dataQuery.data]);

  const handleSelectAdmitBed = (bedId: string) => {
    setSelectedBedId(bedId);
    const opt = availableBedOptions.find((o) => o.bedId === bedId);
    if (opt) {
      setRent(String(opt.monthlyRent));
      setDeposit(String(opt.deposit));
    }
  };

  const admitMutation = useMutation({
    mutationFn: async () => {
      const opt = availableBedOptions.find((o) => o.bedId === selectedBedId);
      if (!opt) throw new Error('Please select an available bed.');
      const mobile10 = normalizeIndianMobile(phone);
      if (!mobile10) {
        throw new Error('Enter a valid 10-digit Indian mobile number (e.g., 9876543210).');
      }
      const initialPassword =
        defaultPassword.trim().length >= 8 ? defaultPassword.trim() : getDefaultResidentPassword(mobile10);
      const tenantId = activeTenant!.id;

      const { data: residentId, error } = await supabase.rpc('admit_resident', {
        p_tenant_id: tenantId,
        p_branch_id: opt.branchId,
        p_bed_id: opt.bedId,
        p_full_name: fullName.trim(),
        p_phone: mobile10,
        p_email: email.trim() || null,
        p_course_or_occupation: course.trim(),
        p_institution_or_employer: institution.trim(),
        p_monthly_rent_inr: Number(rent || opt.monthlyRent),
        p_security_deposit_inr: Number(deposit || opt.deposit),
        p_guardian_name: guardianName.trim(),
        p_guardian_phone: guardianPhone.trim(),
      });
      if (error) throw error;

      if (photoFile && residentId) {
        const ext = photoFile.name.split('.').pop() || 'jpg';
        const storagePath = `${tenantId}/residents/${residentId}/photo.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('resident-files')
          .upload(storagePath, photoFile, { upsert: true });
        if (!uploadErr) {
          await supabase.from('residents').update({ photo_path: storagePath }).eq('id', residentId);
        }
      }

      const { data: inviteRes, error: inviteErr } = await supabase.functions.invoke('invite-member', {
        body: {
          tenant_id: tenantId,
          branch_id: opt.branchId,
          resident_id: residentId,
          full_name: fullName.trim(),
          phone: mobile10,
          email: email.trim() || null,
          role: 'resident',
          default_password: initialPassword,
          reset_password: true,
        },
      });
      if (inviteErr || (inviteRes as { error?: string } | null)?.error) {
        throw new Error(
          (inviteRes as { error?: string } | null)?.error ||
            inviteErr?.message ||
            'Resident admitted, but portal login setup failed. Use Reset Login on the resident row.',
        );
      }

      return {
        name: fullName.trim(),
        mobile: mobile10,
        password: (inviteRes as { default_password?: string } | null)?.default_password ?? initialPassword,
      };
    },
    onSuccess: (creds) => {
      setIssuedCreds(creds);
      setFeedback({
        type: 'success',
        text: `Resident admitted and portal login enabled for mobile ${creds.mobile}.`,
      });
      setAdmitOpen(false);
      setFullName('');
      setPhone('');
      setEmail('');
      setCourse('');
      setInstitution('');
      setGuardianName('');
      setGuardianPhone('');
      setDefaultPassword('');
      setSelectedBedId('');
      setPhotoFile(null);
      void queryClient.invalidateQueries({ queryKey: ['admin_residents'] });
      void queryClient.invalidateQueries({ queryKey: ['admin_rooms_tree'] });
      void queryClient.invalidateQueries({ queryKey: ['admin_dashboard'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Admission failed' });
    },
  });

  const provisionPortalMutation = useMutation({
    mutationFn: async (res: Resident) => {
      const mobile10 = normalizeIndianMobile(res.phone);
      if (!mobile10) {
        throw new Error('Resident does not have a valid 10-digit Indian mobile number.');
      }
      const initialPassword = getDefaultResidentPassword(mobile10);
      const { data, error } = await supabase.functions.invoke('invite-member', {
        body: {
          tenant_id: activeTenant!.id,
          branch_id: res.branch_id,
          resident_id: res.id,
          full_name: res.full_name,
          phone: mobile10,
          email: res.email || null,
          role: 'resident',
          default_password: initialPassword,
          reset_password: true,
        },
      });
      if (error || (data as { error?: string } | null)?.error) {
        throw new Error(
          (data as { error?: string } | null)?.error || error?.message || 'Unable to provision resident login.',
        );
      }
      return {
        name: res.full_name,
        mobile: mobile10,
        password: (data as { default_password?: string } | null)?.default_password ?? initialPassword,
      };
    },
    onSuccess: (creds) => {
      setIssuedCreds(creds);
      setFeedback({
        type: 'success',
        text: `Resident portal password reset to default for mobile ${creds.mobile}.`,
      });
      void queryClient.invalidateQueries({ queryKey: ['admin_residents'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Unable to provision login' });
    },
  });

  const transferMutation = useMutation({
    mutationFn: async () => {
      if (!transferTarget || !transferBedId) return;
      const { error } = await supabase.rpc('transfer_resident_bed', {
        p_tenant_id: activeTenant!.id,
        p_resident_id: transferTarget.id,
        p_new_bed_id: transferBedId,
        p_reason: transferReason.trim() || 'Room transfer',
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Resident transferred to new bed.' });
      setTransferTarget(null);
      setTransferBedId('');
      setTransferReason('');
      void queryClient.invalidateQueries({ queryKey: ['admin_residents'] });
      void queryClient.invalidateQueries({ queryKey: ['admin_rooms_tree'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Transfer failed' });
    },
  });

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      if (!checkoutTarget) return;
      const { error } = await supabase.rpc('checkout_resident', {
        p_tenant_id: activeTenant!.id,
        p_resident_id: checkoutTarget.id,
        p_checkout_date: new Date().toISOString().slice(0, 10),
        p_notes: checkoutNotes.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Resident checked out and bed released.' });
      setCheckoutTarget(null);
      setCheckoutNotes('');
      void queryClient.invalidateQueries({ queryKey: ['admin_residents'] });
      void queryClient.invalidateQueries({ queryKey: ['admin_rooms_tree'] });
      void queryClient.invalidateQueries({ queryKey: ['admin_dashboard'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Checkout failed' });
    },
  });

  const filteredResidents = React.useMemo(() => {
    const items = dataQuery.data?.residents ?? [];
    const q = searchTerm.trim().toLowerCase();
    return items.filter((r) => {
      const statusOk = statusFilter === 'all' || r.status === statusFilter;
      const searchOk =
        !q ||
        r.full_name.toLowerCase().includes(q) ||
        r.resident_code.toLowerCase().includes(q) ||
        r.phone.includes(q);
      return statusOk && searchOk;
    });
  }, [dataQuery.data?.residents, searchTerm, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredResidents.length / pageSize));
  const pagedResidents = filteredResidents.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Residents</h1>
          <p className="text-sm text-muted-foreground">
            Admit residents, assign beds, manage transfers, and process checkouts.
          </p>
        </div>
        <Button onClick={() => setAdmitOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Admit Resident
        </Button>
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      {issuedCreds ? (
        <Alert variant="info" title={`Resident Portal Login Ready — ${issuedCreds.name}`}>
          <div className="mt-1 space-y-1 text-sm">
            <p>
              <strong>Resident Portal:</strong>{' '}
              <a
                href={getPortalAppUrl('resident')}
                target="_blank"
                rel="noreferrer"
                className="font-semibold underline underline-offset-2"
              >
                {getPortalAppUrl('resident')}
              </a>
            </p>
            <p>
              <strong>Login Mobile:</strong> <code>{issuedCreds.mobile}</code> ·{' '}
              <strong>Default Password:</strong> <code>{issuedCreds.password}</code>
            </p>
            <p className="text-xs text-muted-foreground">
              The resident can sign in immediately using their mobile number and this default password, and will be prompted to set a personal password on first login.
            </p>
          </div>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Resident Directory</CardTitle>
          <CardDescription>Each resident receives a unique ID and preserves full allocation history.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <search>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Label htmlFor="resident-search" className="visually-hidden">
                  Search residents
                </Label>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  id="resident-search"
                  type="search"
                  placeholder="Search by name, resident ID, or phone..."
                  className="pl-9"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <div className="w-full sm:w-48">
                <Label htmlFor="resident-status" className="visually-hidden">
                  Filter by status
                </Label>
                <NativeSelect
                  id="resident-status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as 'all' | ResidentStatus);
                    setPage(1);
                  }}
                >
                  <option value="all">All residents</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="checked_out">Checked out</option>
                  <option value="suspended">Suspended</option>
                </NativeSelect>
              </div>
            </div>
          </search>

          {!hasBackendOrPreview ? (
            <Alert variant="warning">Connect Supabase in <code>.env.local</code> to manage residents.</Alert>
          ) : pagedResidents.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No residents found"
              description="Admit your first resident or adjust your search filters."
              action={
                <Button onClick={() => setAdmitOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Admit Resident
                </Button>
              }
            />
          ) : (
            <>
              <TableRegion label="Hostel residents table">
                <Table>
                  <TableCaption>Hostel resident profiles and active bed allocations</TableCaption>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Resident</TableHead>
                      <TableHead>Contact</TableHead>
                      <TableHead>Room / Bed</TableHead>
                      <TableHead>Monthly Rent</TableHead>
                      <TableHead>Joined</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedResidents.map((res) => {
                      const activeAlloc = (res.allocations ?? []).find((a) => a.is_active);
                      return (
                        <TableRow key={res.id}>
                          <TableCell>
                            <p className="font-semibold">{res.full_name}</p>
                            <p className="text-xs text-muted-foreground">{res.resident_code}</p>
                          </TableCell>
                          <TableCell>
                            <p>{res.phone}</p>
                            <p className="text-xs text-muted-foreground">{res.email || '—'}</p>
                          </TableCell>
                          <TableCell>
                            {activeAlloc ? (
                              <span>
                                Room {activeAlloc.room?.room_number} · Bed {activeAlloc.bed?.bed_label}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">Unassigned</span>
                            )}
                          </TableCell>
                          <TableCell>{formatINR(res.monthly_rent_inr)}</TableCell>
                          <TableCell>{formatDateIN(res.joining_date)}</TableCell>
                          <TableCell>
                            <Badge variant={res.status === 'active' ? 'success' : 'secondary'}>
                              {res.status.replace('_', ' ')}
                            </Badge>
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              {res.user_id ? 'Portal login active' : 'No portal login'}
                            </p>
                          </TableCell>
                          <TableCell className="text-right">
                            {res.status === 'active' ? (
                              <div className="inline-flex flex-wrap justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={provisionPortalMutation.isPending}
                                  onClick={() => provisionPortalMutation.mutate(res)}
                                >
                                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                  {res.user_id ? 'Reset Default Pass' : 'Enable Portal Login'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setTransferTarget(res);
                                    setTransferBedId(availableBedOptions[0]?.bedId ?? '');
                                  }}
                                >
                                  <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                  Transfer
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => setCheckoutTarget(res)}
                                >
                                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                                  Checkout
                                </Button>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">Historical</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableRegion>

              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filteredResidents.length)} of{' '}
                  {filteredResidents.length}
                </span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Admit Resident Dialog */}
      <Dialog open={admitOpen} onOpenChange={setAdmitOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Admit New Resident</DialogTitle>
            <DialogDescription>
              Allocates an available bed atomically and generates a unique resident ID.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {availableBedOptions.length === 0 ? (
              <Alert variant="warning">
                No available beds found. Create rooms/beds in Rooms &amp; Beds before admitting a resident.
              </Alert>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="admit-bed">Select Available Bed</Label>
              <NativeSelect
                id="admit-bed"
                value={selectedBedId}
                onChange={(e) => handleSelectAdmitBed(e.target.value)}
              >
                <option value="">Choose a bed...</option>
                {availableBedOptions.map((opt) => (
                  <option key={opt.bedId} value={opt.bedId}>
                    {opt.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="admit-name">Full Name</Label>
                <Input id="admit-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admit-phone">Mobile Number (Resident Login ID)</Label>
                <Input
                  id="admit-phone"
                  inputMode="numeric"
                  placeholder="10-digit mobile (e.g., 9876543210)"
                  value={phone}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setPhone(nextVal);
                    const normalized = normalizeIndianMobile(nextVal);
                    if (normalized) {
                      setDefaultPassword(getDefaultResidentPassword(normalized));
                    }
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admit-default-pass">Default Login Password (Min 8 chars)</Label>
                <Input
                  id="admit-default-pass"
                  value={defaultPassword}
                  placeholder="Auto-filled as Hostel@last4digits"
                  onChange={(e) => setDefaultPassword(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admit-email">Email (Optional, for receipts)</Label>
                <Input id="admit-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admit-course">Course / Role</Label>
                <Input id="admit-course" value={course} onChange={(e) => setCourse(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admit-inst">College / Employer</Label>
                <Input id="admit-inst" value={institution} onChange={(e) => setInstitution(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admit-rent">Monthly Rent (INR)</Label>
                <Input id="admit-rent" inputMode="decimal" value={rent} onChange={(e) => setRent(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admit-dep">Security Deposit (INR)</Label>
                <Input id="admit-dep" inputMode="decimal" value={deposit} onChange={(e) => setDeposit(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admit-gname">Guardian / Emergency Name</Label>
                <Input id="admit-gname" value={guardianName} onChange={(e) => setGuardianName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admit-gphone">Guardian Phone</Label>
                <Input
                  id="admit-gphone"
                  inputMode="numeric"
                  value={guardianPhone}
                  onChange={(e) => setGuardianPhone(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admit-photo">Profile Photo (Optional)</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="admit-photo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
                  />
                  <Upload className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </div>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdmitOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!selectedBedId || !fullName.trim() || !phone.trim() || admitMutation.isPending}
              onClick={() => admitMutation.mutate()}
            >
              {admitMutation.isPending ? 'Admitting...' : 'Admit Resident'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Transfer Bed Dialog */}
      <Dialog open={Boolean(transferTarget)} onOpenChange={(open) => !open && setTransferTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transfer {transferTarget?.full_name}</DialogTitle>
            <DialogDescription>Moves the resident atomically and releases the previous bed.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="transfer-bed">Target Available Bed</Label>
              <NativeSelect
                id="transfer-bed"
                value={transferBedId}
                onChange={(e) => setTransferBedId(e.target.value)}
              >
                <option value="">Choose new bed...</option>
                {availableBedOptions.map((opt) => (
                  <option key={opt.bedId} value={opt.bedId}>
                    {opt.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="transfer-reason">Reason</Label>
              <Input
                id="transfer-reason"
                placeholder="e.g., Upgraded to single room"
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTransferTarget(null)}>
              Cancel
            </Button>
            <Button disabled={!transferBedId || transferMutation.isPending} onClick={() => transferMutation.mutate()}>
              {transferMutation.isPending ? 'Transferring...' : 'Confirm Transfer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Checkout Dialog */}
      <Dialog open={Boolean(checkoutTarget)} onOpenChange={(open) => !open && setCheckoutTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Check out {checkoutTarget?.full_name}</DialogTitle>
            <DialogDescription>
              Releases the bed, marks the resident checked out, and preserves all historical records.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="checkout-notes">Checkout Notes</Label>
            <Input
              id="checkout-notes"
              placeholder="Room condition / keys returned"
              value={checkoutNotes}
              onChange={(e) => setCheckoutNotes(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCheckoutTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={checkoutMutation.isPending} onClick={() => checkoutMutation.mutate()}>
              {checkoutMutation.isPending ? 'Processing...' : 'Complete Checkout'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
