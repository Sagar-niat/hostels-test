import type {
  AppRole,
  AuditLog,
  Bed,
  Building,
  Floor,
  HostelBranch,
  Profile,
  Resident,
  Room,
  SubscriptionPlan,
  SupportTicket,
  Tenant,
  UserRoleAssignment,
} from '@shared/types/database';
import type { ReportKind, TabularReport } from '@shared/lib/reports';

export const PREVIEW_TENANT_ID = '11111111-1111-4111-8111-111111111111';
export const PREVIEW_BRANCH_ID = '22222222-2222-4222-8222-222222222222';
export const PREVIEW_RESIDENT_ID = '33333333-3333-4333-8333-333333333333';

export const PREVIEW_TENANT: Tenant = {
  id: PREVIEW_TENANT_ID,
  name: 'Sunrise Student Residency',
  slug: 'sunrise-residency',
  legal_name: 'Sunrise Hospitality LLP',
  owner_name: 'Aarav Sharma',
  contact_email: 'aarav@sunriseresidency.in',
  contact_phone: '9876543210',
  city: 'Bengaluru',
  state: 'Karnataka',
  gstin: '29ABCDE1234F1Z5',
  status: 'active',
  dpdp_consent_accepted_at: '2026-12-01T09:00:00Z',
  dpdp_dpo_email: 'privacy@sunriseresidency.in',
  approved_by: 'super-admin-1',
  approved_at: '2026-12-01T10:00:00Z',
  suspended_reason: null,
  settings: {
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    meal_cutoff_hours: 2,
    qr_attendance_enabled: true,
    online_payments_enabled: true,
  },
  created_at: '2026-12-01T09:00:00Z',
  updated_at: '2026-12-18T09:00:00Z',
};

export const PREVIEW_PLANS: SubscriptionPlan[] = [
  {
    id: 'plan-starter',
    code: 'starter',
    name: 'Starter',
    description: 'Essential hostel operations for single-building hostels and PGs up to 75 beds.',
    monthly_price_inr: 1499,
    annual_price_inr: 14990,
    max_beds: 75,
    max_staff: 8,
    max_branches: 1,
    features: { qr_attendance: false, whatsapp_notifications: false, razorpay_online: true },
    is_active: true,
    sort_order: 1,
  },
  {
    id: 'plan-pro',
    code: 'professional',
    name: 'Professional',
    description: 'Full-suite automation with mess planning, QR attendance, Razorpay & WhatsApp alerts.',
    monthly_price_inr: 3499,
    annual_price_inr: 34990,
    max_beds: 300,
    max_staff: 25,
    max_branches: 3,
    features: { qr_attendance: true, whatsapp_notifications: true, razorpay_online: true },
    is_active: true,
    sort_order: 2,
  },
  {
    id: 'plan-ent',
    code: 'enterprise',
    name: 'Enterprise',
    description: 'Multi-branch hostel networks with unlimited scale, priority support, and audit exports.',
    monthly_price_inr: 7999,
    annual_price_inr: 79990,
    max_beds: 2500,
    max_staff: 150,
    max_branches: 25,
    features: { qr_attendance: true, whatsapp_notifications: true, razorpay_online: true },
    is_active: true,
    sort_order: 3,
  },
];

export const PREVIEW_ROLES: UserRoleAssignment[] = [
  {
    id: 'preview-role-admin',
    user_id: 'preview-user-owner',
    tenant_id: PREVIEW_TENANT_ID,
    branch_id: PREVIEW_BRANCH_ID,
    role: 'hostel_owner',
    is_active: true,
    created_at: '2026-12-01T09:00:00Z',
    tenant: PREVIEW_TENANT,
  },
  {
    id: 'preview-role-resident',
    user_id: 'preview-user-resident',
    tenant_id: PREVIEW_TENANT_ID,
    branch_id: PREVIEW_BRANCH_ID,
    role: 'resident',
    is_active: true,
    created_at: '2026-12-01T09:00:00Z',
    tenant: PREVIEW_TENANT,
  },
  {
    id: 'preview-role-super',
    user_id: 'preview-user-super',
    tenant_id: null,
    branch_id: null,
    role: 'platform_super_admin',
    is_active: true,
    created_at: '2026-12-01T09:00:00Z',
    tenant: null,
  },
];

