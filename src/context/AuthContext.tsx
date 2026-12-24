import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { AuthUser, UserRole } from '../types';

const STORAGE_KEY = 'rwr_mock_auth_user';

interface AuthContextValue {
  user: AuthUser | null;
  login: (params: { email: string; password: string; role: UserRole }) => Promise<void>;
  signup: (params: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
  }) => Promise<void>;
  demoLogin: (role?: UserRole) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function loadStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

/**
 * Mock authentication provider prepared for future Supabase Auth integration.
 * Replace `login`, `signup`, `demoLogin`, and `logout` with Supabase Auth client methods
 * when connecting to the external backend environment.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => loadStoredUser());

  const persistUser = (next: AuthUser | null) => {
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
  };

  const login = async ({
    email,
    password,
    role,
  }: {
    email: string;
    password: string;
    role: UserRole;
  }) => {
    if (!email.trim() || !password.trim()) {
      throw new Error('Please enter both email and password.');
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
    const displayName = email
      .split('@')[0]
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

    persistUser({
      id: `mock-user-${role.toLowerCase().replace(/\s+/g, '-')}`,
      name: displayName || 'Research User',
      email: email.trim(),
      role,
      districtScope: role === 'Field Worker' ? 'Khammam (synthetic)' : 'All Telangana districts (synthetic)',
      isDemo: false,
    });
  };

  const signup = async ({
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

    persistUser({
      id: `mock-user-${Date.now()}`,
      name: name.trim(),
      email: email.trim(),
      role,
      districtScope: role === 'Field Worker' ? 'Khammam (synthetic)' : 'All Telangana districts (synthetic)',
      isDemo: false,
    });
  };

  const demoLogin = async (role: UserRole = 'Health Officer') => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    persistUser({
      id: 'mock-demo-user',
      name: role === 'Administrator' ? 'Demo Admin' : role === 'Field Worker' ? 'Demo Field Worker' : 'Demo Health Officer',
      email: `${role.toLowerCase().replace(/\s+/g, '.')}@demo.research.local`,
      role,
      districtScope: 'All Telangana districts (synthetic)',
      isDemo: true,
    });
  };

  const logout = () => {
    persistUser(null);
  };

  const value = useMemo<AuthContextValue>(
    () => ({ user, login, signup, demoLogin, logout }),
    [user]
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
