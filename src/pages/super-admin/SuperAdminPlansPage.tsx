import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { PREVIEW_PLANS } from '@/lib/previewData';
import { formatINR } from '@/lib/utils';
import type { SubscriptionPlan } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export function SuperAdminPlansPage() {
  const { isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const queryClient = useQueryClient();
  const [editingPlan, setEditingPlan] = React.useState<SubscriptionPlan | null>(null);
  const [monthlyPrice, setMonthlyPrice] = React.useState('');
  const [maxBeds, setMaxBeds] = React.useState('');
  const [maxStaff, setMaxStaff] = React.useState('');
  const [maxBranches, setMaxBranches] = React.useState('');
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'destructive'; text: string } | null>(null);

  const plansQuery = useQuery({
    queryKey: ['super_admin_plans', isPreviewMode],
    enabled: hasBackendOrPreview,
    queryFn: async () => {
      if (isPreviewMode) return PREVIEW_PLANS;
      const { data, error } = await supabase
        .from('subscription_plans')
        .select('*')
        .order('sort_order', { ascending: true });
      if (error) throw error;
      return (data ?? []) as SubscriptionPlan[];
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editingPlan) return;
      const { error } = await supabase
        .from('subscription_plans')
        .update({
          monthly_price_inr: Number(monthlyPrice),
          max_beds: Number(maxBeds),
          max_staff: Number(maxStaff),
          max_branches: Number(maxBranches),
        })
        .eq('id', editingPlan.id);
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Plan limits and pricing saved to database.' });
      setEditingPlan(null);
      void queryClient.invalidateQueries({ queryKey: ['super_admin_plans'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Update failed' });
    },
  });

  const openEdit = (plan: SubscriptionPlan) => {
    setEditingPlan(plan);
    setMonthlyPrice(String(plan.monthly_price_inr));
    setMaxBeds(String(plan.max_beds));
    setMaxStaff(String(plan.max_staff));
    setMaxBranches(String(plan.max_branches));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Subscription Plans &amp; Limits</h1>
        <p className="text-sm text-muted-foreground">
          All plan quotas are stored in PostgreSQL and enforced server-side.
        </p>
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      {!hasBackendOrPreview ? (
        <Alert variant="warning">Connect Supabase in <code>.env.local</code> to manage live plans.</Alert>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {(plansQuery.data ?? []).map((plan) => (
            <Card key={plan.id} className="flex flex-col">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>{plan.name}</CardTitle>
                  <Badge variant={plan.is_active ? 'success' : 'secondary'}>
                    {plan.is_active ? 'Active' : 'Inactive'}
                  </Badge>
                </div>
                <CardDescription>{plan.description}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-between gap-4">
                <div className="space-y-3">
                  <p className="text-2xl font-bold">
                    {formatINR(plan.monthly_price_inr)}
                    <span className="text-sm font-normal text-muted-foreground"> / month</span>
                  </p>
                  <dl className="space-y-1.5 text-sm">
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Max Beds</dt>
                      <dd className="font-medium">{plan.max_beds}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Max Staff</dt>
                      <dd className="font-medium">{plan.max_staff}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Max Branches</dt>
                      <dd className="font-medium">{plan.max_branches}</dd>
                    </div>
                  </dl>
                </div>
                <Button variant="outline" className="w-full" onClick={() => openEdit(plan)}>
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit Plan Limits
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={Boolean(editingPlan)} onOpenChange={(open) => !open && setEditingPlan(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit {editingPlan?.name} Plan</DialogTitle>
            <DialogDescription>Changes immediately apply to quota enforcement checks.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="plan-price">Monthly Price (INR)</Label>
              <Input
                id="plan-price"
                inputMode="decimal"
                value={monthlyPrice}
                onChange={(e) => setMonthlyPrice(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-beds">Max Beds</Label>
              <Input id="plan-beds" inputMode="numeric" value={maxBeds} onChange={(e) => setMaxBeds(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-staff">Max Staff</Label>
              <Input id="plan-staff" inputMode="numeric" value={maxStaff} onChange={(e) => setMaxStaff(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-branches">Max Branches</Label>
              <Input
                id="plan-branches"
                inputMode="numeric"
                value={maxBranches}
                onChange={(e) => setMaxBranches(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingPlan(null)}>
              Cancel
            </Button>
            <Button disabled={updateMutation.isPending} onClick={() => updateMutation.mutate()}>
              {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
