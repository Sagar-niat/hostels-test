import type { AppRole } from '@shared/types/database';

export type PortalKind = 'super_admin' | 'admin' | 'resident';

export const ROLE_LABELS: Record<AppRole, string> = {
  platform_super_admin: 'Platform Super Admin',
  hostel_owner: 'Hostel Owner',
  hostel_manager: 'Hostel Manager',
  accountant: 'Accountant',
  warden: 'Warden',
  kitchen_staff: 'Kitchen Staff',
  maintenance_staff: 'Maintenance Staff',
  resident: 'Resident',
};

export const ADMIN_STAFF_ROLES: AppRole[] = [
  'hostel_owner',
  'hostel_manager',
  'accountant',
  'warden',
  'kitchen_staff',
  'maintenance_staff',
];

export const ROLE_PERMISSIONS: Record<AppRole, readonly string[]> = {
  platform_super_admin: [
    'platform.tenants.manage',
    'platform.plans.manage',
    'platform.audit.read',
  ],
  hostel_owner: [
    'tenant.settings.manage',
    'staff.manage',
    'rooms.manage',
    'residents.manage',
    'fees.manage',
    'attendance.manage',
    'mess.manage',
    'complaints.manage',
    'inventory.manage',
    'announcements.manage',
    'reports.read',
  ],
  hostel_manager: [
    'staff.manage',
    'rooms.manage',
    'residents.manage',
    'fees.manage',
    'attendance.manage',
    'mess.manage',
    'complaints.manage',
    'inventory.manage',
    'announcements.manage',
    'reports.read',
  ],
  accountant: ['fees.manage', 'inventory.manage', 'reports.read'],
  warden: ['residents.read', 'attendance.manage', 'complaints.manage', 'announcements.manage'],
  kitchen_staff: ['mess.manage'],
  maintenance_staff: ['complaints.manage', 'inventory.read'],
  resident: [
    'resident.self.read',
    'resident.attendance.self',
    'resident.mess.self',
    'resident.fees.self',
    'resident.complaints.self',
  ],
};

export function getPortalForRole(role: AppRole): PortalKind {
  if (role === 'platform_super_admin') return 'super_admin';
  if (role === 'resident') return 'resident';
  return 'admin';
}

export function getDefaultRouteForRole(role: AppRole): string {
  const portal = getPortalForRole(role);
  if (portal === 'super_admin') return '/super-admin';
  if (portal === 'resident') return '/resident';
  return '/admin';
}

export function getPortalAppUrl(portal: PortalKind): string {
  if (portal === 'resident') {
    return (import.meta.env.VITE_RESIDENT_APP_URL as string | undefined) || 'http://localhost:5174';
  }
  if (portal === 'super_admin') {
    return (import.meta.env.VITE_SUPER_ADMIN_APP_URL as string | undefined) || 'http://localhost:5175';
  }
  return (import.meta.env.VITE_ADMIN_APP_URL as string | undefined) || 'http://localhost:5173';
}

export function hasRolePermission(role: AppRole | null | undefined, permission: string): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
