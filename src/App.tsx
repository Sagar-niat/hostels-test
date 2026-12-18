import * as React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { getDefaultRouteForRole } from '@/lib/rbac';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AdminShell, ResidentShell, SuperAdminShell } from '@/components/layout/PortalShells';
import { SignInPage } from '@/pages/auth/SignInPage';
import { RegisterHostelPage } from '@/pages/auth/RegisterHostelPage';
import { ForgotPasswordPage, ResetPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { TenantStatusPage, UnauthorizedPage } from '@/pages/auth/StatusPages';
import { Skeleton } from '@/components/ui/skeleton';

const SuperAdminOverviewPage = React.lazy(() =>
  import('@/pages/super-admin/SuperAdminOverviewPage').then((m) => ({ default: m.SuperAdminOverviewPage })),
);
const SuperAdminTenantsPage = React.lazy(() =>
  import('@/pages/super-admin/SuperAdminTenantsPage').then((m) => ({ default: m.SuperAdminTenantsPage })),
);
const SuperAdminPlansPage = React.lazy(() =>
  import('@/pages/super-admin/SuperAdminPlansPage').then((m) => ({ default: m.SuperAdminPlansPage })),
);
const SuperAdminSupportAuditPage = React.lazy(() =>
  import('@/pages/super-admin/SuperAdminSupportAuditPage').then((m) => ({ default: m.SuperAdminSupportAuditPage })),
);

const AdminDashboardPage = React.lazy(() =>
  import('@/pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })),
);
const AdminRoomsPage = React.lazy(() =>
  import('@/pages/admin/AdminRoomsPage').then((m) => ({ default: m.AdminRoomsPage })),
);
const AdminResidentsPage = React.lazy(() =>
  import('@/pages/admin/AdminResidentsPage').then((m) => ({ default: m.AdminResidentsPage })),
);
const AdminFeesPage = React.lazy(() =>
  import('@/pages/admin/AdminFeesPage').then((m) => ({ default: m.AdminFeesPage })),
);
const AdminAttendancePage = React.lazy(() =>
  import('@/pages/admin/AdminAttendancePage').then((m) => ({ default: m.AdminAttendancePage })),
);
const AdminMessPage = React.lazy(() =>
  import('@/pages/admin/AdminMessPage').then((m) => ({ default: m.AdminMessPage })),
);
const AdminComplaintsPage = React.lazy(() =>
  import('@/pages/admin/AdminComplaintsPage').then((m) => ({ default: m.AdminComplaintsPage })),
);
const AdminStaffPage = React.lazy(() =>
  import('@/pages/admin/AdminStaffPage').then((m) => ({ default: m.AdminStaffPage })),
);
const AdminInventoryPage = React.lazy(() =>
  import('@/pages/admin/AdminInventoryPage').then((m) => ({ default: m.AdminInventoryPage })),
);
const AdminReportsPage = React.lazy(() =>
  import('@/pages/admin/AdminReportsPage').then((m) => ({ default: m.AdminReportsPage })),
);

const ResidentHomePage = React.lazy(() =>
  import('@/pages/resident/ResidentHomePage').then((m) => ({ default: m.ResidentHomePage })),
);
const ResidentAttendancePage = React.lazy(() =>
  import('@/pages/resident/ResidentAttendancePage').then((m) => ({ default: m.ResidentAttendancePage })),
);
const ResidentFoodPage = React.lazy(() =>
  import('@/pages/resident/ResidentFoodPage').then((m) => ({ default: m.ResidentFoodPage })),
);
const ResidentFeesPage = React.lazy(() =>
  import('@/pages/resident/ResidentFeesPage').then((m) => ({ default: m.ResidentFeesPage })),
);
const ResidentComplaintsPage = React.lazy(() =>
  import('@/pages/resident/ResidentComplaintsPage').then((m) => ({ default: m.ResidentComplaintsPage })),
);
const ResidentProfilePage = React.lazy(() =>
  import('@/pages/resident/ResidentProfilePage').then((m) => ({ default: m.ResidentProfilePage })),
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

function RouteLoadingFallback() {
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-6">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

function RootRedirect() {
  const { user, activeRole, roles, isLoading } = useAuth();
  if (isLoading) {
    return <RouteLoadingFallback />;
  }
  if (!user) return <Navigate to="/login" replace />;
  if (roles.length === 0 || !activeRole) return <Navigate to="/onboarding" replace />;
  return <Navigate to={getDefaultRouteForRole(activeRole.role)} replace />;
}

export function AppRoutes() {
  return (
    <React.Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<SignInPage />} />
        <Route path="/register-hostel" element={<RegisterHostelPage />} />
        <Route path="/onboarding" element={<RegisterHostelPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/unauthorized" element={<UnauthorizedPage />} />
        <Route path="/tenant-status" element={<TenantStatusPage />} />

        {/* Super Admin Portal */}
        <Route element={<ProtectedRoute portal="super_admin" />}>
          <Route path="/super-admin" element={<SuperAdminShell />}>
            <Route index element={<SuperAdminOverviewPage />} />
            <Route path="tenants" element={<SuperAdminTenantsPage />} />
            <Route path="plans" element={<SuperAdminPlansPage />} />
            <Route path="support" element={<SuperAdminSupportAuditPage />} />
          </Route>
        </Route>

        {/* Hostel Admin Portal */}
        <Route element={<ProtectedRoute portal="admin" />}>
          <Route path="/admin" element={<AdminShell />}>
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

        {/* Resident Mobile-First Portal */}
        <Route element={<ProtectedRoute portal="resident" />}>
          <Route path="/resident" element={<ResidentShell />}>
            <Route index element={<ResidentHomePage />} />
            <Route path="attendance" element={<ResidentAttendancePage />} />
            <Route path="food" element={<ResidentFoodPage />} />
            <Route path="fees" element={<ResidentFeesPage />} />
            <Route path="complaints" element={<ResidentComplaintsPage />} />
            <Route path="profile" element={<ResidentProfilePage />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </React.Suspense>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
