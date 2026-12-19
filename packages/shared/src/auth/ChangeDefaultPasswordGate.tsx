import * as React from 'react';
import { Outlet } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, KeyRound, LogOut } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@shared/lib/supabase';
import { useAuth } from '@shared/contexts/AuthContext';
import { Button } from '@shared/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@shared/ui/card';
import { Input } from '@shared/ui/input';
import { Label } from '@shared/ui/label';
import { Alert } from '@shared/ui/alert';

const changePasswordSchema = z
  .object({
    password: z.string().min(8, 'New password must be at least 8 characters.'),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  })
  .refine((v) => !v.password.startsWith('Hostel@'), {
    message: 'Please choose a personal password instead of the default Hostel@ pattern.',
    path: ['password'],
  });

type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

/**
 * Forces residents provisioned with a default password to set their own
 * personal password upon first login before accessing the resident dashboard.
 */
export function ChangeDefaultPasswordGate() {
  const { user, isPreviewMode, refreshAuth, signOut } = useAuth();
  const [showPassword, setShowPassword] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const mustChange =
    !isPreviewMode &&
    isSupabaseConfigured &&
    Boolean(user?.user_metadata && (user.user_metadata as Record<string, unknown>).must_change_password === true);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    mode: 'onBlur',
  });

  if (!mustChange) {
    return <Outlet />;
  }

  const onSubmit = async (values: ChangePasswordValues) => {
    setServerError(null);
    const { error } = await supabase.auth.updateUser({
      password: values.password,
      data: {
        must_change_password: false,
      },
    });
    if (error) {
      setServerError(error.message);
      return;
    }
    await refreshAuth();
  };

  return (
    <main id="main-content" className="flex min-h-dvh items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </div>
          <CardTitle className="text-xl">Change Your Default Password</CardTitle>
          <CardDescription>
            Welcome to Hostel OS. Set your own private password before opening your resident portal.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            {serverError ? (
              <Alert variant="destructive" title="Could not update password">
                {serverError}
              </Alert>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="first-new-password">New Password</Label>
              <div className="relative">
                <Input
                  id="first-new-password"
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
              {errors.password ? <p className="text-xs font-medium text-destructive">{errors.password.message}</p> : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="first-confirm-password">Confirm New Password</Label>
              <Input
                id="first-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                {...register('confirmPassword')}
              />
              {errors.confirmPassword ? (
                <p className="text-xs font-medium text-destructive">{errors.confirmPassword.message}</p>
              ) : null}
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Saving password...' : 'Save Password & Continue'}
            </Button>

            <Button type="button" variant="outline" className="w-full" onClick={() => void signOut()}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
