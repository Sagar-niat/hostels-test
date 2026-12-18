import * as React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '@shared/contexts/AuthContext';
import { ProtectedPortalRoute } from '@shared/auth/ProtectedPortalRoute';
import { SignInPage } from '@shared/auth/SignInPage';
import { RegisterHostelPage } from '@shared/auth/RegisterHostelPage';
import { ForgotPasswordPage, ResetPasswordPage } from '@shared/auth/ForgotPasswordPage';
import { TenantStatusPage, UnauthorizedPage } from '@shared/auth/StatusPages';
import { ADMIN_NAV_ITEMS, DesktopSidebarShell } from '@shared/components/AppShells';
import { Skeleton } from '@shared/ui/skeleton';

const AdminDashboardPage = React.lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })),
);
const AdminRoomsPage = React.lazy(() =>
  import('./pages/AdminRoomsPage').then((m) => ({ default: m.AdminRoomsPage })),
);
const AdminResidentsPage = React.lazy(() =>
  import('./pages/AdminResidentsPage').then((m) => ({ default: m.AdminResidentsPage })),
);
const AdminFeesPage = React.lazy(() =>
  import('./pages/AdminFeesPage').then((m) => ({ default: m.AdminFeesPage })),
);
const AdminAttendancePage = React.lazy(() =>
  import('./pages/AdminAttendancePage').then((m) => ({ default: m.AdminAttendancePage })),
);
const AdminMessPage = React.lazy(() =>
  import('./pages/AdminMessPage').then((m) => ({ default: m.AdminMessPage })),
);
const AdminComplaintsPage = React.lazy(() =>
  import('./pages/AdminComplaintsPage').then((m) => ({ default: m.AdminComplaintsPage })),
);
const AdminStaffPage = React.lazy(() =>
  import('./pages/AdminStaffPage').then((m) => ({ default: m.AdminStaffPage })),
);
const AdminInventoryPage = React.lazy(() =>
  import('./pages/AdminInventoryPage').then((m) => ({ default: m.AdminInventoryPage })),
);
const AdminReportsPage = React.lazy(() =>
  import('./pages/AdminReportsPage').then((m) => ({ default: m.AdminReportsPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AdminShellWrapper() {
  const { activeTenant } = useAuth();
  return (
    <DesktopSidebarShell
      brandLabel={activeTenant?.name || 'Hostel OS'}
      brandSubtext="Hostel Owner & Staff"
      navItems={ADMIN_NAV_ITEMS}
      navAriaLabel="Hostel Admin Navigation"
      currentPortal="admin"
    />
  );
}

function LoadingFallback() {
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-6">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <React.Suspense fallback={<LoadingFallback />}>
            <Routes>
              <Route
                path="/login"
                element={
                  <SignInPage
                    portal="admin"
                    appTitle="Hostel OS — Owner & Staff"
                    appSubtitle="Manage rooms, residents, fees, attendance, mess, and staff"
                    allowHostelRegistration
                  />
                }
              />
              <Route path="/register-hostel" element={<RegisterHostelPage />} />
              <Route path="/onboarding" element={<RegisterHostelPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/unauthorized" element={<UnauthorizedPage />} />
              <Route path="/tenant-status" element={<TenantStatusPage allowHostelRegistration />} />

              <Route element={<ProtectedPortalRoute portal="admin" />}>
                <Route element={<AdminShellWrapper />}>
                  <Route index element={<AdminDashboardPage />} />
                  <Route path="residents" element={<AdminResidentsPage />} />
                  <Route path="rooms" element={<AdminRoomsPage />} />
                  <Route path="fees" element={<AdminFeesPage />} />
                  <Route path="attendance" element={<AdminAttendancePage />} />
                  <Route path="mess" element={<AdminMessPage />} />
                  <Route path="complaints" element={<AdminComplaintsPage />} />
                  <Route path="staff" element={<AdminStaffPage />} />
                  <Route path="inventory" element={<AdminInventoryPage />} />
                  <Route path="reports" element={<AdminReportsPage />} />
                </Route>
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </React.Suspense>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
