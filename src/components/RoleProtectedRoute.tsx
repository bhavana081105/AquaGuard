import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { canAccessRoute } from '../utils/rbac';

export function RoleProtectedRoute({
  requiredPath,
  children,
}: {
  requiredPath: string;
  children: React.ReactNode;
}) {
  const { user } = useAuth();

  if (!user) return null;

  if (!canAccessRoute(user.role, requiredPath)) {
    return (
      <div className="mx-auto max-w-xl rounded-lg border border-slate-200 bg-white p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-xl font-semibold text-slate-900">
          Access restricted for {user.role}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Your current demo role does not have permission to open this section. This frontend guard
          demonstrates role separation only — actual authorization must be enforced server-side by
          FastAPI and Supabase.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            to="/dashboard"
            className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
          >
            Return to dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
