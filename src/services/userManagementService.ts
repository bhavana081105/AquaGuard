import { getSupabaseClient } from '../lib/supabase';
import type { UserProfile, UserRole } from '../types';

export const ALLOWED_USER_ROLES: readonly UserRole[] = [
  'Administrator',
  'Health Officer',
  'Field Worker',
];

const PROFILE_SELECT_COLUMNS =
  'id, name, email, role, district_scope, district_scopes, is_active, created_at';

interface ProfileDbRow {
  id: string;
  name: string;
  email: string;
  role: string;
  district_scope: string;
  district_scopes: string[] | null;
  is_active: boolean;
  created_at: string;
}

function isValidUserRole(value: unknown): value is UserRole {
  return (
    typeof value === 'string' &&
    ALLOWED_USER_ROLES.includes(value as UserRole)
  );
}

function assertValidUserId(userId: string): string {
  const trimmed = userId.trim();
  if (!trimmed) {
    throw new Error('A valid user ID is required.');
  }
  return trimmed;
}

function formatIsoDate(value: string): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value.slice(0, 10);
  }
  return parsed.toISOString().slice(0, 10);
}

/**
 * Normalizes a list of district identifiers:
 * - trims whitespace and removes empty values
 * - deduplicates while preserving order
 * - collapses any list containing 'ALL' to ['ALL']
 */
export function normalizeDistrictScopes(scopes: string[]): string[] {
  const cleaned = scopes
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  if (cleaned.some((item) => item.toUpperCase() === 'ALL')) {
    return ['ALL'];
  }

  return Array.from(new Set(cleaned));
}

/**
 * Builds a consistent human-readable `district_scope` display label
 * from a normalized `district_scopes` array.
 */
export function formatDistrictScopeLabel(scopes: string[]): string {
  const normalized = normalizeDistrictScopes(scopes);
  if (normalized.length === 0) return 'Unassigned';
  if (normalized.length === 1 && normalized[0] === 'ALL') {
    return 'All Telangana districts';
  }
  return normalized.join(', ');
}

function mapProfileRowToUserProfile(row: ProfileDbRow): UserProfile {
  if (!isValidUserRole(row.role)) {
    throw new Error(
      `Profile "${row.email}" has an unrecognized role "${row.role}".`
    );
  }

  const districtScopes = Array.isArray(row.district_scopes)
    ? normalizeDistrictScopes(row.district_scopes)
    : [];

  return {
    id: row.id,
    name: row.name?.trim() || row.email.split('@')[0],
    email: row.email.trim(),
    role: row.role,
    districtScope: row.district_scope?.trim() || formatDistrictScopeLabel(districtScopes),
    districtScopes,
    isActive: row.is_active === true,
    createdAt: formatIsoDate(row.created_at),
    source: 'Database',
  };
}

function formatSupabaseProfileError(error: unknown, fallback: string): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : '';
  const lower = message.toLowerCase();

  if (code === '42501' || lower.includes('permission denied') || lower.includes('row-level security')) {
    return 'Permission denied. Only active Administrators can view or modify user profiles.';
  }
  if (code === 'PGRST116') {
    return 'The requested user profile could not be updated. It may not exist or your account lacks permission.';
  }
  if (lower.includes('only administrators')) {
    return 'Only active Administrators may modify user roles, active status, or district scopes.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Unable to reach Supabase. Please check your connection and try again.';
  }

  return message || fallback;
}

/**
 * Fetches all user profiles from `public.profiles`.
 * Relies on the caller's authenticated Supabase session and database RLS.
 */
export async function fetchAllProfiles(): Promise<UserProfile[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('profiles')
    .select(PROFILE_SELECT_COLUMNS)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(
      formatSupabaseProfileError(error, 'Failed to load user profiles from Supabase.')
    );
  }

  return ((data ?? []) as ProfileDbRow[]).map(mapProfileRowToUserProfile);
}

/**
 * Updates an existing user's role in `public.profiles`.
 * Never uses a service-role key; authorized exclusively via RLS.
 */
export async function updateUserRole(
  userId: string,
  role: UserRole
): Promise<UserProfile> {
  const validId = assertValidUserId(userId);
  if (!isValidUserRole(role)) {
    throw new Error('Selected role must be Administrator, Health Officer, or Field Worker.');
  }

  const client = getSupabaseClient();
  const { data, error } = await client
    .from('profiles')
    .update({ role })
    .eq('id', validId)
    .select(PROFILE_SELECT_COLUMNS)
    .single<ProfileDbRow>();

  if (error || !data) {
    throw new Error(
      formatSupabaseProfileError(error, 'Failed to update user role in Supabase.')
    );
  }

  return mapProfileRowToUserProfile(data);
}

/**
 * Activates or deactivates an existing user in `public.profiles`.
 */
export async function updateUserActiveStatus(
  userId: string,
  isActive: boolean
): Promise<UserProfile> {
  const validId = assertValidUserId(userId);
  if (typeof isActive !== 'boolean') {
    throw new Error('Account active status must be a boolean value.');
  }

  const client = getSupabaseClient();
  const { data, error } = await client
    .from('profiles')
    .update({ is_active: isActive })
    .eq('id', validId)
    .select(PROFILE_SELECT_COLUMNS)
    .single<ProfileDbRow>();

  if (error || !data) {
    throw new Error(
      formatSupabaseProfileError(
        error,
        'Failed to update account status in Supabase.'
      )
    );
  }

  return mapProfileRowToUserProfile(data);
}

/**
 * Updates an existing user's `district_scope` and `district_scopes` in `public.profiles`.
 */
export async function updateUserDistrictScope(
  userId: string,
  params: {
    districtScopes: string[];
    districtScope?: string;
  }
): Promise<UserProfile> {
  const validId = assertValidUserId(userId);
  const normalizedScopes = normalizeDistrictScopes(params.districtScopes);
  const scopeLabel =
    params.districtScope?.trim() || formatDistrictScopeLabel(normalizedScopes);

  const client = getSupabaseClient();
  const { data, error } = await client
    .from('profiles')
    .update({
      district_scope: scopeLabel,
      district_scopes: normalizedScopes,
    })
    .eq('id', validId)
    .select(PROFILE_SELECT_COLUMNS)
    .single<ProfileDbRow>();

  if (error || !data) {
    throw new Error(
      formatSupabaseProfileError(
        error,
        'Failed to update district assignment in Supabase.'
      )
    );
  }

  return mapProfileRowToUserProfile(data);
}
