import * as React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, Building2 } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@shared/lib/supabase';
import { useAuth } from '@shared/contexts/AuthContext';
import { getPortalForRole, type PortalKind } from '@shared/lib/rbac';
import { Button } from '@shared/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@shared/ui/card';
import { Input } from '@shared/ui/input';
import { Label } from '@shared/ui/label';
import { Alert } from '@shared/ui/alert';

const signInSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});

type SignInValues = z.infer<typeof signInSchema>;

export function SignInPage({
  portal,
  appTitle,
  appSubtitle,
  allowHostelRegistration = false,
}: {
  portal: PortalKind;
  appTitle: string;
  appSubtitle: string;
  allowHostelRegistration?: boolean;
}) {
  const { user, activeRole, roles, isLoading, enterPreviewMode } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const from = (location.state as { from?: string } | null)?.from;

  const launchPreview = () => {
    const previewRole =
      portal === 'super_admin'
        ? 'platform_super_admin'
        : portal === 'resident'
          ? 'resident'
          : 'hostel_owner';
    enterPreviewMode(previewRole);
    navigate('/', { replace: true });
  };

  React.useEffect(() => {
    if (!isLoading && user) {
      if (roles.length === 0 || !activeRole) {
        navigate(allowHostelRegistration ? '/register-hostel' : '/unauthorized', { replace: true });
      } else if (getPortalForRole(activeRole.role) !== portal) {
        navigate('/unauthorized', { replace: true });
      } else {
        navigate(from || '/', { replace: true });
      }
    }
  }, [isLoading, user, roles, activeRole, navigate, from, portal, allowHostelRegistration]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
  });

  const onSubmit = async (values: SignInValues) => {
    setServerError(null);
    if (!isSupabaseConfigured) {
      setServerError(
        'Supabase environment variables are not configured. Copy .env.example to .env.local and add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
      );
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: values.email,
      password: values.password,
    });

    if (error) {
      setServerError(error.message);
    }
  };

  return (
    <main id="main-content" className="flex min-h-dvh items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{appTitle}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{appSubtitle}</p>
        </div>

        {!isSupabaseConfigured ? (
          <Card className="border-sky-200 bg-sky-50/70">
            <CardHeader className="pb-3">
              <CardTitle className="text-base text-sky-950">Local Preview Mode Available</CardTitle>
              <CardDescription className="text-sky-900">
                Supabase credentials are not configured. Preview this application with sample in-memory data:
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button type="button" className="w-full" onClick={launchPreview}>
                Enter Local Preview
              </Button>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Account Sign In</CardTitle>
            <CardDescription>Use your registered email and password to sign in.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
              {serverError ? (
                <Alert variant="destructive" title="Sign in failed">
                  {serverError}
                </Alert>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="signin-email">Email address</Label>
                <Input
                  id="signin-email"
                  type="email"
                  autoComplete="email"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'signin-email-error' : undefined}
                  {...register('email')}
                />
                {errors.email ? (
                  <p id="signin-email-error" className="text-xs font-medium text-destructive">
                    {errors.email.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="signin-password">Password</Label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-medium text-primary underline-offset-4 hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Input
                    id="signin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    enterKeyHint="done"
                    className="pr-11"
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={errors.password ? 'signin-password-error' : undefined}
                    {...register('password')}
                  />
                  <button
                    type="button"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {errors.password ? (
                  <p id="signin-password-error" className="text-xs font-medium text-destructive">
                    {errors.password.message}
                  </p>
                ) : null}
              </div>

              <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
                {isSubmitting ? 'Signing in...' : 'Sign in'}
              </Button>
            </form>

            {allowHostelRegistration ? (
              <div className="mt-5 border-t border-border pt-4 text-center text-sm text-muted-foreground">
                New hostel business?{' '}
                <Link to="/register-hostel" className="font-semibold text-primary underline-offset-4 hover:underline">
                  Register your hostel
                </Link>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
