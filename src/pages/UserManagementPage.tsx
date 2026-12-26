import { Fragment, useCallback, useEffect, useState } from 'react';
import { Check, MapPin, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { TELANGANA_DISTRICTS } from '../data/syntheticData';
import { isSupabaseConfigured } from '../lib/supabase';
import { apiService } from '../services/api';
import {
  ALLOWED_USER_ROLES,
  fetchAllProfiles,
  formatDistrictScopeLabel,
  normalizeDistrictScopes,
  updateUserActiveStatus,
  updateUserDistrictScope,
  updateUserRole,
} from '../services/userManagementService';
import type { UserProfile, UserRole } from '../types';

const ROLES: readonly UserRole[] = ALLOWED_USER_ROLES;

function deriveInitialScopes(profile: UserProfile): string[] {
  if (Array.isArray(profile.districtScopes) && profile.districtScopes.length > 0) {
    return normalizeDistrictScopes(profile.districtScopes);
  }
  const label = profile.districtScope?.trim() ?? '';
  if (!label || label.toLowerCase() === 'unassigned') return [];
  if (label.toLowerCase().includes('all')) return ['ALL'];
  return normalizeDistrictScopes(
    TELANGANA_DISTRICTS.filter((district) =>
      label.toLowerCase().includes(district.toLowerCase())
    )
  );
}

export function UserManagementPage() {
  const { user: currentUser, authMode } = useAuth();
  const isSupabaseMode = authMode === 'supabase' && isSupabaseConfigured;

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Inline district assignment editor state
  const [editingDistrictUserId, setEditingDistrictUserId] = useState<string | null>(null);
  const [draftScopes, setDraftScopes] = useState<string[]>([]);
  const [draftScopeLabel, setDraftScopeLabel] = useState('');
  const [customLabelTouched, setCustomLabelTouched] = useState(false);

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = isSupabaseMode
        ? await fetchAllProfiles()
        : await apiService.getUsers();
      setUsers(list);
    } catch (err) {
      setUsers([]);
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to load user profiles. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, [isSupabaseMode]);

  useEffect(() => {
    if (!currentUser || currentUser.role !== 'Administrator') {
      setLoading(false);
      return;
    }
    void loadProfiles();
  }, [currentUser, loadProfiles]);

  // Extra frontend safeguard alongside RoleProtectedRoute; RLS remains the real security boundary.
  if (!currentUser || currentUser.role !== 'Administrator') {
    return (
      <div className="mx-auto max-w-xl rounded-lg border border-slate-200 bg-white p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-xl font-semibold text-slate-900">
          Administrator access required
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Only active Administrators can view or update user profiles. Database Row-Level Security
          enforces this restriction on the server.
        </p>
      </div>
    );
  }

  const handleRoleChange = async (targetUser: UserProfile, nextRole: UserRole) => {
    if (targetUser.role === nextRole) return;
    if (targetUser.id === currentUser.id) {
      setActionError('You cannot change your own role.');
      return;
    }

    setBusyId(targetUser.id);
    setNotice(null);
    setActionError(null);
    try {
      const updated = isSupabaseMode
        ? await updateUserRole(targetUser.id, nextRole)
        : await apiService.updateUserRole(targetUser.id, nextRole);
      setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? updated : u)));
      setNotice(
        isSupabaseMode
          ? `Updated ${updated.name}'s role to ${updated.role}.`
          : `Updated ${updated.name} role to ${updated.role} (in-memory demo state).`
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : `Failed to update ${targetUser.name}'s role.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (targetUser: UserProfile) => {
    if (targetUser.id === currentUser.id) {
      setActionError('You cannot deactivate your own account.');
      return;
    }

    const nextActive = !targetUser.isActive;
    setBusyId(targetUser.id);
    setNotice(null);
    setActionError(null);
    try {
      const updated = isSupabaseMode
        ? await updateUserActiveStatus(targetUser.id, nextActive)
        : await apiService.toggleUserActive(targetUser.id);
      setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? updated : u)));
      setNotice(
        isSupabaseMode
          ? `${updated.name} is now ${updated.isActive ? 'active' : 'disabled'}.`
          : `${updated.name} marked ${updated.isActive ? 'active' : 'disabled'} (in-memory demo state).`
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : `Failed to update ${targetUser.name}'s account status.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const openDistrictEditor = (targetUser: UserProfile) => {
    const initialScopes = deriveInitialScopes(targetUser);
    setEditingDistrictUserId(targetUser.id);
    setDraftScopes(initialScopes);
    setDraftScopeLabel(targetUser.districtScope || formatDistrictScopeLabel(initialScopes));
    setCustomLabelTouched(false);
    setNotice(null);
    setActionError(null);
  };

  const closeDistrictEditor = () => {
    setEditingDistrictUserId(null);
    setDraftScopes([]);
    setDraftScopeLabel('');
    setCustomLabelTouched(false);
  };

  const updateDraftScopes = (nextScopes: string[]) => {
    const normalized = normalizeDistrictScopes(nextScopes);
    setDraftScopes(normalized);
    if (!customLabelTouched) {
      setDraftScopeLabel(formatDistrictScopeLabel(normalized));
    }
  };

  const handleToggleAllDistricts = (checked: boolean) => {
    if (checked) {
      updateDraftScopes(['ALL']);
    } else {
      updateDraftScopes([]);
    }
  };

  const handleToggleDistrict = (district: string, checked: boolean) => {
    const withoutAll = draftScopes.filter((item) => item !== 'ALL');
    if (checked) {
      updateDraftScopes([...withoutAll, district]);
    } else {
      updateDraftScopes(withoutAll.filter((item) => item !== district));
    }
  };

  const handleSaveDistricts = async (targetUser: UserProfile) => {
    const normalized = normalizeDistrictScopes(draftScopes);
    const label = draftScopeLabel.trim() || formatDistrictScopeLabel(normalized);

    setBusyId(targetUser.id);
    setNotice(null);
    setActionError(null);
    try {
      if (isSupabaseMode) {
        const updated = await updateUserDistrictScope(targetUser.id, {
          districtScopes: normalized,
          districtScope: label,
        });
        setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? updated : u)));
        setNotice(`Updated district scope for ${updated.name} to "${updated.districtScope}".`);
      } else {
        const updated: UserProfile = {
          ...targetUser,
          districtScopes: normalized,
          districtScope: `${label} (synthetic)`,
        };
        setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? updated : u)));
        setNotice(
          `Updated district scope for ${updated.name} to "${updated.districtScope}" (in-memory demo state).`
        );
      }
      closeDistrictEditor();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : `Failed to update district scope for ${targetUser.name}.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const activeCount = users.filter((u) => u.isActive).length;
  const disabledCount = users.length - activeCount;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            User &amp; Role Management
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isSupabaseMode
              ? 'Administrator console for managing user roles, account status, and district access scopes. Updates are persisted in Supabase and enforced by database Row-Level Security.'
              : 'Administrator console for assigning role permissions. Changes apply to demo session memory only; production RBAC will be enforced by Supabase Auth and FastAPI.'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {isSupabaseMode ? (
            <span className="text-xs font-medium text-teal-800">
              Supabase profiles · RLS enforced
            </span>
          ) : (
            <span className="text-xs font-medium text-amber-800">
              Mock user profiles · Not persisted to database
            </span>
          )}
          <button
            type="button"
            disabled={loading || busyId !== null}
            onClick={() => void loadProfiles()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-md border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900"
        >
          <span>{notice}</span>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setNotice(null)}
            className="text-teal-700 hover:text-teal-950"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800"
        >
          <span>{actionError}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setActionError(null)}
            className="text-red-700 hover:text-red-950"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-600">
            {isSupabaseMode ? 'Total profiles' : 'Total demo profiles'}
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {loading ? '—' : users.length}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-600">Active profiles</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
            {loading ? '—' : activeCount}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-600">Disabled profiles</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-600">
            {loading ? '—' : disabledCount}
          </div>
        </div>
      </div>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {loading ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 text-sm text-slate-500">
            <div
              className="h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700"
              aria-hidden="true"
            />
            <span>Loading user profiles...</span>
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
            <p className="max-w-md text-sm font-medium text-red-700">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadProfiles()}
              className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
            >
              Retry
            </button>
          </div>
        ) : users.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-600">
            No user profiles were found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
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
                {users.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  const isBusy = busyId === u.id;
                  const isEditingDistricts = editingDistrictUserId === u.id;
                  const isAllSelected = draftScopes.includes('ALL');
                  const extraDistricts = normalizeDistrictScopes([
                    ...(u.districtScopes ?? []),
                    ...draftScopes,
                  ]).filter(
                    (scope) =>
                      scope !== 'ALL' &&
                      !(TELANGANA_DISTRICTS as readonly string[]).includes(scope)
                  );
                  const districtOptions = [
                    ...TELANGANA_DISTRICTS,
                    ...extraDistricts,
                  ];

                  return (
                    <Fragment key={u.id}>
                      <tr className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-900">{u.name}</span>
                            {isSelf && (
                              <span className="text-[11px] font-semibold text-teal-700">
                                (You)
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-xs text-slate-500">{u.email}</div>
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600">
                          <div className="flex items-center justify-between gap-2">
                            <span>{u.districtScope}</span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                isEditingDistricts
                                  ? closeDistrictEditor()
                                  : openDistrictEditor(u)
                              }
                              className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                            >
                              <MapPin className="h-3 w-3 text-teal-700" aria-hidden="true" />
                              <span>{isEditingDistricts ? 'Close' : 'Edit'}</span>
                            </button>
                          </div>
                        </td>
                        <td className="px-5 py-3">
                          <select
                            aria-label={`Change role for ${u.name}`}
                            title={
                              isSelf
                                ? 'You cannot change your own role.'
                                : undefined
                            }
                            value={u.role}
                            disabled={isBusy || isSelf}
                            onChange={(e) =>
                              void handleRoleChange(u, e.target.value as UserRole)
                            }
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-60"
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
                        <td className="px-5 py-3 font-mono text-xs text-slate-500">
                          {u.createdAt}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <button
                            type="button"
                            title={
                              isSelf
                                ? 'You cannot deactivate your own account.'
                                : undefined
                            }
                            disabled={isBusy || isSelf}
                            onClick={() => void handleToggleActive(u)}
                            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                          >
                            {isBusy
                              ? 'Saving...'
                              : u.isActive
                                ? 'Disable'
                                : 'Activate'}
                          </button>
                        </td>
                      </tr>

                      {isEditingDistricts && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={6} className="px-5 py-4">
                            <div className="space-y-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <h2 className="text-xs font-semibold text-slate-900">
                                    Edit district assignment for {u.name}
                                  </h2>
                                  <p className="mt-0.5 text-xs text-slate-600">
                                    Choose All districts for statewide access, select specific
                                    districts, or leave all unchecked for Unassigned.
                                  </p>
                                </div>
                                <div className="text-xs font-mono text-slate-500">
                                  Scopes: {draftScopes.length > 0 ? draftScopes.join(', ') : 'none'}
                                </div>
                              </div>

                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                <label className="flex cursor-pointer items-center gap-2 rounded-md border border-teal-200 bg-teal-50/60 px-3 py-2 text-xs font-semibold text-teal-900">
                                  <input
                                    type="checkbox"
                                    checked={isAllSelected}
                                    disabled={isBusy}
                                    onChange={(e) => handleToggleAllDistricts(e.target.checked)}
                                    className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                                  />
                                  <span>All Telangana districts (ALL)</span>
                                </label>

                                {districtOptions.map((district) => {
                                  const checked =
                                    !isAllSelected && draftScopes.includes(district);
                                  return (
                                    <label
                                      key={district}
                                      className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium ${
                                        isAllSelected
                                          ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                                          : 'cursor-pointer border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        disabled={isBusy || isAllSelected}
                                        onChange={(e) =>
                                          handleToggleDistrict(district, e.target.checked)
                                        }
                                        className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-700 disabled:opacity-50"
                                      />
                                      <span>{district}</span>
                                    </label>
                                  );
                                })}
                              </div>

                              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                                <div className="w-full max-w-md">
                                  <label
                                    htmlFor={`district-label-${u.id}`}
                                    className="block text-xs font-semibold text-slate-700"
                                  >
                                    Display label (district_scope)
                                  </label>
                                  <input
                                    id={`district-label-${u.id}`}
                                    type="text"
                                    value={draftScopeLabel}
                                    disabled={isBusy}
                                    onChange={(e) => {
                                      setCustomLabelTouched(true);
                                      setDraftScopeLabel(e.target.value);
                                    }}
                                    placeholder="e.g. Khammam, Nalgonda"
                                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 disabled:opacity-50"
                                  />
                                </div>

                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={closeDistrictEditor}
                                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleSaveDistricts(u)}
                                    className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
                                  >
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>{isBusy ? 'Saving...' : 'Save districts'}</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