export function getPreviewProfile(role: AppRole): Profile {
  if (role === 'resident') {
    return {
      id: 'preview-user-resident',
      full_name: 'Riya Patel',
      email: 'riya.patel@example.in',
      phone: '9820112233',
      avatar_url: null,
      default_tenant_id: PREVIEW_TENANT_ID,
      is_active: true,
      created_at: '2026-12-01T09:00:00Z',
      updated_at: '2026-12-18T09:00:00Z',
    };
  }
  if (role === 'platform_super_admin') {
    return {
      id: 'preview-user-super',
      full_name: 'Hostel OS Founder',
      email: 'founder@hostelos.in',
      phone: '9900011223',
      avatar_url: null,
      default_tenant_id: null,
      is_active: true,
      created_at: '2026-12-01T09:00:00Z',
      updated_at: '2026-12-18T09:00:00Z',
    };
  }
  return {
    id: 'preview-user-owner',
    full_name: 'Aarav Sharma',
    email: 'aarav@sunriseresidency.in',
    phone: '9876543210',
    avatar_url: null,
    default_tenant_id: PREVIEW_TENANT_ID,
    is_active: true,
    created_at: '2026-12-01T09:00:00Z',
    updated_at: '2026-12-18T09:00:00Z',
  };
}

export const PREVIEW_BRANCHES: HostelBranch[] = [
  {
    id: PREVIEW_BRANCH_ID,
    tenant_id: PREVIEW_TENANT_ID,
    name: 'Koramangala Main Campus',
    code: 'MAIN',
    address: '80 Feet Road, Koramangala 4th Block',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560034',
    phone: '9876543210',
    is_primary: true,
    is_active: true,
  },
];

export const PREVIEW_BUILDINGS: Building[] = [
  {
    id: 'bld-1',
    tenant_id: PREVIEW_TENANT_ID,
    branch_id: PREVIEW_BRANCH_ID,
    name: 'Block A — Scholars Wing',
    code: 'BLK-A',
    total_floors: 2,
    gender_policy: 'female',
    is_active: true,
  },
];

export const PREVIEW_FLOORS: Floor[] = [
  { id: 'flr-0', tenant_id: PREVIEW_TENANT_ID, building_id: 'bld-1', floor_number: 0, label: 'Ground Floor' },
  { id: 'flr-1', tenant_id: PREVIEW_TENANT_ID, building_id: 'bld-1', floor_number: 1, label: 'Floor 1' },
];

export const PREVIEW_ROOMS: Room[] = [
  {
    id: 'rm-101',
    tenant_id: PREVIEW_TENANT_ID,
    branch_id: PREVIEW_BRANCH_ID,
    building_id: 'bld-1',
    floor_id: 'flr-0',
    room_number: '101',
    room_type: 'double',
    capacity: 2,
    monthly_rent_inr: 9500,
    security_deposit_inr: 15000,
    is_maintenance_blocked: false,
    maintenance_reason: null,
  },
  {
    id: 'rm-102',
    tenant_id: PREVIEW_TENANT_ID,
    branch_id: PREVIEW_BRANCH_ID,
    building_id: 'bld-1',
    floor_id: 'flr-0',
    room_number: '102',
    room_type: 'single',
    capacity: 1,
    monthly_rent_inr: 13500,
    security_deposit_inr: 20000,
    is_maintenance_blocked: false,
    maintenance_reason: null,
  },
  {
    id: 'rm-201',
    tenant_id: PREVIEW_TENANT_ID,
    branch_id: PREVIEW_BRANCH_ID,
    building_id: 'bld-1',
    floor_id: 'flr-1',
    room_number: '201',
    room_type: 'triple',
    capacity: 3,
    monthly_rent_inr: 7800,
    security_deposit_inr: 12000,
    is_maintenance_blocked: false,
    maintenance_reason: null,
  },
];

export const PREVIEW_BEDS: Bed[] = [
  { id: 'bed-101-1', tenant_id: PREVIEW_TENANT_ID, room_id: 'rm-101', bed_label: 'B1', status: 'occupied', notes: null },
  { id: 'bed-101-2', tenant_id: PREVIEW_TENANT_ID, room_id: 'rm-101', bed_label: 'B2', status: 'occupied', notes: null },
  { id: 'bed-102-1', tenant_id: PREVIEW_TENANT_ID, room_id: 'rm-102', bed_label: 'B1', status: 'occupied', notes: null },
  { id: 'bed-201-1', tenant_id: PREVIEW_TENANT_ID, room_id: 'rm-201', bed_label: 'B1', status: 'available', notes: null },
  { id: 'bed-201-2', tenant_id: PREVIEW_TENANT_ID, room_id: 'rm-201', bed_label: 'B2', status: 'available', notes: null },
  { id: 'bed-201-3', tenant_id: PREVIEW_TENANT_ID, room_id: 'rm-201', bed_label: 'B3', status: 'maintenance', notes: null },
];

