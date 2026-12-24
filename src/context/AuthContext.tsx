import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { AuthUser, UserRole } from '../types';

const STORAGE_KEY = 'rwr_mock_auth_user';
const ALLOWED_ROLES: readonly UserRole[] = [
  'Administrator',
  'Health Officer',
  'Field Worker',
];

export type AuthMode = 'supabase' | 'mock';

interface ProfileRow {
  id: string;
  name: string;
  email: string;
  role: string;
  district_scope: string;
  is_active: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  authMode: AuthMode;
  authError: string | null;
  clearAuthError: () => void;
  login: (params: {
    email: string;
    password: string;
    role?: UserRole;
  }) => Promise<void>;
  signup: (params: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
  }) => Promise<void>;
  demoLogin: (role?: UserRole) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isValidUserRole(value: unknown): value is UserRole {
  return (
    typeof value === 'string' &&
    ALLOWED_ROLES.includes(value as UserRole)
  );
}

function loadStoredMockUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthUser>;
    if (!parsed || typeof parsed.id !== 'string' || !isValidUserRole(parsed.role)) {
      return null;
    }
    return parsed as AuthUser;
  } catch {
    return null;
  }
}

function formatSupabaseAuthError(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : '';
  const lower = message.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'Invalid email or password. Please check your credentials and try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Your email address has not been confirmed yet. Please check your inbox or contact your administrator.';
  }
  if (lower.includes('too many requests') || lower.includes('rate limit')) {
    return 'Too many sign-in attempts. Please wait a moment and try again.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Unable to reach the authentication service. Please check your connection and Supabase configuration.';
  }
  if (lower.includes('user is banned') || lower.includes('disabled')) {
    return 'This account has been disabled. Please contact your administrator.';
  }

  return 'Unable to sign in. Please verify your credentials and try again.';
}

type ProfileValidationResult =
  | { ok: true; user: AuthUser }
  | { ok: false; message: string };

/**
 * Fetches the authenticated user's authoritative profile from `public.profiles`.
 * Never trusts client-selected roles or Auth user_metadata for authorization.
 */
