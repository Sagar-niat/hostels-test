import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/contexts/AuthContext';
import { ROLE_LABELS } from '@/lib/rbac';

export function AdminModulePlaceholderPage({ title, phase }: { title: string; phase: string }) {
  const { activeTenant, activeRole } = useAuth();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">
          {activeTenant?.name} · {activeRole ? ROLE_LABELS[activeRole.role] : ''}
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Module Scheduled for {phase}</CardTitle>
          <CardDescription>
            Authentication, multi-tenant isolation, and role permissions are active. Database schema and operational workflows for this module are implemented in {phase}.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Active Tenant ID: <code>{activeTenant?.id}</code>
        </CardContent>
      </Card>
    </div>
  );
}

export function ResidentModulePlaceholderPage({ title, phase }: { title: string; phase: string }) {
  const { activeTenant } = useAuth();
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{title}</h1>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{activeTenant?.name}</CardTitle>
          <CardDescription>
            This resident self-service view will be populated with real database workflows in {phase}.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