export const PREVIEW_RESIDENTS: Resident[] = [
  {
    id: PREVIEW_RESIDENT_ID,
    tenant_id: PREVIEW_TENANT_ID,
    branch_id: PREVIEW_BRANCH_ID,
    user_id: 'preview-user-resident',
    resident_code: 'RES-2026-0001',
    full_name: 'Riya Patel',
    email: 'riya.patel@example.in',
    phone: '9820112233',
    date_of_birth: '2004-05-14',
    gender: 'female',
    photo_path: null,
    course_or_occupation: 'B.Tech CSE',
    institution_or_employer: 'Christ University',
    joining_date: '2026-08-01',
    checkout_date: null,
    monthly_rent_inr: 9500,
    security_deposit_inr: 15000,
    status: 'active',
    permanent_address: 'Navrangpura, Ahmedabad',
    notes: '',
    created_at: '2026-08-01T10:00:00Z',
    guardians: [
      {
        id: 'g-1',
        tenant_id: PREVIEW_TENANT_ID,
        resident_id: PREVIEW_RESIDENT_ID,
        relation: 'Father',
        full_name: 'Hitesh Patel',
        phone: '9820998877',
        email: null,
        address: 'Ahmedabad',
        is_emergency_contact: true,
      },
    ],
    allocations: [
      {
        id: 'alloc-1',
        tenant_id: PREVIEW_TENANT_ID,
        resident_id: PREVIEW_RESIDENT_ID,
        room_id: 'rm-101',
        bed_id: 'bed-101-1',
        start_date: '2026-08-01',
        end_date: null,
        is_active: true,
        transfer_reason: null,
        room: { id: 'rm-101', room_number: '101', building_id: 'bld-1' },
        bed: { id: 'bed-101-1', bed_label: 'B1' },
      },
    ],
  },
  {
    id: 'res-2',
    tenant_id: PREVIEW_TENANT_ID,
    branch_id: PREVIEW_BRANCH_ID,
    user_id: null,
    resident_code: 'RES-2026-0002',
    full_name: 'Ananya Nair',
    email: 'ananya.nair@example.in',
    phone: '9845012345',
    date_of_birth: '2003-11-22',
    gender: 'female',
    photo_path: null,
    course_or_occupation: 'MBA Finance',
    institution_or_employer: 'IIM Bengaluru',
    joining_date: '2026-09-10',
    checkout_date: null,
    monthly_rent_inr: 9500,
    security_deposit_inr: 15000,
    status: 'active',
    permanent_address: 'Kochi, Kerala',
    notes: '',
    created_at: '2026-09-10T10:00:00Z',
    guardians: [],
    allocations: [
      {
        id: 'alloc-2',
        tenant_id: PREVIEW_TENANT_ID,
        resident_id: 'res-2',
        room_id: 'rm-101',
        bed_id: 'bed-101-2',
        start_date: '2026-09-10',
        end_date: null,
        is_active: true,
        transfer_reason: null,
        room: { id: 'rm-101', room_number: '101', building_id: 'bld-1' },
        bed: { id: 'bed-101-2', bed_label: 'B2' },
      },
    ],
  },
  {
    id: 'res-3',
    tenant_id: PREVIEW_TENANT_ID,
    branch_id: PREVIEW_BRANCH_ID,
    user_id: null,
    resident_code: 'RES-2026-0003',
    full_name: 'Meera Iyer',
    email: 'meera.iyer@example.in',
    phone: '9739055667',
    date_of_birth: '2002-02-19',
    gender: 'female',
    photo_path: null,
    course_or_occupation: 'Product Designer',
    institution_or_employer: 'Indiranagar Tech Park',
    joining_date: '2026-10-01',
    checkout_date: null,
    monthly_rent_inr: 13500,
    security_deposit_inr: 20000,
    status: 'active',
    permanent_address: 'Chennai, Tamil Nadu',
    notes: '',
    created_at: '2026-10-01T10:00:00Z',
    guardians: [],
    allocations: [
      {
        id: 'alloc-3',
        tenant_id: PREVIEW_TENANT_ID,
        resident_id: 'res-3',
        room_id: 'rm-102',
        bed_id: 'bed-102-1',
        start_date: '2026-10-01',
        end_date: null,
        is_active: true,
        transfer_reason: null,
        room: { id: 'rm-102', room_number: '102', building_id: 'bld-1' },
        bed: { id: 'bed-102-1', bed_label: 'B1' },
      },
    ],
  },
];

