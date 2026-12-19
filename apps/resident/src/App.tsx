import * as React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@shared/contexts/AuthContext';
import { ProtectedPortalRoute } from '@shared/auth/ProtectedPortalRoute';
import { ChangeDefaultPasswordGate } from '@shared/auth/ChangeDefaultPasswordGate';
import { SignInPage } from '@shared/auth/SignInPage';
import { ForgotPasswordPage, ResetPasswordPage } from '@shared/auth/ForgotPasswordPage';
import { TenantStatusPage, UnauthorizedPage } from '@shared/auth/StatusPages';
import { ResidentMobileShell } from '@shared/components/AppShells';
import { Skeleton } from '@shared/ui/skeleton';

const ResidentHomePage = React.lazy(() =>
  import('./pages/ResidentHomePage').then((m) => ({ default: m.ResidentHomePage })),
);
const ResidentAttendancePage = React.lazy(() =>
  import('./pages/ResidentAttendancePage').then((m) => ({ default: m.ResidentAttendancePage })),
);
const ResidentFoodPage = React.lazy(() =>
  import('./pages/ResidentFoodPage').then((m) => ({ default: m.ResidentFoodPage })),
);
const ResidentFeesPage = React.lazy(() =>
  import('./pages/ResidentFeesPage').then((m) => ({ default: m.ResidentFeesPage })),
);
const ResidentComplaintsPage = React.lazy(() =>
  import('./pages/ResidentComplaintsPage').then((m) => ({ default: m.ResidentComplaintsPage })),
);
const ResidentProfilePage = React.lazy(() =>
  import('./pages/ResidentProfilePage').then((m) => ({ default: m.ResidentProfilePage })),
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
    <div className="mx-auto max-w-md space-y-4 p-6">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-36 w-full" />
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
                    portal="resident"
                    appTitle="Hostel OS — Resident App"
                    appSubtitle="Daily menu, one-tap meals, outpass, fees & complaints"
                  />
                }
              />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/unauthorized" element={<UnauthorizedPage />} />
              <Route path="/tenant-status" element={<TenantStatusPage />} />

              <Route element={<ProtectedPortalRoute portal="resident" />}>
                <Route element={<ChangeDefaultPasswordGate />}>
                  <Route element={<ResidentMobileShell />}>
                    <Route index element={<ResidentHomePage />} />
                    <Route path="attendance" element={<ResidentAttendancePage />} />
                    <Route path="food" element={<ResidentFoodPage />} />
                    <Route path="fees" element={<ResidentFeesPage />} />
                    <Route path="complaints" element={<ResidentComplaintsPage />} />
                    <Route path="profile" element={<ResidentProfilePage />} />
                  </Route>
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
