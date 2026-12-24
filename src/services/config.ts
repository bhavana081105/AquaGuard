import type { DataSourceMode } from '../types';

/**
 * Configuration for connecting the frontend to the future external Python FastAPI backend.
 * By default, the prototype runs in mock mode so it works standalone without a running backend.
 * Never place Supabase service-role keys, DB passwords, or private secrets here.
 */
export const API_CONFIG = {
  baseUrl: (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://localhost:8000',
  useMockApi: (import.meta.env.VITE_USE_MOCK_API as string | undefined) !== 'false',
  get dataSourceMode(): DataSourceMode {
    return this.useMockApi ? 'mock' : 'fastapi';
  },
  get dataSourceLabel(): string {
    return this.useMockApi
      ? 'Demo mode — mock data'
      : 'Connected mode — FastAPI backend';
  },
};
