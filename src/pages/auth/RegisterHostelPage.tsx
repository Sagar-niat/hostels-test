import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { Building2, Eye, EyeOff } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { formatINR, slugify } from '@/lib/utils';
import type { SubscriptionPlan } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Alert } from '@/components/ui/alert';

const registerHostelSchema = z.object({
  hostelName: z.string().trim().min(2, 'Hostel name must be at least 2 characters.'),
  slug: z
    .string()
    .trim()
    .min(2, 'URL slug is required.')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, and hyphens only.'),
  branchName: z.string().trim().min(2, 'Primary branch name is required.'),
  ownerName: z.string().trim().min(2, 'Owner full name is required.'),
  email: z.string().trim().email('Enter a valid work email.'),
  phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number.'),
  city: z.string().trim().min(2, 'City is required.'),
  state: z.string().trim().min(2, 'State is required.'),
  planCode: z.string().min(1, 'Select a subscription plan.'),
  password: z.string().min(8, 'Password must be at least 8 characters.').optional().or(z.literal('')),
  dpdpConsent: z.boolean().refine((v) => v === true, {
    message: 'You must accept the India DPDP data processing notice to register.',
  }),
});

type RegisterHostelValues = z.infer<typeof registerHostelSchema>;

export function RegisterHostelPage() {
  const { user, refreshAuth } = useAuth();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [infoMessage, setInfoMessage] = React.useState<string | null>(null);

  const plansQuery = useQuery({
    queryKey: ['subscription_plans_public'],
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('subscription_plans')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });
      if (error) throw error;
      return (data ?? []) as SubscriptionPlan[];
    },
  });

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterHostelValues>({
    resolver: zodResolver(registerHostelSchema),
    mode: 'onBlur',
    defaultValues: {
      branchName: 'Main Campus',
      planCode: 'starter',
      dpdpConsent: false,
    },
  });

  const hostelName = watch('hostelName');

  React.useEffect(() => {
    if (hostelName) {
      setValue('slug', slugify(hostelName), { shouldValidate: false });
    }
  }, [hostelName, setValue]);

  const onSubmit = async (values: RegisterHostelValues) => {
    setServerError(null);
    setInfoMessage(null);

    if (!isSupabaseConfigured) {
      setServerError(
        'Supabase environment variables are not configured. Configure .env.local before registering a hostel.',
      );
      return;
    }

    try {
      let currentUserId = user?.id ?? null;

      if (!currentUserId) {
        if (!values.password || values.password.length < 8) {
          setServerError('Please enter a password of at least 8 characters for your owner account.');
          return;
        }
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: values.email,
          password: values.password,
          options: {
            data: {
              full_name: values.ownerName,
              phone: values.phone,
            },
          },
        });
        if (signUpError) throw signUpError;
        currentUserId = signUpData.user?.id ?? null;

        if (!signUpData.session) {
          setInfoMessage(
            'Account created. Please verify your email using the link sent to your inbox, then sign in to complete hostel registration.',
          );
          return;
        }
      }

      const { error: rpcError } = await supabase.rpc('register_hostel_tenant', {
        p_name: values.hostelName,
        p_slug: values.slug,
        p_owner_name: values.ownerName,
        p_contact_email: values.email,
        p_contact_phone: values.phone,
        p_city: values.city,
        p_state: values.state,
        p_branch_name: values.branchName,
        p_plan_code: values.planCode,
        p_dpdp_consent: values.dpdpConsent,
      });

      if (rpcError) throw rpcError;

      await refreshAuth();
      navigate('/tenant-status', { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to register hostel.');
    }
  };

  const plans = plansQuery.data ?? [];

  return (
    <main id="main-content" className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center p-4 py-10">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Building2 className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Register your Hostel or PG</h1>
          <p className="text-sm text-muted-foreground">
            Create your isolated hostel workspace. New registrations are reviewed by Platform Super Admin.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Hostel Onboarding Details</CardTitle>
          <CardDescription>
            We collect only operational contact information required under the India DPDP framework (no Aadhaar needed).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            {serverError ? (
              <Alert variant="destructive" title="Registration error">
                {serverError}
              </Alert>
            ) : null}
            {infoMessage ? (
              <Alert variant="success" title="Verify your email">
                {infoMessage}
              </Alert>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="reg-hostel-name">Hostel / PG Name</Label>
                <Input
                  id="reg-hostel-name"
                  placeholder="e.g., Sunrise Student Residency"
                  aria-invalid={Boolean(errors.hostelName)}
                  {...register('hostelName')}
                />
                {errors.hostelName ? (
                  <p className="text-xs font-medium text-destructive">{errors.hostelName.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reg-slug">Workspace Slug</Label>
                <Input
                  id="reg-slug"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={Boolean(errors.slug)}
                  {...register('slug')}
                />
                {errors.slug ? (
                  <p className="text-xs font-medium text-destructive">{errors.slug.message}</p>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="reg-branch-name">Primary Branch Name</Label>
                <Input id="reg-branch-name" {...register('branchName')} />
                {errors.branchName ? (
                  <p className="text-xs font-medium text-destructive">{errors.branchName.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reg-plan">Subscription Plan</Label>
                <NativeSelect id="reg-plan" {...register('planCode')}>
                  {plans.length > 0 ? (
                    plans.map((p) => (
                      <option key={p.id} value={p.code}>
                        {p.name} — {formatINR(p.monthly_price_inr)}/mo (up to {p.max_beds} beds)
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="starter">Starter (up to 75 beds)</option>
                      <option value="professional">Professional (up to 300 beds)</option>
                      <option value="enterprise">Enterprise (up to 2,500 beds)</option>
                    </>
                  )}
                </NativeSelect>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="reg-owner-name">Owner Full Name</Label>
                <Input id="reg-owner-name" autoComplete="name" {...register('ownerName')} />
                {errors.ownerName ? (
                  <p className="text-xs font-medium text-destructive">{errors.ownerName.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reg-phone">Mobile Number (10 digits)</Label>
                <Input
                  id="reg-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  placeholder="9876543210"
                  {...register('phone')}
                />
                {errors.phone ? (
                  <p className="text-xs font-medium text-destructive">{errors.phone.message}</p>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-1">
                <Label htmlFor="reg-city">City</Label>
                <Input id="reg-city" {...register('city')} />
                {errors.city ? (
                  <p className="text-xs font-medium text-destructive">{errors.city.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5 sm:col-span-1">
                <Label htmlFor="reg-state">State</Label>
                <Input id="reg-state" {...register('state')} />
                {errors.state ? (
                  <p className="text-xs font-medium text-destructive">{errors.state.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5 sm:col-span-1">
                <Label htmlFor="reg-email">Owner Email</Label>
                <Input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  defaultValue={user?.email ?? ''}
                  {...register('email')}
                />
                {errors.email ? (
                  <p className="text-xs font-medium text-destructive">{errors.email.message}</p>
                ) : null}
              </div>
            </div>

            {!user ? (
              <div className="space-y-1.5">
                <Label htmlFor="reg-password">Account Password</Label>
                <div className="relative">
                  <Input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    className="pr-11"
                    {...register('password')}
                  />
                  <button
                    type="button"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
                <p className="text-xs text-muted-foreground">Minimum 8 characters.</p>
              </div>
            ) : null}

            <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3">
              <input
                id="reg-dpdp-consent"
                type="checkbox"
                className="mt-1 h-4 w-4 accent-primary"
                {...register('dpdpConsent')}
              />
              <label htmlFor="reg-dpdp-consent" className="text-xs leading-relaxed text-foreground">
                I confirm that I am authorized to register this hostel and consent to processing operational records under the Digital Personal Data Protection (DPDP) Act notice.
              </label>
            </div>
            {errors.dpdpConsent ? (
              <p className="text-xs font-medium text-destructive">{errors.dpdpConsent.message}</p>
            ) : null}

            <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Submitting registration...' : 'Submit Hostel Registration'}
            </Button>
          </form>

          <div className="mt-4 text-center text-sm text-muted-foreground">
            Already registered?{' '}
            <Link to="/login" className="font-semibold text-primary underline-offset-4 hover:underline">
              Sign in
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
