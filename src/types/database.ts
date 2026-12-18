export type AppRole =
  | 'platform_super_admin'
  | 'hostel_owner'
  | 'hostel_manager'
  | 'accountant'
  | 'warden'
  | 'kitchen_staff'
  | 'maintenance_staff'
  | 'resident';

export type TenantStatus = 'pending_approval' | 'active' | 'suspended' | 'archived';
export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'cancelled' | 'expired';
export type BillingCycle = 'monthly' | 'annual';
export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TicketStatus = 'open' | 'in_progress' | 'waiting_on_tenant' | 'resolved' | 'closed';
export type BedStatus = 'available' | 'occupied' | 'maintenance' | 'reserved';
export type ResidentStatus = 'active' | 'inactive' | 'checked_out' | 'suspended';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  avatar_url: string | null;
  default_tenant_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  legal_name: string | null;
  owner_name: string;
  contact_email: string;
  contact_phone: string;
  city: string;
  state: string;
  gstin: string | null;
  status: TenantStatus;
  dpdp_consent_accepted_at: string | null;
  dpdp_dpo_email: string | null;
  approved_by: string | null;
  approved_at: string | null;
  suspended_reason: string | null;
  settings: {
    currency?: string;
    timezone?: string;
    meal_cutoff_hours?: number;
    qr_attendance_enabled?: boolean;
    online_payments_enabled?: boolean;
  };
  created_at: string;
  updated_at: string;
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  description: string;
  monthly_price_inr: number;
  annual_price_inr: number;
  max_beds: number;
  max_staff: number;
  max_branches: number;
  features: Record<string, boolean>;
  is_active: boolean;
  sort_order: number;
}

export interface Subscription {
  id: string;
  tenant_id: string;
  plan_id: string;
  status: SubscriptionStatus;
  billing_cycle: BillingCycle;
  trial_ends_at: string | null;
  current_period_start: string;
  current_period_end: string;
  auto_renew: boolean;
  plan?: SubscriptionPlan;
}

export interface HostelBranch {
  id: string;
  tenant_id: string;
  name: string;
  code: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  phone: string | null;
  is_primary: boolean;
  is_active: boolean;
}

export interface UserRoleAssignment {
  id: string;
  user_id: string;
  tenant_id: string | null;
  branch_id: string | null;
  role: AppRole;
  is_active: boolean;
  created_at: string;
  tenant?: Tenant | null;
}

export interface SupportTicket {
  id: string;
  tenant_id: string;
  created_by: string;
  subject: string;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  assigned_to: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  tenant?: Pick<Tenant, 'id' | 'name' | 'slug'>;
}

export interface AuditLog {
  id: string;
  tenant_id: string | null;
  actor_user_id: string | null;
  actor_role: AppRole | null;
  action: string;
  entity_type: string;
  entity_id: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface Building {
  id: string;
  tenant_id: string;
  branch_id: string;
  name: string;
  code: string;
  total_floors: number;
  gender_policy: 'male' | 'female' | 'mixed';
  is_active: boolean;
}

export interface Floor {
  id: string;
  tenant_id: string;
  building_id: string;
  floor_number: number;
  label: string;
}

export interface Room {
  id: string;
  tenant_id: string;
  branch_id: string;
  building_id: string;
  floor_id: string;
  room_number: string;
  room_type: 'single' | 'double' | 'triple' | 'quad' | 'dormitory';
  capacity: number;
  monthly_rent_inr: number;
  security_deposit_inr: number;
  is_maintenance_blocked: boolean;
  maintenance_reason: string | null;
  building?: Pick<Building, 'id' | 'name' | 'code'>;
  floor?: Pick<Floor, 'id' | 'floor_number' | 'label'>;
  beds?: Bed[];
}

export interface Bed {
  id: string;
  tenant_id: string;
  room_id: string;
  bed_label: string;
  status: BedStatus;
  notes: string | null;
}

export interface Guardian {
  id: string;
  tenant_id: string;
  resident_id: string;
  relation: string;
  full_name: string;
  phone: string;
  email: string | null;
  address: string;
  is_emergency_contact: boolean;
}

export interface ResidentAllocation {
  id: string;
  tenant_id: string;
  resident_id: string;
  room_id: string;
  bed_id: string;
  start_date: string;
  end_date: string | null;
  is_active: boolean;
  transfer_reason: string | null;
  room?: Pick<Room, 'id' | 'room_number' | 'building_id'>;
  bed?: Pick<Bed, 'id' | 'bed_label'>;
}

export interface Resident {
  id: string;
  tenant_id: string;
  branch_id: string;
  user_id: string | null;
  resident_code: string;
  full_name: string;
  email: string | null;
  phone: string;
  date_of_birth: string | null;
  gender: 'male' | 'female' | 'other' | 'prefer_not_to_say' | null;
  photo_path: string | null;
  course_or_occupation: string;
  institution_or_employer: string;
  joining_date: string;
  checkout_date: string | null;
  monthly_rent_inr: number;
  security_deposit_inr: number;
  status: ResidentStatus;
  permanent_address: string;
  notes: string;
  created_at: string;
  guardians?: Guardian[];
  allocations?: ResidentAllocation[];
}
