import { Link } from 'react-router-dom';
import { Clock, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getDefaultRouteForRole } from '@/lib/rbac';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';

export function UnauthorizedPage() {
  const { activeRole, signOut } = useAuth();
  const homePath = activeRole ? getDefaultRouteForRole(activeRole.role) : '/login';

  return (
    <main id="main-content" className="flex min-h-dvh items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-700">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <CardTitle className="text-xl">Access Denied</CardTitle>
          <CardDescription>
            Your active role does not have permission to open this workspace.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Button asChild>
            <Link to={homePath}>Return to my workspace</Link>
          </Button>
          <Button variant="outline" onClick={() => void signOut()}>
            Sign out
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}

export function TenantStatusPage() {
  const { activeTenant, activeRole, refreshAuth, signOut } = useAuth();

  if (activeTenant?.status === 'active' && activeRole) {
    return (
      <main id="main-content" className="flex min-h-dvh items-center justify-center bg-background p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Hostel Approved</CardTitle>
            <CardDescription>{activeTenant.name} is now active.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild className="w-full">
              <Link to={getDefaultRouteForRole(activeRole.role)}>Open Workspace</Link>
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  const isSuspended = activeTenant?.status === 'suspended';

  return (
    <main id="main-content" className="flex min-h-dvh items-center justify-center bg-background p-4">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-amber-50 text-amber-700">
            <Clock className="h-5 w-5" aria-hidden="true" />
          </div>
          <CardTitle className="text-xl">
            {isSuspended ? 'Hostel Account Suspended' : 'Pending Platform Approval'}
          </CardTitle>
          <CardDescription>
            {activeTenant ? `Hostel: ${activeTenant.name} (${activeTenant.slug})` : 'No active hostel assigned yet.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isSuspended ? (
            <Alert variant="destructive" title="Workspace temporarily suspended">
              {activeTenant?.suspended_reason || 'Contact Hostel OS platform support for account reinstatement.'}
            </Alert>
          ) : (
            <Alert variant="info" title="Awaiting Super Admin review">
              Your hostel registration has been saved. Once approved by a Platform Super Admin, your full operational dashboard will unlock.
            </Alert>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="default" onClick={() => void refreshAuth()}>
              Check approval status
            </Button>
            {!activeTenant ? (
              <Button asChild variant="secondary">
                <Link to="/register-hostel">Register a Hostel</Link>
              </Button>
            ) : null}
            <Button variant="outline" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
