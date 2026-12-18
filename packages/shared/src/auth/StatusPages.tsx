import { Link } from 'react-router-dom';
import { Clock, ShieldAlert } from 'lucide-react';
import { useAuth } from '@shared/contexts/AuthContext';
import { getPortalAppUrl, getPortalForRole, ROLE_LABELS } from '@shared/lib/rbac';
import { Button } from '@shared/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@shared/ui/card';
import { Alert } from '@shared/ui/alert';

export function UnauthorizedPage() {
  const { activeRole, signOut } = useAuth();
  const targetPortal = activeRole ? getPortalForRole(activeRole.role) : null;
  const targetUrl = targetPortal ? getPortalAppUrl(targetPortal) : null;

  return (
    <main id="main-content" className="flex min-h-dvh items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-700">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <CardTitle className="text-xl">Wrong Application for Your Role</CardTitle>
          <CardDescription>
            {activeRole
              ? `Your account role (${ROLE_LABELS[activeRole.role]}) belongs to a different Hostel OS application.`
              : 'Your account does not have permission to open this application.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {targetUrl ? (
            <Button asChild>
              <a href={targetUrl}>Open Your Assigned App</a>
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => void signOut()}>
            Sign out
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}

export function TenantStatusPage({ allowHostelRegistration = false }: { allowHostelRegistration?: boolean }) {
  const { activeTenant, refreshAuth, signOut } = useAuth();

  if (activeTenant?.status === 'active') {
    return (
      <main id="main-content" className="flex min-h-dvh items-center justify-center bg-background p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Hostel Approved</CardTitle>
            <CardDescription>{activeTenant.name} is now active.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild className="w-full">
              <Link to="/">Open Workspace</Link>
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
            {!activeTenant && allowHostelRegistration ? (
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
