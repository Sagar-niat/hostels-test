import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@shared/contexts/AuthContext';
import { getPortalForRole, type PortalKind } from '@shared/lib/rbac';
import { Skeleton } from '@shared/ui/skeleton';
import { Alert } from '@shared/ui/alert';
import { Button } from '@shared/ui/button';

interface ProtectedPortalRouteProps {
  portal: PortalKind;
}

export function ProtectedPortalRoute({ portal }: ProtectedPortalRouteProps) {
  const { user, activeRole, activeTenant, roles, isLoading, authError, signOut } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-4 p-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (authError) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 p-6">
        <Alert variant="destructive" title="Session verification error">
          {authError}
        </Alert>
        <Button variant="outline" onClick={() => void signOut()}>
          Sign out and retry
        </Button>
      </main>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (roles.length === 0 || !activeRole) {
    if (portal === 'admin') {
      return <Navigate to="/register-hostel" replace />;
    }
    return <Navigate to="/unauthorized" replace />;
  }

  const rolePortal = getPortalForRole(activeRole.role);
  if (rolePortal !== portal) {
    return <Navigate to="/unauthorized" replace />;
  }

  if (portal !== 'super_admin' && activeTenant && activeTenant.status !== 'active') {
    return <Navigate to="/tenant-status" replace />;
  }

  return <Outlet />;
}
