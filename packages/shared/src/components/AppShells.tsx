import * as React from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  Building2,
  ClipboardCheck,
  CreditCard,
  FileBarChart2,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareWarning,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  UserCheck,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { useAuth } from '@shared/contexts/AuthContext';
import { getPortalAppUrl, getPortalForRole, ROLE_LABELS } from '@shared/lib/rbac';
import { cn } from '@shared/lib/utils';
import { Button } from '@shared/ui/button';
import { Badge } from '@shared/ui/badge';
import { NativeSelect } from '@shared/ui/select';

export interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

export const ADMIN_NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/residents', label: 'Residents', icon: Users },
  { to: '/rooms', label: 'Rooms & Beds', icon: Building2 },
  { to: '/fees', label: 'Fees & Payments', icon: CreditCard },
  { to: '/attendance', label: 'Attendance', icon: ClipboardCheck },
  { to: '/mess', label: 'Food & Mess', icon: Utensils },
  { to: '/complaints', label: 'Complaints', icon: MessageSquareWarning },
  { to: '/staff', label: 'Staff & Roles', icon: UserCheck },
  { to: '/inventory', label: 'Inventory', icon: Package },
  { to: '/reports', label: 'Reports', icon: FileBarChart2 },
];

export const SUPER_ADMIN_NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Platform Overview', icon: LayoutDashboard, end: true },
  { to: '/tenants', label: 'Hostel Tenants', icon: Building2 },
  { to: '/plans', label: 'Plans & Limits', icon: CreditCard },
  { to: '/support', label: 'Support & Audit', icon: ShieldCheck },
];

export const RESIDENT_NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/attendance', label: 'Attendance', icon: ClipboardCheck },
  { to: '/food', label: 'Food', icon: Utensils },
  { to: '/fees', label: 'Fees', icon: CreditCard },
  { to: '/complaints', label: 'Issues', icon: MessageSquareWarning },
];

function RoleSwitcher({ currentPortal }: { currentPortal: 'admin' | 'super_admin' | 'resident' }) {
  const { roles, activeRole, setActiveRoleId } = useAuth();
  const scopedRoles = roles.filter((r) => getPortalForRole(r.role) === currentPortal);
  if (scopedRoles.length <= 1) return null;

  return (
    <div className="flex items-center gap-2">
      <label htmlFor="workspace-role-select" className="visually-hidden">
        Switch hostel or role
      </label>
      <NativeSelect
        id="workspace-role-select"
        value={activeRole?.id ?? ''}
        onChange={(e) => setActiveRoleId(e.target.value)}
        className="min-h-9 max-w-[220px] text-xs"
      >
        {scopedRoles.map((r) => (
          <option key={r.id} value={r.id}>
            {r.tenant ? `${r.tenant.name} (${ROLE_LABELS[r.role]})` : ROLE_LABELS[r.role]}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

function PreviewModeBanner({ currentPortal }: { currentPortal: 'admin' | 'super_admin' | 'resident' }) {
  const { isPreviewMode } = useAuth();
  if (!isPreviewMode) return null;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-950"
    >
      <span className="font-medium">
        Local Preview Mode — {currentPortal === 'admin' ? 'Hostel Owner App' : currentPortal === 'resident' ? 'Resident PWA App' : 'Super Admin App'}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <a href={getPortalAppUrl('admin')} className="underline underline-offset-2 hover:text-amber-800">
          Hostel Owner App
        </a>
        <a href={getPortalAppUrl('resident')} className="underline underline-offset-2 hover:text-amber-800">
          Resident App
        </a>
        <a href={getPortalAppUrl('super_admin')} className="underline underline-offset-2 hover:text-amber-800">
          Super Admin App
        </a>
      </div>
    </div>
  );
}

export function DesktopSidebarShell({
  brandLabel,
  brandSubtext,
  navItems,
  navAriaLabel,
  currentPortal,
}: {
  brandLabel: string;
  brandSubtext: string;
  navItems: NavItem[];
  navAriaLabel: string;
  currentPortal: 'admin' | 'super_admin';
}) {
  const { profile, activeRole, activeTenant, signOut } = useAuth();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);

  return (
    <div className="flex min-h-dvh flex-col bg-background lg:flex-row">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex flex-col border-r border-border bg-card transition-all duration-200 lg:static',
          collapsed ? 'lg:w-[74px]' : 'lg:w-64',
          mobileOpen ? 'w-72 translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-border px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold">
              H
            </div>
            {!collapsed ? (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{brandLabel}</p>
                <p className="truncate text-xs text-muted-foreground">{brandSubtext}</p>
              </div>
            ) : null}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Close navigation menu"
            onClick={() => setMobileOpen(false)}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="hidden lg:inline-flex"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed((c) => !c)}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        </div>

        <nav aria-label={navAriaLabel} className="flex-1 overflow-y-auto p-3 overscroll-contain">
          <ul className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                        collapsed && 'lg:justify-center lg:px-2',
                      )
                    }
                    title={collapsed ? item.label : undefined}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {!collapsed ? <span className="truncate">{item.label}</span> : null}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="border-t border-border p-3">
          {!collapsed ? (
            <div className="mb-2 space-y-2 rounded-lg bg-muted/60 px-3 py-2">
              <div>
                <p className="truncate text-xs font-semibold text-foreground">
                  {profile?.full_name || profile?.email || 'Signed in user'}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {activeRole ? ROLE_LABELS[activeRole.role] : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 border-t border-border/60 pt-1.5 text-[11px]">
                {currentPortal === 'super_admin' ? (
                  <a
                    href={getPortalAppUrl('admin')}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-primary hover:underline"
                  >
                    Owner App ↗
                  </a>
                ) : null}
                <a
                  href={getPortalAppUrl('resident')}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-primary hover:underline"
                >
                  Resident App ↗
                </a>
              </div>
            </div>
          ) : null}
          <Button
            variant="outline"
            className={cn('w-full justify-start', collapsed && 'lg:justify-center lg:px-2')}
            onClick={() => void signOut()}
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!collapsed ? <span>Sign out</span> : null}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <PreviewModeBanner currentPortal={currentPortal} />
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </Button>
            {currentPortal === 'admin' && activeTenant ? (
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-sm font-semibold text-foreground">{activeTenant.name}</span>
                <Badge variant={activeTenant.status === 'active' ? 'success' : 'warning'}>
                  {activeTenant.status === 'active' ? 'Active' : activeTenant.status}
                </Badge>
              </div>
            ) : (
              <span className="text-sm font-semibold text-foreground">Platform Control Plane</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <RoleSwitcher currentPortal={currentPortal} />
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function ResidentMobileShell() {
  const { activeTenant, profile, signOut } = useAuth();
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <PreviewModeBanner currentPortal="resident" />

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-card px-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">
            {activeTenant?.name || 'Hostel OS Resident'}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {profile?.full_name || 'Resident Portal'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/profile"
            className="inline-flex min-h-10 items-center rounded-md border border-border px-3 text-xs font-medium text-foreground hover:bg-secondary"
          >
            Profile
          </Link>
          <Button variant="ghost" size="icon" aria-label="Sign out" onClick={() => void signOut()}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-2xl flex-1 p-4 pb-24">
        <Outlet />
      </main>

      <nav
        aria-label="Resident Bottom Navigation"
        className="safe-bottom-bar fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur"
      >
        <ul className="mx-auto flex max-w-2xl items-center justify-around">
          {RESIDENT_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to} className="flex-1">
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-12 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors',
                      isActive ? 'text-primary font-semibold' : 'text-muted-foreground hover:text-foreground',
                    )
                  }
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
