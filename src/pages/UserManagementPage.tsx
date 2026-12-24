import { useEffect, useState } from 'react';
import { apiService } from '../services/api';
import type { UserProfile, UserRole } from '../types';

const ROLES: UserRole[] = ['Administrator', 'Health Officer', 'Field Worker'];

export function UserManagementPage() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiService
      .getUsers()
      .then((list) => {
        if (active) setUsers(list);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRoleChange = async (userId: string, nextRole: UserRole) => {
    setBusyId(userId);
    setNotice(null);
    try {
      const updated = await apiService.updateUserRole(userId, nextRole);
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      setNotice(`Updated ${updated.name} role to ${updated.role} (in-memory demo state).`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (userId: string) => {
    setBusyId(userId);
    setNotice(null);
    try {
      const updated = await apiService.toggleUserActive(userId);
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      setNotice(
        `${updated.name} marked ${updated.isActive ? 'active' : 'disabled'} (in-memory demo state).`
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            User &amp; Role Management
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Administrator console for assigning role permissions. Changes apply to demo session
            memory only; production RBAC will be enforced by Supabase Auth and FastAPI.
          </p>
        </div>
        <span className="text-xs font-medium text-amber-800">
          Mock user profiles · Not persisted to database
        </span>
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-md border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900"
        >
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-600">Total demo profiles</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {users.length}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-600">Active profiles</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
            {users.filter((u) => u.isActive).length}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-600">Disabled profiles</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-600">
            {users.filter((u) => !u.isActive).length}
          </div>
        </div>
      </div>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {loading ? (
          <div className="h-64 animate-pulse bg-white" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">User profile</th>
                  <th className="px-5 py-3">District scope</th>
                  <th className="px-5 py-3">Assigned role</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Created</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{u.name}</div>
                      <div className="font-mono text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{u.districtScope}</td>
                    <td className="px-5 py-3">
                      <select
                        aria-label={`Change role for ${u.name}`}
                        value={u.role}
                        disabled={busyId === u.id}
                        onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 disabled:opacity-50"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-5 py-3 text-xs font-semibold">
                      <span className={u.isActive ? 'text-emerald-700' : 'text-slate-500'}>
                        {u.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-500">{u.createdAt}</td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => handleToggleActive(u.id)}
                        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                      >
                        {u.isActive ? 'Disable' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