export const PREVIEW_AUDIT_LOGS: AuditLog[] = [
  {
    id: 'aud-1',
    tenant_id: PREVIEW_TENANT_ID,
    actor_user_id: 'preview-user-owner',
    actor_role: 'hostel_owner',
    action: 'resident.admitted',
    entity_type: 'residents',
    entity_id: PREVIEW_RESIDENT_ID,
    old_data: null,
    new_data: { resident_code: 'RES-2026-0001' },
    metadata: {},
    created_at: '2026-12-18T08:15:00Z',
  },
  {
    id: 'aud-2',
    tenant_id: PREVIEW_TENANT_ID,
    actor_user_id: 'preview-user-owner',
    actor_role: 'accountant',
    action: 'payment.recorded',
    entity_type: 'payments',
    entity_id: 'pay-1',
    old_data: null,
    new_data: { receipt_number: 'RCP-202612-0001', amount_inr: 13000 },
    metadata: {},
    created_at: '2026-12-18T09:30:00Z',
  },
];

export const PREVIEW_ADMIN_DASHBOARD = {
  totalActiveResidents: 3,
  occupiedBeds: 3,
  availableBeds: 2,
  totalRooms: 3,
  todayCheckIns: 1,
  todayCheckOuts: 0,
  insideCount: 2,
  outsideCount: 1,
  breakfastCount: 3,
  lunchCount: 2,
  dinnerCount: 3,
  feesCollected: 26500,
  outstandingFees: 9500,
  overdueCount: 1,
  pendingComplaints: 1,
  upcomingDeadlines: [
    { id: 'inv-2', due_date: '2026-12-05', total_amount: 13000, paid_amount: 3500, status: 'overdue' },
  ],
  audits: PREVIEW_AUDIT_LOGS,
  roomTypeBreakdown: [
    { type: 'single', capacity: 1, rooms: 1 },
    { type: 'double', capacity: 2, rooms: 1 },
    { type: 'triple', capacity: 3, rooms: 1 },
  ],
};

export const PREVIEW_FEES_DATA = {
  invoices: [
    {
      id: 'inv-1',
      invoice_number: 'INV-202612-0001',
      billing_month: '2026-12-01',
      due_date: '2026-12-05',
      total_amount: 13000,
      paid_amount: 13000,
      late_fee_inr: 0,
      status: 'paid' as const,
      resident: { id: PREVIEW_RESIDENT_ID, full_name: 'Riya Patel', resident_code: 'RES-2026-0001', security_deposit_inr: 15000 },
    },
    {
      id: 'inv-2',
      invoice_number: 'INV-202612-0002',
      billing_month: '2026-12-01',
      due_date: '2026-12-05',
      total_amount: 13000,
      paid_amount: 3500,
      late_fee_inr: 250,
      status: 'overdue' as const,
      resident: { id: 'res-2', full_name: 'Ananya Nair', resident_code: 'RES-2026-0002', security_deposit_inr: 15000 },
    },
    {
      id: 'inv-3',
      invoice_number: 'INV-202612-0003',
      billing_month: '2026-12-01',
      due_date: '2026-12-20',
      total_amount: 17000,
      paid_amount: 10000,
      late_fee_inr: 0,
      status: 'partial' as const,
      resident: { id: 'res-3', full_name: 'Meera Iyer', resident_code: 'RES-2026-0003', security_deposit_inr: 20000 },
    },
  ],
  payments: [
    {
      id: 'pay-1',
      invoice_id: 'inv-1',
      amount_inr: 13000,
      payment_method: 'upi',
      status: 'verified',
      receipt_number: 'RCP-202612-0001',
      reference_note: 'UPI Ref 634912008812',
      paid_at: '2026-12-04T11:20:00Z',
      resident: { full_name: 'Riya Patel', resident_code: 'RES-2026-0001' },
      invoice: { invoice_number: 'INV-202612-0001' },
    },
    {
      id: 'pay-2',
      invoice_id: 'inv-3',
      amount_inr: 10000,
      payment_method: 'bank_transfer',
      status: 'verified',
      receipt_number: 'RCP-202612-0002',
      reference_note: 'NEFT Partial Payment',
      paid_at: '2026-12-06T15:10:00Z',
      resident: { full_name: 'Meera Iyer', resident_code: 'RES-2026-0003' },
      invoice: { invoice_number: 'INV-202612-0003' },
    },
  ],
  structures: [],
  reminderPolicy: {
    days_before_due: 3,
    overdue_repeat_days: 3,
    template_upcoming: 'Reminder: Your hostel fee of {{amount}} is due on {{due_date}}.',
  },
};