async function fetchAndValidateProfile(
  userId: string
): Promise<ProfileValidationResult> {
  if (!supabase) {
    return { ok: false, message: 'Supabase authentication is not configured.' };
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, email, role, district_scope, is_active')
    .eq('id', userId)
    .maybeSingle<ProfileRow>();

  if (error) {
    return {
      ok: false,
      message:
        'Unable to verify your user profile from the database. Please try again or contact your administrator.',
    };
  }

  if (!data) {
    return {
      ok: false,
      message:
        'No user profile was found for this account. Contact your administrator to provision access.',
    };
  }

  if (data.is_active !== true) {
    return {
      ok: false,
      message:
        'Your account is inactive. Please contact your administrator to restore access.',
    };
  }

  if (!isValidUserRole(data.role)) {
    return {
      ok: false,
      message:
        'Your account does not have a valid assigned role. Please contact your administrator.',
    };
  }

  if (!data.email || !data.email.trim()) {
    return {
      ok: false,
      message:
        'Your user profile is missing a valid email address. Please contact your administrator.',
    };
  }

  return {
    ok: true,
    user: {
      id: data.id,
      name: data.name?.trim() || data.email.split('@')[0],
      email: data.email.trim(),
      role: data.role,
      districtScope: data.district_scope?.trim() || 'Unassigned',
      isDemo: false,
    },
  };
}

/**
 * Authentication provider using Supabase Auth when configured via env vars,
 * with automatic fallback to local mock authentication for demo mode.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const authMode: AuthMode = isSupabaseConfigured && supabase ? 'supabase' : 'mock';
  const [user, setUser] = useState<AuthUser | null>(() =>
    authMode === 'mock' ? loadStoredMockUser() : null
  );
  const [loading, setLoading] = useState<boolean>(authMode === 'supabase');
  const [authError, setAuthError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const profileRequestIdRef = useRef(0);
  const inLoginFlowRef = useRef(false);
  const rejectingSessionRef = useRef(false);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const persistMockUser = useCallback((next: AuthUser | null) => {
    setUser(next);
    try {
      if (next) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, []);

  const rejectSupabaseSession = useCallback(async (message: string, requestId: number) => {
    if (!mountedRef.current || requestId !== profileRequestIdRef.current) {
      return;
    }
    setUser(null);
    setAuthError(message);
    setLoading(false);

    if (supabase) {
      rejectingSessionRef.current = true;
      try {
        await supabase.auth.signOut();
      } catch {
        // Local state is already cleared even if signOut request fails
      } finally {
        rejectingSessionRef.current = false;
      }
    }
  }, []);

  const syncSupabaseSessionUser = useCallback(
    async (userId: string, requestId: number, clearPreviousError: boolean) => {
      const result = await fetchAndValidateProfile(userId);
      if (!mountedRef.current || requestId !== profileRequestIdRef.current) {
        return result;
      }

      if (!result.ok) {
        await rejectSupabaseSession(result.message, requestId);
        return result;
      }

      setUser(result.user);
      if (clearPreviousError) {
        setAuthError(null);
      }
      setLoading(false);
      return result;
    },
    [rejectSupabaseSession]
  );

  useEffect(() => {
    mountedRef.current = true;

    if (authMode !== 'supabase' || !supabase) {
      setLoading(false);
      return () => {
        mountedRef.current = false;
      };
    }

    const client = supabase;
    let initialBootstrapDone = false;

    const bootstrapSession = async () => {
      const requestId = ++profileRequestIdRef.current;
      try {
        const { data, error } = await client.auth.getSession();
        if (!mountedRef.current || requestId !== profileRequestIdRef.current) {
          return;
        }
        if (error) {
          setUser(null);
          setAuthError('Unable to restore your session. Please sign in again.');
          setLoading(false);
          return;
        }
        if (!data.session?.user) {
          setUser(null);
          setLoading(false);
          return;
        }
        await syncSupabaseSessionUser(data.session.user.id, requestId, true);
      } catch {
        if (!mountedRef.current || requestId !== profileRequestIdRef.current) {
          return;
        }
        setUser(null);
        setAuthError('Unable to restore your session. Please sign in again.');
        setLoading(false);
      } finally {
        initialBootstrapDone = true;
      }
    };

    void bootstrapSession();

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (!mountedRef.current) return;

      if (event === 'SIGNED_OUT' || !session?.user) {
        // Do not wipe authError or bump requestId when signOut is triggered by our own rejection
        if (!inLoginFlowRef.current && !rejectingSessionRef.current) {
          profileRequestIdRef.current += 1;
          setUser(null);
          if (initialBootstrapDone) {
            setLoading(false);
          }
        }
        return;
      }

      // Skip redundant fetch when login() is already validating the newly signed-in user
      if (inLoginFlowRef.current && event === 'SIGNED_IN') {
        return;
      }

      // Defer profile query off the auth callback stack to avoid Supabase client lock deadlocks
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        const userId = session.user.id;
        const shouldClearError = event === 'SIGNED_IN';
        window.setTimeout(() => {
          if (!mountedRef.current) return;
          if (inLoginFlowRef.current && event === 'SIGNED_IN') return;
          const requestId = ++profileRequestIdRef.current;
          void syncSupabaseSessionUser(userId, requestId, shouldClearError);
        }, 0);
      }
    });

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, [authMode, syncSupabaseSessionUser]);

  const login = useCallback(
    async ({
      email,
      password,
      role,
    }: {
      email: string;
      password: string;
      role?: UserRole;
    }) => {
      const normalizedEmail = email.trim();
      if (!normalizedEmail || !password) {
        throw new Error('Please enter both email and password.');
      }

      if (authMode === 'supabase' && supabase) {
        setAuthError(null);
        inLoginFlowRef.current = true;
        const requestId = ++profileRequestIdRef.current;

        try {
          const { data, error } = await supabase.auth.signInWithPassword({
            email: normalizedEmail,
            password,
          });

          if (error) {
            const friendly = formatSupabaseAuthError(error);
            if (mountedRef.current) {
              setAuthError(friendly);
            }
            throw new Error(friendly);
          }

          if (!data.user) {
            const message = 'Authentication succeeded without a valid user session. Please try again.';
            await rejectSupabaseSession(message, requestId);
            throw new Error(message);
          }

          const result = await syncSupabaseSessionUser(data.user.id, requestId, true);
          if (!result.ok) {
            throw new Error(result.message);
          }
        } finally {
          inLoginFlowRef.current = false;
        }
        return;
      }

      // Mock fallback (only when Supabase env vars are not configured)
      const selectedRole: UserRole = role && isValidUserRole(role) ? role : 'Health Officer';
      await new Promise((resolve) => setTimeout(resolve, 250));
      const displayName = normalizedEmail
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());

      setAuthError(null);
      persistMockUser({
        id: `mock-user-${selectedRole.toLowerCase().replace(/\s+/g, '-')}`,
        name: displayName || 'Research User',
        email: normalizedEmail,
        role: selectedRole,
        districtScope:
          selectedRole === 'Field Worker'
            ? 'Khammam (synthetic)'
            : 'All Telangana districts (synthetic)',
        isDemo: false,
      });
    },
    [authMode, persistMockUser, rejectSupabaseSession, syncSupabaseSessionUser]
  );

  const signup = useCallback(
    async ({
      name,
      email,
      password,
      role,
    }: {
      name: string;
      email: string;
      password: string;
      role: UserRole;
    }) => {
      if (authMode === 'supabase') {
        throw new Error(
          'Public self-registration is disabled. Contact your administrator for an account.'
        );
      }

      if (!name.trim()) {
        throw new Error('Please enter your full name.');
      }
      if (!email.trim() || !email.includes('@')) {
        throw new Error('Please enter a valid email address.');
      }
      if (password.length < 6) {
        throw new Error('Password must be at least 6 characters.');
      }
      await new Promise((resolve) => setTimeout(resolve, 250));

      setAuthError(null);
      persistMockUser({
        id: `mock-user-${Date.now()}`,
        name: name.trim(),
        email: email.trim(),
        role,
        districtScope:
          role === 'Field Worker'
            ? 'Khammam (synthetic)'
            : 'All Telangana districts (synthetic)',
        isDemo: false,
      });
    },
    [authMode, persistMockUser]
  );

  const demoLogin = useCallback(
    async (role: UserRole = 'Health Officer') => {
      if (authMode === 'supabase') {
        throw new Error('Demo login is only available in mock mode.');
      }

      await new Promise((resolve) => setTimeout(resolve, 200));
      setAuthError(null);
      persistMockUser({
        id: 'mock-demo-user',
        name:
          role === 'Administrator'
            ? 'Demo Admin'
            : role === 'Field Worker'
              ? 'Demo Field Worker'
              : 'Demo Health Officer',
        email: `${role.toLowerCase().replace(/\s+/g, '.')}@demo.research.local`,
        role,
        districtScope: 'All Telangana districts (synthetic)',
        isDemo: true,
      });
    },
    [authMode, persistMockUser]
  );

  const logout = useCallback(async () => {
    profileRequestIdRef.current += 1;
    setAuthError(null);

    if (authMode === 'supabase' && supabase) {
      setUser(null);
      setLoading(false);
      try {
        await supabase.auth.signOut();
      } catch {
        // Local session state is already cleared
      }
      return;
    }

    persistMockUser(null);
  }, [authMode, persistMockUser]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      authMode,
      authError,
      clearAuthError,
      login,
      signup,
      demoLogin,
      logout,
    }),
    [user, loading, authMode, authError, clearAuthError, login, signup, demoLogin, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
