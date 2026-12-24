import type { UserRole } from '../types';

export interface RolePermissions {
  role: UserRole;
  allowedRoutes: string[];
  canManageUsers: boolean;
  canManageDatasets: boolean;
  canViewAllRecords: boolean;
  canManageAlerts: boolean;
  canViewAlerts: boolean;
  canViewMap: boolean;
  canViewExplainability: boolean;
  canViewForecasting: boolean;
  canSubmitData: boolean;
  canUploadCsv: boolean;
}

export const ROLE_PERMISSIONS: Record<UserRole, RolePermissions> = {
  Administrator: {
    role: 'Administrator',
    allowedRoutes: [
      '/dashboard',
      '/map',
      '/predict',
      '/explainability',
      '/forecasting',
      '/alerts',
      '/records',
      '/datasets',
      '/users',
      '/about',
    ],
    canManageUsers: true,
    canManageDatasets: true,
    canViewAllRecords: true,
    canManageAlerts: true,
    canViewAlerts: true,
    canViewMap: true,
    canViewExplainability: true,
    canViewForecasting: true,
    canSubmitData: true,
    canUploadCsv: true,
  },
  'Health Officer': {
    role: 'Health Officer',
    allowedRoutes: [
      '/dashboard',
      '/map',
      '/predict',
      '/explainability',
      '/forecasting',
      '/alerts',
      '/records',
      '/about',
    ],
    canManageUsers: false,
    canManageDatasets: false,
    canViewAllRecords: true,
    canManageAlerts: true,
    canViewAlerts: true,
    canViewMap: true,
    canViewExplainability: true,
    canViewForecasting: true,
    canSubmitData: true,
    canUploadCsv: true,
  },
  'Field Worker': {
    role: 'Field Worker',
    allowedRoutes: ['/dashboard', '/predict', '/records', '/about'],
    canManageUsers: false,
    canManageDatasets: false,
    canViewAllRecords: false,
    canManageAlerts: false,
    canViewAlerts: false,
    canViewMap: false,
    canViewExplainability: false,
    canViewForecasting: false,
    canSubmitData: true,
    canUploadCsv: true,
  },
};

export function canAccessRoute(role: UserRole | undefined, pathname: string): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role].allowedRoutes.includes(pathname);
}

export function getDefaultHomeForRole(_role: UserRole): string {
  return '/dashboard';
}

export function getRoleSummaryText(role: UserRole): string {
  switch (role) {
    case 'Administrator':
      return 'Full access to users, uploaded datasets, village records, predictions, explanations, and alerts.';
    case 'Health Officer':
      return 'District risk monitoring, geospatial map, observations, CSV uploads, predictions, SHAP explanations, and alert review.';
    case 'Field Worker':
      return 'Simplified view for manual entry, CSV uploads, prediction submission, and tracking your own submitted records.';
  }
}