export const PREVIEW_ATTENDANCE_DATA = {
  residents: PREVIEW_RESIDENTS,
  events: [
    {
      id: 'att-1',
      resident_id: PREVIEW_RESIDENT_ID,
      event_type: 'check_in' as const,
      effective_presence: 'inside' as const,
      verification_method: 'qr_scan' as const,
      recorded_at: new Date().toISOString(),
      is_late_return: false,
      is_overnight_absence: false,
      remarks: 'Verified at main gate',
      resident: { full_name: 'Riya Patel', resident_code: 'RES-2026-0001' },
    },
    {
      id: 'att-2',
      resident_id: 'res-2',
      event_type: 'check_out' as const,
      effective_presence: 'outside' as const,
      verification_method: 'staff_manual' as const,
      recorded_at: new Date().toISOString(),
      is_late_return: false,
      is_overnight_absence: false,
      remarks: 'Approved library outpass',
      resident: { full_name: 'Ananya Nair', resident_code: 'RES-2026-0002' },
    },
    {
      id: 'att-3',
      resident_id: 'res-3',
      event_type: 'check_in' as const,
      effective_presence: 'inside' as const,
      verification_method: 'staff_manual' as const,
      recorded_at: new Date().toISOString(),
      is_late_return: false,
      is_overnight_absence: false,
      remarks: '',
      resident: { full_name: 'Meera Iyer', resident_code: 'RES-2026-0003' },
    },
  ],
  leaves: [
    {
      id: 'lv-1',
      resident_id: 'res-2',
      request_type: 'outpass' as const,
      departure_at: '2026-12-18T14:00:00Z',
      expected_return_at: '2026-12-18T20:30:00Z',
      destination: 'Central Library',
      reason: 'Exam preparation',
      status: 'approved' as const,
      resident: { full_name: 'Ananya Nair', resident_code: 'RES-2026-0002' },
    },
    {
      id: 'lv-2',
      resident_id: PREVIEW_RESIDENT_ID,
      request_type: 'leave' as const,
      departure_at: '2026-12-20T09:00:00Z',
      expected_return_at: '2026-12-22T18:00:00Z',
      destination: 'Ahmedabad (Home)',
      reason: 'Weekend family visit',
      status: 'pending' as const,
      resident: { full_name: 'Riya Patel', resident_code: 'RES-2026-0001' },
    },
  ],
};

export function getPreviewMessData(dateIso: string) {
  return {
    availability: [
      { meal_type: 'breakfast', will_attend: true },
      { meal_type: 'breakfast', will_attend: true },
      { meal_type: 'breakfast', will_attend: true },
      { meal_type: 'lunch', will_attend: true },
      { meal_type: 'lunch', will_attend: true },
      { meal_type: 'lunch', will_attend: false },
      { meal_type: 'snacks', will_attend: true },
      { meal_type: 'dinner', will_attend: true },
      { meal_type: 'dinner', will_attend: true },
      { meal_type: 'dinner', will_attend: true },
    ],
    consumption: [
      { meal_type: 'breakfast', plates_consumed: 3 },
      { meal_type: 'lunch', plates_consumed: 2 },
    ],
    menus: [
      { id: 'm-1', menu_date: dateIso, meal_type: 'breakfast', items_summary: 'Masala Dosa, Sambar, Chutney, Filter Coffee', is_holiday: false, holiday_note: '' },
      { id: 'm-2', menu_date: dateIso, meal_type: 'lunch', items_summary: 'Phulka, Jeera Rice, Dal Tadka, Paneer Butter Masala, Curd', is_holiday: false, holiday_note: '' },
      { id: 'm-3', menu_date: dateIso, meal_type: 'snacks', items_summary: 'Veg Cutlet & Masala Chai', is_holiday: false, holiday_note: '' },
      { id: 'm-4', menu_date: dateIso, meal_type: 'dinner', items_summary: 'Chapati, Veg Pulao, Rajma Curry, Gulab Jamun', is_holiday: false, holiday_note: '' },
    ],
    preferences: [{ diet_type: 'veg' }, { diet_type: 'veg' }, { diet_type: 'eggitarian' }],
  };
}

