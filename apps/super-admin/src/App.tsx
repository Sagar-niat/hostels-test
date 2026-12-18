import * as React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@shared/contexts/AuthContext';
import { ProtectedPortalRoute } from '@shared/auth/ProtectedPortalRoute';
import { SignInPage } from '@shared/auth/SignInPage';
import { ForgotPasswordPage, ResetPasswordPage } from '@shared/auth/ForgotPasswordPage';
import { UnauthorizedPage } from '@shared/auth/StatusPages';
import { DesktopSidebarShell, SUPER_ADMIN_NAV_ITEMS } from '@shared/components/AppShells';
import { Skeleton } from '@shared/ui/skeleton';

const SuperAdminOverviewPage = React.lazy(() =>
  import('./pages/SuperAdminOverviewPage').then((m) => ({ default: m.SuperAdminOverviewPage })),
);
const SuperAdminTenantsPage = React.lazy(() =>
  import('./pages/SuperAdminTenantsPage').then((m) => ({ default: m.SuperAdminTenantsPage })),
);
const SuperAdminPlansPage = React.lazy(() =>
  import('./pages/SuperAdminPlansPage').then((m) => ({ default: m.SuperAdminPlansPage })),
);
const SuperAdminSupportAuditPage = React.lazy(() =>
  import('./pages/SuperAdminSupportAuditPage').then((m) => ({ default: m.SuperAdminSupportAuditPage })),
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
                    portal="super_admin"
                    appTitle="Hostel OS — Super Admin"
                    appSubtitle="Platform control plane for tenants, plans, billing & audit"
                  />
                }
              />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/unauthorized" element={<UnauthorizedPage />} />

              <Route element={<ProtectedPortalRoute portal="super_admin" />}>
                <Route
                  element={
                    <DesktopSidebarShell
                      brandLabel="Hostel OS"
                      brandSubtext="SaaS Super Admin"
                      navItems={SUPER_ADMIN_NAV_ITEMS}
                      navAriaLabel="Super Admin Navigation"
                      currentPortal="super_admin"
                    />
                  }
                >
                  <Route index element={<SuperAdminOverviewPage />} />
                  <Route path="tenants" element={<SuperAdminTenantsPage />} />
                  <Route path="plans" element={<SuperAdminPlansPage />} />
                  <Route path="support" element={<SuperAdminSupportAuditPage />} />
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
