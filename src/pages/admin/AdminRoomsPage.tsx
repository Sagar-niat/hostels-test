import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BedDouble, Building2, Plus, Wrench } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  PREVIEW_BEDS,
  PREVIEW_BRANCHES,
  PREVIEW_BUILDINGS,
  PREVIEW_FLOORS,
  PREVIEW_RESIDENTS,
  PREVIEW_ROOMS,
} from '@/lib/previewData';
import { cn, formatINR } from '@/lib/utils';
import type { Bed, Building, Floor, HostelBranch, ResidentAllocation, Room } from '@/types/database';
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

export function AdminRoomsPage() {
  const { activeTenant, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'destructive'; text: string } | null>(null);

  // Building dialog state
  const [buildingOpen, setBuildingOpen] = React.useState(false);
  const [bName, setBName] = React.useState('');
  const [bCode, setBCode] = React.useState('');
  const [bFloors, setBFloors] = React.useState('3');
  const [bGender, setBGender] = React.useState<'male' | 'female' | 'mixed'>('mixed');
  const [bBranchId, setBBranchId] = React.useState('');

  // Room dialog state
  const [roomOpen, setRoomOpen] = React.useState(false);
  const [rBuildingId, setRBuildingId] = React.useState('');
  const [rFloorId, setRFloorId] = React.useState('');
  const [rNumber, setRNumber] = React.useState('');
  const [rType, setRType] = React.useState<'single' | 'double' | 'triple' | 'quad' | 'dormitory'>('double');
  const [rCapacity, setRCapacity] = React.useState('2');
  const [rRent, setRRent] = React.useState('7500');
  const [rDeposit, setRDeposit] = React.useState('10000');

  // Room detail / residents modal
  const [selectedRoom, setSelectedRoom] = React.useState<Room | null>(null);

  const roomsQuery = useQuery({
    queryKey: ['admin_rooms_tree', activeTenant?.id, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id),
    queryFn: async () => {
      if (isPreviewMode) {
        return {
          branches: PREVIEW_BRANCHES,
          buildings: PREVIEW_BUILDINGS,
          floors: PREVIEW_FLOORS,
          rooms: PREVIEW_ROOMS,
          beds: PREVIEW_BEDS,
          allocations: PREVIEW_RESIDENTS.map((r) => ({
            ...(r.allocations![0]),
            resident: { id: r.id, full_name: r.full_name, resident_code: r.resident_code, phone: r.phone },
          })),
        };
      }
      const tenantId = activeTenant!.id;
      const [branchesRes, buildingsRes, floorsRes, roomsRes, bedsRes, allocRes] = await Promise.all([
        supabase.from('hostel_branches').select('*').eq('tenant_id', tenantId).eq('is_active', true),
        supabase.from('buildings').select('*').eq('tenant_id', tenantId).order('name'),
        supabase.from('floors').select('*').eq('tenant_id', tenantId).order('floor_number'),
        supabase.from('rooms').select('*').eq('tenant_id', tenantId).order('room_number'),
        supabase.from('beds').select('*').eq('tenant_id', tenantId).order('bed_label'),
        supabase
          .from('resident_allocations')
          .select('id, room_id, bed_id, resident:residents(id, full_name, resident_code, phone)')
          .eq('tenant_id', tenantId)
          .eq('is_active', true),
      ]);

      if (branchesRes.error) throw branchesRes.error;
      if (buildingsRes.error) throw buildingsRes.error;
      if (floorsRes.error) throw floorsRes.error;
      if (roomsRes.error) throw roomsRes.error;
      if (bedsRes.error) throw bedsRes.error;
      if (allocRes.error) throw allocRes.error;

      return {
        branches: (branchesRes.data ?? []) as HostelBranch[],
        buildings: (buildingsRes.data ?? []) as Building[],
        floors: (floorsRes.data ?? []) as Floor[],
        rooms: (roomsRes.data ?? []) as Room[],
        beds: (bedsRes.data ?? []) as Bed[],
        allocations: (allocRes.data ?? []) as unknown as (ResidentAllocation & {
          resident?: { id: string; full_name: string; resident_code: string; phone: string };
        })[],
      };
    },
  });

  React.useEffect(() => {
    const branches = roomsQuery.data?.branches ?? [];
    if (branches.length > 0 && !bBranchId) {
      setBBranchId(branches[0].id);
    }
    const buildings = roomsQuery.data?.buildings ?? [];
    if (buildings.length > 0 && !rBuildingId) {
      setRBuildingId(buildings[0].id);
    }
  }, [roomsQuery.data, bBranchId, rBuildingId]);

  const buildingFloors = React.useMemo(() => {
    return (roomsQuery.data?.floors ?? []).filter((f) => f.building_id === rBuildingId);
  }, [roomsQuery.data?.floors, rBuildingId]);

  React.useEffect(() => {
    if (buildingFloors.length > 0 && !buildingFloors.some((f) => f.id === rFloorId)) {
      setRFloorId(buildingFloors[0].id);
    }
  }, [buildingFloors, rFloorId]);

  const createBuildingMutation = useMutation({
    mutationFn: async () => {
      const tenantId = activeTenant!.id;
      const floorCount = Math.max(1, Math.min(20, Number(bFloors) || 1));
      const { data: bData, error: bErr } = await supabase
        .from('buildings')
        .insert({
          tenant_id: tenantId,
          branch_id: bBranchId,
          name: bName.trim(),
          code: bCode.trim().toUpperCase(),
          total_floors: floorCount,
          gender_policy: bGender,
        })
        .select()
        .single();
      if (bErr) throw bErr;

      const floorRows = Array.from({ length: floorCount }).map((_, idx) => ({
        tenant_id: tenantId,
        building_id: (bData as Building).id,
        floor_number: idx,
        label: idx === 0 ? 'Ground Floor' : `Floor ${idx}`,
      }));
      const { error: fErr } = await supabase.from('floors').insert(floorRows);
      if (fErr) throw fErr;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Building and floors created.' });
      setBuildingOpen(false);
      setBName('');
      setBCode('');
      void queryClient.invalidateQueries({ queryKey: ['admin_rooms_tree'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Failed to create building' });
    },
  });

  const createRoomMutation = useMutation({
    mutationFn: async () => {
      const building = (roomsQuery.data?.buildings ?? []).find((b) => b.id === rBuildingId);
      if (!building) throw new Error('Select a building first.');
      const { error } = await supabase.rpc('create_room_with_beds', {
        p_tenant_id: activeTenant!.id,
        p_branch_id: building.branch_id,
        p_building_id: rBuildingId,
        p_floor_id: rFloorId,
        p_room_number: rNumber.trim(),
        p_room_type: rType,
        p_capacity: Number(rCapacity),
        p_monthly_rent_inr: Number(rRent),
        p_security_deposit_inr: Number(rDeposit),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Room and beds created.' });
      setRoomOpen(false);
      setRNumber('');
      void queryClient.invalidateQueries({ queryKey: ['admin_rooms_tree'] });
      void queryClient.invalidateQueries({ queryKey: ['admin_dashboard'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Failed to create room' });
    },
  });

  const toggleMaintenanceMutation = useMutation({
    mutationFn: async ({ room, block }: { room: Room; block: boolean }) => {
      const { error } = await supabase
        .from('rooms')
        .update({
          is_maintenance_blocked: block,
          maintenance_reason: block ? 'Blocked for maintenance' : null,
        })
        .eq('id', room.id);
      if (error) throw error;
    },
    onSuccess: () => {
      setSelectedRoom(null);
      void queryClient.invalidateQueries({ queryKey: ['admin_rooms_tree'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Failed to update room' });
    },
  });

  const data = roomsQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Rooms &amp; Beds</h1>
          <p className="text-sm text-muted-foreground">
            Manage buildings, floors, bed capacity, pricing, and maintenance blocks.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setBuildingOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Building
          </Button>
          <Button disabled={(data?.buildings ?? []).length === 0} onClick={() => setRoomOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Room
          </Button>
        </div>
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      {!hasBackendOrPreview ? (
        <Alert variant="warning">Connect Supabase in <code>.env.local</code> to manage rooms and beds.</Alert>
      ) : (data?.buildings ?? []).length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No buildings configured yet"
          description="Create your first hostel building and floors to start adding rooms and beds."
          action={
            <Button onClick={() => setBuildingOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create First Building
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {data!.buildings.map((building) => {
            const floors = data!.floors.filter((f) => f.building_id === building.id);
            const buildingRooms = data!.rooms.filter((r) => r.building_id === building.id);

            return (
              <Card key={building.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle>
                        {building.name} ({building.code})
                      </CardTitle>
                      <CardDescription>
                        Policy: {building.gender_policy} · {buildingRooms.length} rooms
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-5">
                  {buildingRooms.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No rooms added to this building yet.</p>
                  ) : (
                    floors.map((floor) => {
                      const floorRooms = buildingRooms.filter((r) => r.floor_id === floor.id);
                      if (floorRooms.length === 0) return null;

                      return (
                        <div key={floor.id} className="space-y-2.5">
                          <h3 className="text-sm font-semibold text-muted-foreground">{floor.label}</h3>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                            {floorRooms.map((room) => {
                              const roomBeds = data!.beds.filter((b) => b.room_id === room.id);
                              const occupied = roomBeds.filter((b) => b.status === 'occupied').length;
                              return (
                                <button
                                  key={room.id}
                                  type="button"
                                  onClick={() => setSelectedRoom(room)}
                                  className={cn(
                                    'flex flex-col items-start gap-2 rounded-lg border p-3.5 text-left transition-colors hover:border-primary/60',
                                    room.is_maintenance_blocked ? 'border-amber-300 bg-amber-50/60' : 'border-border bg-card',
                                  )}
                                >
                                  <div className="flex w-full items-center justify-between">
                                    <span className="font-semibold">Room {room.room_number}</span>
                                    <Badge variant={room.is_maintenance_blocked ? 'warning' : 'secondary'}>
                                      {room.is_maintenance_blocked ? 'Blocked' : `${occupied}/${roomBeds.length} occupied`}
                                    </Badge>
                                  </div>
                                  <p className="text-xs text-muted-foreground">
                                    {room.room_type} · {formatINR(room.monthly_rent_inr)}/mo
                                  </p>
                                  <div className="flex flex-wrap gap-1.5 pt-1">
                                    {roomBeds.map((bed) => (
                                      <span
                                        key={bed.id}
                                        className={cn(
                                          'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium',
                                          bed.status === 'occupied'
                                            ? 'bg-slate-900 text-white'
                                            : bed.status === 'available'
                                              ? 'bg-emerald-100 text-emerald-900'
                                              : 'bg-amber-100 text-amber-900',
                                        )}
                                      >
                                        <BedDouble className="h-3 w-3" aria-hidden="true" />
                                        {bed.bed_label}
                                      </span>
                                    ))}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add Building Dialog */}
      <Dialog open={buildingOpen} onOpenChange={setBuildingOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Building</DialogTitle>
            <DialogDescription>Creates a building and generates its floor directory.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="b-branch">Branch</Label>
              <NativeSelect id="b-branch" value={bBranchId} onChange={(e) => setBBranchId(e.target.value)}>
                {(data?.branches ?? []).map((br) => (
                  <option key={br.id} value={br.id}>
                    {br.name} ({br.code})
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="b-name">Building Name</Label>
                <Input id="b-name" placeholder="Block A" value={bName} onChange={(e) => setBName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="b-code">Code</Label>
                <Input id="b-code" placeholder="BLK-A" value={bCode} onChange={(e) => setBCode(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="b-floors">Total Floors</Label>
                <Input id="b-floors" inputMode="numeric" value={bFloors} onChange={(e) => setBFloors(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="b-gender">Occupancy Policy</Label>
                <NativeSelect
                  id="b-gender"
                  value={bGender}
                  onChange={(e) => setBGender(e.target.value as 'male' | 'female' | 'mixed')}
                >
                  <option value="mixed">Mixed</option>
                  <option value="male">Boys / Men</option>
                  <option value="female">Girls / Women</option>
                </NativeSelect>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBuildingOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!bName.trim() || !bCode.trim() || createBuildingMutation.isPending}
              onClick={() => createBuildingMutation.mutate()}
            >
              {createBuildingMutation.isPending ? 'Creating...' : 'Create Building'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Room Dialog */}
      <Dialog open={roomOpen} onOpenChange={setRoomOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Room &amp; Beds</DialogTitle>
            <DialogDescription>Automatically creates the configured number of beds and checks plan quota.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="r-building">Building</Label>
                <NativeSelect id="r-building" value={rBuildingId} onChange={(e) => setRBuildingId(e.target.value)}>
                  {(data?.buildings ?? []).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="r-floor">Floor</Label>
                <NativeSelect id="r-floor" value={rFloorId} onChange={(e) => setRFloorId(e.target.value)}>
                  {buildingFloors.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="r-num">Room Number</Label>
                <Input id="r-num" placeholder="101" value={rNumber} onChange={(e) => setRNumber(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="r-type">Type</Label>
                <NativeSelect
                  id="r-type"
                  value={rType}
                  onChange={(e) => setRType(e.target.value as typeof rType)}
                >
                  <option value="single">Single</option>
                  <option value="double">Double</option>
                  <option value="triple">Triple</option>
                  <option value="quad">Quad</option>
                  <option value="dormitory">Dormitory</option>
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="r-cap">Beds</Label>
                <Input id="r-cap" inputMode="numeric" value={rCapacity} onChange={(e) => setRCapacity(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="r-rent">Monthly Rent (INR)</Label>
                <Input id="r-rent" inputMode="decimal" value={rRent} onChange={(e) => setRRent(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="r-dep">Security Deposit (INR)</Label>
                <Input id="r-dep" inputMode="decimal" value={rDeposit} onChange={(e) => setRDeposit(e.target.value)} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRoomOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!rNumber.trim() || !rFloorId || createRoomMutation.isPending}
              onClick={() => createRoomMutation.mutate()}
            >
              {createRoomMutation.isPending ? 'Saving...' : 'Create Room'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Room Detail & Occupants Dialog */}
      <Dialog open={Boolean(selectedRoom)} onOpenChange={(open) => !open && setSelectedRoom(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Room {selectedRoom?.room_number}</DialogTitle>
            <DialogDescription>
              {selectedRoom?.room_type} · {formatINR(selectedRoom?.monthly_rent_inr ?? 0)}/mo
            </DialogDescription>
          </DialogHeader>
          {selectedRoom ? (
            <div className="space-y-4">
              <div>
                <h4 className="mb-2 text-sm font-semibold">Beds &amp; Current Residents</h4>
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {(data?.beds ?? [])
                    .filter((b) => b.room_id === selectedRoom.id)
                    .map((bed) => {
                      const alloc = (data?.allocations ?? []).find((a) => a.bed_id === bed.id);
                      return (
                        <li key={bed.id} className="flex items-center justify-between px-3 py-2.5 text-sm">
                          <div>
                            <span className="font-medium">Bed {bed.bed_label}</span>
                            {alloc?.resident ? (
                              <p className="text-xs text-muted-foreground">
                                {alloc.resident.full_name} ({alloc.resident.resident_code})
                              </p>
                            ) : (
                              <p className="text-xs text-muted-foreground">Vacant</p>
                            )}
                          </div>
                          <Badge variant={bed.status === 'occupied' ? 'default' : 'success'}>{bed.status}</Badge>
                        </li>
                      );
                    })}
                </ul>
              </div>
              <Button
                variant={selectedRoom.is_maintenance_blocked ? 'default' : 'outline'}
                className="w-full"
                disabled={toggleMaintenanceMutation.isPending}
                onClick={() =>
                  toggleMaintenanceMutation.mutate({
                    room: selectedRoom,
                    block: !selectedRoom.is_maintenance_blocked,
                  })
                }
              >
                <Wrench className="h-4 w-4" aria-hidden="true" />
                {selectedRoom.is_maintenance_blocked ? 'Remove Maintenance Block' : 'Block Room for Maintenance'}
              </Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