export const PREVIEW_COMPLAINTS_DATA = {
  complaints: [
    {
      id: 'cmp-1',
      category: 'wifi',
      title: 'Floor 1 Wi-Fi router dropping signal',
      description: 'Connection drops intermittently near Room 101 after 9 PM.',
      priority: 'high' as const,
      status: 'in_progress' as const,
      assigned_to_staff_id: 'st-1',
      resolved_at: null,
      created_at: '2026-12-17T18:30:00Z',
      resident: { full_name: 'Riya Patel', resident_code: 'RES-2026-0001' },
      staff: { id: 'st-1', full_name: 'Ramesh Kumar' },
    },
    {
      id: 'cmp-2',
      category: 'water',
      title: 'Geyser thermostat check in Room 201',
      description: 'Hot water takes longer than usual in the morning.',
      priority: 'medium' as const,
      status: 'resolved' as const,
      assigned_to_staff_id: 'st-1',
      resolved_at: '2026-12-18T08:00:00Z',
      created_at: '2026-12-16T07:20:00Z',
      resident: { full_name: 'Meera Iyer', resident_code: 'RES-2026-0003' },
      staff: { id: 'st-1', full_name: 'Ramesh Kumar' },
    },
  ],
  staff: [
    { id: 'st-1', full_name: 'Ramesh Kumar', department: 'maintenance' },
    { id: 'st-2', full_name: 'Kavita Menon', department: 'warden' },
  ],
};

export const PREVIEW_STAFF_COMMS_DATA = {
  staff: [
    {
      id: 'st-2',
      full_name: 'Kavita Menon',
      email: 'kavita@sunriseresidency.in',
      phone: '9845112200',
      designation: 'Chief Warden',
      department: 'warden',
      role: 'warden',
      duty_schedule: { shift: 'Morning & Evening (07:00-21:00)' },
      is_active: true,
    },
    {
      id: 'st-1',
      full_name: 'Ramesh Kumar',
      email: 'ramesh@sunriseresidency.in',
      phone: '9845112299',
      designation: 'Facility Technician',
      department: 'maintenance',
      role: 'maintenance_staff',
      duty_schedule: { shift: 'Day (09:00-18:00)' },
      is_active: true,
    },
  ],
  branches: PREVIEW_BRANCHES,
  announcements: [
    {
      id: 'ann-1',
      title: 'Winter Mess Timings Updated',
      body: 'Dinner service is open from 7:45 PM to 9:45 PM effective Monday. Please confirm meal choices before 5:45 PM.',
      category: 'menu',
      published_at: '2026-12-18T09:00:00Z',
    },
  ],
  deliveryLogs: [
    { id: 'dl-1', channel: 'in_app', provider_name: 'postgres', status: 'sent', created_at: '2026-12-18T09:01:00Z' },
    { id: 'dl-2', channel: 'email', provider_name: 'resend', status: 'awaiting_credentials', created_at: '2026-12-18T09:01:00Z' },
  ],
};

export const PREVIEW_INVENTORY_DATA = {
  items: [
    { id: 'inv-item-1', name: 'Sona Masoori Rice', category: 'food', unit: 'kg', current_stock: 85, low_stock_threshold: 25, unit_cost_inr: 62 },
    { id: 'inv-item-2', name: 'Floor Disinfectant Liquid', category: 'cleaning', unit: 'liters', current_stock: 4, low_stock_threshold: 10, unit_cost_inr: 145 },
    { id: 'inv-item-3', name: '12W LED Bulbs', category: 'electrical', unit: 'pcs', current_stock: 18, low_stock_threshold: 5, unit_cost_inr: 110 },
  ],
  expenses: [
    { id: 'exp-1', expense_date: '2026-12-15', category: 'Groceries & Kitchen', description: 'Weekly vegetables & dairy supply', amount_inr: 14200 },
    { id: 'exp-2', expense_date: '2026-12-12', category: 'Utilities', description: 'BESCOM Electricity Bill', amount_inr: 18500 },
  ],
  branches: PREVIEW_BRANCHES,
};

