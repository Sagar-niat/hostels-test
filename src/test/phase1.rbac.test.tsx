import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getDefaultRouteForRole, getPortalForRole, hasRolePermission } from '@shared/lib/rbac';
import { getDefaultResidentPassword, normalizeIndianMobile, residentMobileToAuthEmail } from '@shared/lib/residentAuth';
import { ChangeDefaultPasswordGate } from '@shared/auth/ChangeDefaultPasswordGate';
import { SignInPage } from '@shared/auth/SignInPage';
import { ProtectedPortalRoute } from '@shared/auth/ProtectedPortalRoute';
import type { AppRole, Tenant, UserRoleAssignment } from '@shared/types/database';

const mockUseAuth = vi.fn();

vi.mock('@shared/contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

function makeAuthState(overrides: Partial<ReturnType<typeof mockUseAuth>> = {}) {
  return {
    session: null,
    user: null,
    profile: null,
    roles: [],
    activeRole: null,
    activeTenant: null,
    isLoading: false,
    isPreviewMode: false,
    authError: null,
    setActiveRoleId: vi.fn(),
    enterPreviewMode: vi.fn(),
    hasPermission: vi.fn(() => false),
    hasAnyRole: vi.fn(() => false),
    refreshAuth: vi.fn(),
    signOut: vi.fn(),
    ...overrides,
  };
}

describe('Phase 1 — RBAC & Portal Isolation', () => {
  beforeEach(() => {
    mockUseAuth.mockReset();
  });

  it('maps all 8 SaaS roles to the correct portal and default routes', () => {
    expect(getPortalForRole('platform_super_admin')).toBe('super_admin');
    expect(getDefaultRouteForRole('platform_super_admin')).toBe('/super-admin');

    expect(getPortalForRole('resident')).toBe('resident');
    expect(getDefaultRouteForRole('resident')).toBe('/resident');

    const staffRoles: AppRole[] = [
      'hostel_owner',
      'hostel_manager',
      'accountant',
      'warden',
      'kitchen_staff',
      'maintenance_staff',
    ];
    for (const role of staffRoles) {
      expect(getPortalForRole(role)).toBe('admin');
      expect(getDefaultRouteForRole(role)).toBe('/admin');
    }
  });

  it('enforces granular role permissions without leaking privileged capabilities', () => {
    expect(hasRolePermission('platform_super_admin', 'platform.tenants.manage')).toBe(true);
    expect(hasRolePermission('hostel_owner', 'platform.tenants.manage')).toBe(false);

    expect(hasRolePermission('accountant', 'fees.manage')).toBe(true);
    expect(hasRolePermission('accountant', 'residents.manage')).toBe(false);

    expect(hasRolePermission('warden', 'attendance.manage')).toBe(true);
    expect(hasRolePermission('warden', 'fees.manage')).toBe(false);

    expect(hasRolePermission('kitchen_staff', 'mess.manage')).toBe(true);
    expect(hasRolePermission('kitchen_staff', 'staff.manage')).toBe(false);

    expect(hasRolePermission('resident', 'resident.mess.self')).toBe(true);
    expect(hasRolePermission('resident', 'rooms.manage')).toBe(false);
  });

  it('redirects unauthenticated users to /login', () => {
    mockUseAuth.mockReturnValue(makeAuthState({ user: null }));

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/login" element={<div>Login View</div>} />
          <Route element={<ProtectedPortalRoute portal="admin" />}>
            <Route path="/" element={<div>Admin View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Login View')).toBeInTheDocument();
  });

  it('blocks a resident role from accessing the admin portal', () => {
    const tenant: Tenant = {
      id: 't-1',
      name: 'Sunrise Hostel',
      slug: 'sunrise-hostel',
      legal_name: null,
      owner_name: 'Aarav Sharma',
      contact_email: 'owner@sunrise.in',
      contact_phone: '9876543210',
      city: 'Bengaluru',
      state: 'Karnataka',
      gstin: null,
      status: 'active',
      dpdp_consent_accepted_at: '2026-01-01T00:00:00Z',
      dpdp_dpo_email: 'owner@sunrise.in',
      approved_by: 'sa-1',
      approved_at: '2026-01-01T00:00:00Z',
      suspended_reason: null,
      settings: {},
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };
    const role: UserRoleAssignment = {
      id: 'r-1',
      user_id: 'u-1',
      tenant_id: 't-1',
      branch_id: null,
      role: 'resident',
      is_active: true,
      created_at: '2026-01-01T00:00:00Z',
      tenant,
    };

    mockUseAuth.mockReturnValue(
      makeAuthState({
        user: { id: 'u-1' } as never,
        roles: [role],
        activeRole: role,
        activeTenant: tenant,
      }),
    );

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/unauthorized" element={<div>Unauthorized View</div>} />
          <Route element={<ProtectedPortalRoute portal="admin" />}>
            <Route path="/" element={<div>Admin View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Unauthorized View')).toBeInTheDocument();
  });

  it('redirects suspended or pending tenants to /tenant-status', () => {
    const tenant: Tenant = {
      id: 't-2',
      name: 'Pending PG',
      slug: 'pending-pg',
      legal_name: null,
      owner_name: 'Neha Verma',
      contact_email: 'neha@pg.in',
      contact_phone: '9876543211',
      city: 'Pune',
      state: 'Maharashtra',
      gstin: null,
      status: 'pending_approval',
      dpdp_consent_accepted_at: null,
      dpdp_dpo_email: null,
      approved_by: null,
      approved_at: null,
      suspended_reason: null,
      settings: {},
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };
    const role: UserRoleAssignment = {
      id: 'r-2',
      user_id: 'u-2',
      tenant_id: 't-2',
      branch_id: null,
      role: 'hostel_owner',
      is_active: true,
      created_at: '2026-01-01T00:00:00Z',
      tenant,
    };

    mockUseAuth.mockReturnValue(
      makeAuthState({
        user: { id: 'u-2' } as never,
        roles: [role],
        activeRole: role,
        activeTenant: tenant,
      }),
    );

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/tenant-status" element={<div>Tenant Status View</div>} />
          <Route element={<ProtectedPortalRoute portal="admin" />}>
            <Route path="/" element={<div>Admin View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Tenant Status View')).toBeInTheDocument();
  });

  it('renders accessible SignInPage with validation and password toggle', async () => {
    mockUseAuth.mockReturnValue(makeAuthState());
    const user = userEvent.setup();
    const qc = new QueryClient();

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <SignInPage portal="admin" appTitle="Hostel OS — Admin" appSubtitle="Hostel Operations" />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const passwordInput = screen.getByLabelText('Password') as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    const toggleBtn = screen.getByRole('button', { name: 'Show password' });
    await user.click(toggleBtn);
    expect(passwordInput.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    });
  });

  it('normalizes Indian mobile numbers and renders resident mobile login + forced password change gate', async () => {
    expect(normalizeIndianMobile('+91 98765 43210')).toBe('9876543210');
    expect(normalizeIndianMobile('09876543210')).toBe('9876543210');
    expect(normalizeIndianMobile('12345')).toBeNull();
    expect(residentMobileToAuthEmail('+919876543210')).toBe('resident.9876543210@resident.hostelos.local');
    expect(getDefaultResidentPassword('9876543210')).toBe('Hostel@3210');

    mockUseAuth.mockReturnValue(makeAuthState());
    const user = userEvent.setup();
    const qc = new QueryClient();

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <SignInPage portal="resident" appTitle="Hostel OS — Resident" appSubtitle="Resident App" />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByLabelText('Mobile number')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(screen.getByText('Enter a valid 10-digit Indian mobile number.')).toBeInTheDocument();
    });

    mockUseAuth.mockReturnValue(
      makeAuthState({
        user: { id: 'u-res-1', user_metadata: { must_change_password: true } } as never,
      }),
    );

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<ChangeDefaultPasswordGate />}>
            <Route path="/" element={<div>Resident Dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Change Your Default Password')).toBeInTheDocument();
    expect(screen.queryByText('Resident Dashboard')).not.toBeInTheDocument();
  });

  it('verifies RLS is enabled on all Phase 1 tables and no Aadhaar columns exist', () => {
    const m1 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/202612180001_core_tenancy_rbac.sql'),
      'utf8',
    );
    const m2 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/202612180002_rls_and_security_functions.sql'),
      'utf8',
    );

    const m1WithoutComments = m1
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n')
      .toLowerCase();
    expect(m1WithoutComments).not.toContain('aadhaar');

    const phase1Tables = [
      'subscription_plans',
      'tenants',
      'subscriptions',
      'hostel_branches',
      'profiles',
      'user_roles',
      'role_permissions',
      'platform_settings',
      'support_tickets',
      'audit_logs',
    ];
    for (const table of phase1Tables) {
      expect(m2).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
  });
});
