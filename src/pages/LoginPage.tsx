import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Droplets, Lock, Mail, User, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types';

const ROLES: UserRole[] = ['Administrator', 'Health Officer', 'Field Worker'];

export function LoginPage() {
  const { authMode, authError, clearAuthError, login, signup, demoLogin } = useAuth();
  const navigate = useNavigate();
  const isSupabaseMode = authMode === 'supabase';

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState(isSupabaseMode ? '' : 'officer@research-demo.local');
  const [password, setPassword] = useState(isSupabaseMode ? '' : 'prototype123');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<UserRole>('Health Officer');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleError = error ?? authError;

  const switchMode = (nextMode: 'signin' | 'signup') => {
    if (isSupabaseMode) return;
    setMode(nextMode);
    setError(null);
    clearAuthError();
    if (nextMode === 'signup' && email === 'officer@research-demo.local') {
      setEmail('');
      setPassword('');
    }
  };

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    clearAuthError();
    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }
    setLoading(true);
    try {
      await login(
        isSupabaseMode ? { email, password } : { email, password, role }
      );
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    if (isSupabaseMode) return;
    setError(null);
    clearAuthError();
    if (!name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await signup({ name, email, password, role });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    if (isSupabaseMode) return;
    setError(null);
    clearAuthError();
    setLoading(true);
    try {
      await demoLogin(role);
      navigate('/dashboard', { replace: true });
    } catch {
      setError('Demo login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Subtle disclaimer strip */}
      <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-950">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
          Research prototype using synthetic data. Not for real-world public health decisions.
        </span>
      </div>

      <div className="mx-auto flex w-full max-w-4xl flex-1 items-center px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid w-full grid-cols-1 overflow-hidden rounded-xl border border-slate-200 bg-white lg:grid-cols-12">
          {/* Left panel: Logo only */}
          <div className="flex items-center justify-center bg-slate-900 p-10 lg:col-span-5 lg:p-12">
            <div
              className="flex h-24 w-24 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-sm"
              aria-label="Application logo"
            >
              <Droplets className="h-12 w-12" aria-hidden="true" />
            </div>
          </div>

          {/* Right panel: Sign in box (or Sign in / Sign up in mock mode) */}
          <div className="p-8 lg:col-span-7 lg:p-10">
            {isSupabaseMode ? (
              <div>
                <h1 className="text-lg font-semibold text-slate-900">Sign in</h1>
                <p className="mt-1 text-xs text-slate-600">
                  Use your assigned account credentials. Your role and access scope are loaded
                  from your database profile.
                </p>
              </div>
            ) : (
              <div
                className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1"
                role="tablist"
                aria-label="Authentication mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signin'}
                  onClick={() => switchMode('signin')}
                  className={`rounded-md py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                    mode === 'signin'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  onClick={() => switchMode('signup')}
                  className={`rounded-md py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                    mode === 'signup'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign up
                </button>
              </div>
            )}

            <form
              onSubmit={isSupabaseMode || mode === 'signin' ? handleSignIn : handleSignUp}
              className="mt-6 space-y-4"
            >
              {/* Role selector (mock mode only) */}
              {!isSupabaseMode && (
                <fieldset>
                  <legend className="text-xs font-semibold text-slate-700">Role</legend>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {ROLES.map((item) => {
                      const active = role === item;
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setRole(item)}
                          className={`rounded-md border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                            active
                              ? 'border-teal-700 bg-teal-50 text-teal-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {item}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              {!isSupabaseMode && mode === 'signup' && (
                <div>
                  <label htmlFor="signup-name" className="block text-xs font-semibold text-slate-700">
                    Full name
                  </label>
                  <div className="relative mt-1.5">
                    <User
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="signup-name"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700">
                  Email address
                </label>
                <div className="relative mt-1.5">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required={isSupabaseMode}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (authError) clearAuthError();
                    }}
                    placeholder="name@institution.edu"
                    className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700">
                  Password
                </label>
                <div className="relative mt-1.5">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type="password"
                    autoComplete={
                      isSupabaseMode || mode === 'signin' ? 'current-password' : 'new-password'
                    }
                    required={isSupabaseMode}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (authError) clearAuthError();
                    }}
                    placeholder={
                      isSupabaseMode || mode === 'signin'
                        ? 'Enter password'
                        : 'Minimum 6 characters'
                    }
                    className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                </div>
              </div>

              {!isSupabaseMode && mode === 'signup' && (
                <div>
                  <label
                    htmlFor="signup-confirm-password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Confirm password
                  </label>
                  <div className="relative mt-1.5">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="signup-confirm-password"
                      type="password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                    />
                  </div>
                </div>
              )}

              {visibleError && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
                >
                  {visibleError}
                </div>
              )}

              <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
                >
                  {loading
                    ? isSupabaseMode || mode === 'signin'
                      ? 'Signing in...'
                      : 'Creating account...'
                    : isSupabaseMode || mode === 'signin'
                      ? 'Sign in'
                      : 'Sign up'}
                </button>
                {!isSupabaseMode && mode === 'signin' && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleDemoLogin}
                    className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
                  >
                    <UserCheck className="h-4 w-4 text-teal-700" aria-hidden="true" />
                    <span>Demo login</span>
                  </button>
                )}
              </div>

              {isSupabaseMode && (
                <p className="pt-1 text-xs text-slate-500">
                  Accounts are managed by an Administrator. If you need access or your account is
                  inactive, contact your system administrator.
                </p>
              )}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