export function getPreviewReport(kind: ReportKind): TabularReport {
  switch (kind) {
    case 'residents':
      return {
        title: 'Resident Directory Report',
        columns: ['Code', 'Name', 'Phone', 'Status', 'Monthly Rent'],
        rows: PREVIEW_RESIDENTS.map((r) => [r.resident_code, r.full_name, r.phone, r.status, r.monthly_rent_inr]),
      };
    case 'occupancy':
      return {
        title: 'Room Occupancy Report',
        columns: ['Room', 'Type', 'Capacity', 'Occupied', 'Available'],
        rows: [
          ['101', 'double', 2, 2, 0],
          ['102', 'single', 1, 1, 0],
          ['201', 'triple', 3, 0, 2],
        ],
      };
    case 'outstanding':
      return {
        title: 'Outstanding Payment Report',
        columns: ['Invoice', 'Resident', 'Balance (INR)', 'Status'],
        rows: [
          ['INV-202612-0002', 'Ananya Nair', 9500, 'overdue'],
          ['INV-202612-0003', 'Meera Iyer', 7000, 'partial'],
        ],
      };
    default:
      return {
        title: 'Fee Collection Report',
        columns: ['Receipt', 'Resident', 'Method', 'Amount (INR)'],
        rows: [
          ['RCP-202612-0001', 'Riya Patel', 'upi', 13000],
          ['RCP-202612-0002', 'Meera Iyer', 'bank_transfer', 10000],
        ],
      };
  }
}

export const PREVIEW_SUPER_ADMIN_OVERVIEW = {
  totalTenants: 2,
  activeTenants: 1,
  pendingApprovals: 1,
  activeSubscriptions: 2,
  openTickets: 1,
  failedDeliveries: 0,
  usageRows: [
    {
      tenant_id: PREVIEW_TENANT_ID,
      tenant_name: 'Sunrise Student Residency',
      plan_name: 'Professional',
      beds_used: 6,
      max_beds: 300,
      staff_used: 2,
      max_staff: 25,
      branches_used: 1,
      max_branches: 3,
      active_residents: 3,
    },
    {
      tenant_id: 'tenant-pending-1',
      tenant_name: 'Greenfield PG & Hostel',
      plan_name: 'Starter',
      beds_used: 0,
      max_beds: 75,
      staff_used: 0,
      max_staff: 8,
      branches_used: 1,
      max_branches: 1,
      active_residents: 0,
    },
  ],
  recentTenants: [
    PREVIEW_TENANT,
    {
      id: 'tenant-pending-1',
      name: 'Greenfield PG & Hostel',
      status: 'pending_approval' as const,
      city: 'Pune',
      state: 'Maharashtra',
      created_at: '2026-12-17T12:00:00Z',
    },
  ],
  auditLogs: PREVIEW_AUDIT_LOGS,
};

export const PREVIEW_SUPER_ADMIN_TENANTS: Tenant[] = [
  PREVIEW_TENANT,
  {
    ...PREVIEW_TENANT,
    id: 'tenant-pending-1',
    name: 'Greenfield PG & Hostel',
    slug: 'greenfield-pg',
    owner_name: 'Vikram Joshi',
    contact_email: 'vikram@greenfieldpg.in',
    contact_phone: '9822011223',
    city: 'Pune',
    state: 'Maharashtra',
    status: 'pending_approval',
    approved_by: null,
    approved_at: null,
    created_at: '2026-12-17T12:00:00Z',
  },
];

export const PREVIEW_SUPER_ADMIN_SUPPORT: { tickets: SupportTicket[]; auditLogs: AuditLog[] } = {
  tickets: [
    {
      id: 'tkt-1',
      tenant_id: PREVIEW_TENANT_ID,
      created_by: 'preview-user-owner',
      subject: 'Enable custom WhatsApp sender header',
      description: 'Need guidance on linking our verified Meta WhatsApp Business number.',
      priority: 'medium',
      status: 'open',
      assigned_to: null,
      resolved_at: null,
      created_at: '2026-12-18T07:30:00Z',
      updated_at: '2026-12-18T07:30:00Z',
      tenant: { id: PREVIEW_TENANT_ID, name: 'Sunrise Student Residency', slug: 'sunrise-residency' },
    },
  ],
  auditLogs: PREVIEW_AUDIT_LOGS,
};
