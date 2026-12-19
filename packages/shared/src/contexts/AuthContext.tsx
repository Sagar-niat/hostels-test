import * as React from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@shared/lib/supabase';
import { hasRolePermission } from '@shared/lib/rbac';
import { getPreviewProfile, PREVIEW_ROLES } from '@shared/lib/previewData';
import type { AppRole, Profile, Tenant, UserRoleAssignment } from '@shared/types/database';

export type PreviewRoleChoice = 'hostel_owner' | 'resident' | 'platform_super_admin';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  roles: UserRoleAssignment[];
  activeRole: UserRoleAssignment | null;
  activeTenant: Tenant | null;
  isLoading: boolean;
  isPreviewMode: boolean;
  authError: string | null;
  setActiveRoleId: (roleId: string) => void;
  enterPreviewMode: (role: PreviewRoleChoice) => void;
  hasPermission: (permission: string) => boolean;
  hasAnyRole: (allowed: AppRole[]) => boolean;
  refreshAuth: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | undefined>(undefined);

const ACTIVE_ROLE_STORAGE_KEY = 'hostelos_active_role_id';
const PREVIEW_ROLE_STORAGE_KEY = 'hostelos_preview_role';

function readStoredPreviewRole(): PreviewRoleChoice | null {
  if (isSupabaseConfigured) return null;
  try {
    const val = sessionStorage.getItem(PREVIEW_ROLE_STORAGE_KEY);
    if (val === 'hostel_owner' || val === 'resident' || val === 'platform_super_admin') {
      return val;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<Session | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const [roles, setRoles] = React.useState<UserRoleAssignment[]>([]);
  const [previewRole, setPreviewRole] = React.useState<PreviewRoleChoice | null>(() => readStoredPreviewRole());
  const [activeRoleId, setActiveRoleIdState] = React.useState<string | null>(() => {
    try {
      return localStorage.getItem(ACTIVE_ROLE_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [authError, setAuthError] = React.useState<string | null>(null);

  const isPreviewMode = !isSupabaseConfigured && previewRole !== null;

  const loadUserData = React.useCallback(async (userId: string) => {
    if (!isSupabaseConfigured) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setAuthError(null);

    try {
      const [profileRes, rolesRes] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
        supabase
          .from('user_roles')
          .select('*, tenant:tenants(*)')
          .eq('user_id', userId)
          .eq('is_active', true)
          .order('created_at', { ascending: true }),
      ]);

      if (profileRes.error) throw profileRes.error;
      if (rolesRes.error) throw rolesRes.error;

      setProfile((profileRes.data as Profile | null) ?? null);
      const assignedRoles = ((rolesRes.data ?? []) as unknown as UserRoleAssignment[]).map((item) => ({
        ...item,
        tenant: Array.isArray(item.tenant) ? (item.tenant[0] ?? null) : (item.tenant ?? null),
      }));
      setRoles(assignedRoles);

      if (assignedRoles.length > 0) {
        setActiveRoleIdState((prev) => {
          const validPrev = assignedRoles.find((r) => r.id === prev);
          if (validPrev) return validPrev.id;
          const preferred = assignedRoles[0].id;
          try {
            localStorage.setItem(ACTIVE_ROLE_STORAGE_KEY, preferred);
          } catch {
            // ignore
          }
          return preferred;
        });
      } else {
        setActiveRoleIdState(null);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load user permissions';
      setAuthError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!isSupabaseConfigured) {
      setIsLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) {
        setAuthError(error.message);
        setIsLoading(false);
        return;
      }
      setSession(data.session);
      if (data.session?.user) {
        void loadUserData(data.session.user.id);
      } else {
        setIsLoading(false);
      }
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession?.user) {
        void loadUserData(nextSession.user.id);
      } else {
        setProfile(null);
        setRoles([]);
        setActiveRoleIdState(null);
        setIsLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadUserData]);

  const enterPreviewMode = React.useCallback((role: PreviewRoleChoice) => {
    if (isSupabaseConfigured) return;
    setPreviewRole(role);
    try {
      sessionStorage.setItem(PREVIEW_ROLE_STORAGE_KEY, role);
    } catch {
      // ignore
    }
  }, []);

  const setActiveRoleId = React.useCallback(
    (roleId: string) => {
      if (isPreviewMode) {
        const matched = PREVIEW_ROLES.find((r) => r.id === roleId);
        if (matched) {
          enterPreviewMode(matched.role as PreviewRoleChoice);
        }
        return;
      }
      setActiveRoleIdState(roleId);
      try {
        localStorage.setItem(ACTIVE_ROLE_STORAGE_KEY, roleId);
      } catch {
        // ignore
      }
    },
    [isPreviewMode, enterPreviewMode],
  );

  const effectiveRoles = React.useMemo(() => {
    if (isPreviewMode) return PREVIEW_ROLES;
    return roles;
  }, [isPreviewMode, roles]);

  const activeRole = React.useMemo(() => {
    if (isPreviewMode && previewRole) {
      return PREVIEW_ROLES.find((r) => r.role === previewRole) ?? PREVIEW_ROLES[0];
    }
    if (effectiveRoles.length === 0) return null;
    return effectiveRoles.find((r) => r.id === activeRoleId) ?? effectiveRoles[0];
  }, [isPreviewMode, previewRole, effectiveRoles, activeRoleId]);

  const effectiveProfile = React.useMemo(() => {
    if (isPreviewMode && activeRole) return getPreviewProfile(activeRole.role);
    return profile;
  }, [isPreviewMode, activeRole, profile]);

  const effectiveUser = React.useMemo(() => {
    if (isPreviewMode && activeRole) {
      return { id: activeRole.user_id, email: effectiveProfile?.email } as User;
    }
    return session?.user ?? null;
  }, [isPreviewMode, activeRole, effectiveProfile, session]);

  const activeTenant = activeRole?.tenant ?? null;

  const hasPermission = React.useCallback(
    (permission: string) => hasRolePermission(activeRole?.role, permission),
    [activeRole],
  );

  const hasAnyRole = React.useCallback(
    (allowed: AppRole[]) => {
      if (!activeRole) return false;
      return allowed.includes(activeRole.role);
    },
    [activeRole],
  );

  const refreshAuth = React.useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data } = await supabase.auth.getSession();
    setSession(data.session ?? null);
    if (data.session?.user) {
      await loadUserData(data.session.user.id);
    }
  }, [loadUserData]);

  const signOut = React.useCallback(async () => {
    if (isPreviewMode) {
      setPreviewRole(null);
      try {
        sessionStorage.removeItem(PREVIEW_ROLE_STORAGE_KEY);
      } catch {
        // ignore
      }
      return;
    }
    await supabase.auth.signOut();
    try {
      localStorage.removeItem(ACTIVE_ROLE_STORAGE_KEY);
    } catch {
      // ignore
    }
    setSession(null);
    setProfile(null);
    setRoles([]);
    setActiveRoleIdState(null);
  }, [isPreviewMode]);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      session,
      user: effectiveUser,
      profile: effectiveProfile,
      roles: effectiveRoles,
      activeRole,
      activeTenant,
      isLoading,
      isPreviewMode,
      authError,
      setActiveRoleId,
      enterPreviewMode,
      hasPermission,
      hasAnyRole,
      refreshAuth,
      signOut,
    }),
    [
      session,
      effectiveUser,
      effectiveProfile,
      effectiveRoles,
      activeRole,
      activeTenant,
      isLoading,
      isPreviewMode,
      authError,
      setActiveRoleId,
      enterPreviewMode,
      hasPermission,
      hasAnyRole,
      refreshAuth,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
