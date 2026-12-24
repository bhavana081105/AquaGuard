/**
 * Configuration for connecting the frontend to the future external Python FastAPI backend.
 * By default, the prototype runs in mock mode so it works standalone without a running backend.
 */
export const API_CONFIG = {
  baseUrl: (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://localhost:8000',
  useMockApi: (import.meta.env.VITE_USE_MOCK_API as string | undefined) !== 'false',
};
