import type {
  AlertItem,
  AlertStatus,
  DashboardStats,
  ExplainabilityData,
  ForecastSeries,
  PredictionInput,
  PredictionOutput,
  RiskLevel,
  VillageRecord,
} from '../types';
import { API_CONFIG } from './config';
import { mockApiService } from './mockApi';

/**
 * Future FastAPI backend HTTP client.
 * Configure VITE_API_BASE_URL (default: http://localhost:8000) and set
 * VITE_USE_MOCK_API=false once the external Python FastAPI + Supabase service is running.
 *
 * Prediction components never connect directly to Supabase; FastAPI handles both
 * ML inference and PostgreSQL read/write operations.
 */
async function httpRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const url = `${API_CONFIG.baseUrl.replace(/\/$/, '')}${path}`;
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!response.ok) {
    const message = await response.text().catch(() => response.statusText);
    throw new Error(`API error (${response.status}): ${message}`);
  }

  return response.json() as Promise<T>;
}

export const fastApiService = {
  getDashboardStats(): Promise<DashboardStats> {
    return httpRequest<DashboardStats>('/api/dashboard/stats');
  },

  getVillageRecords(): Promise<VillageRecord[]> {
    return httpRequest<VillageRecord[]>('/api/villages/records');
  },

  getMapData(): Promise<VillageRecord[]> {
    return httpRequest<VillageRecord[]>('/api/map/villages');
  },

  submitPrediction(input: PredictionInput): Promise<PredictionOutput> {
    return httpRequest<PredictionOutput>('/api/predict', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  getPredictionExplanation(villageId?: string): Promise<ExplainabilityData> {
    const query = villageId ? `?village_id=${encodeURIComponent(villageId)}` : '';
    return httpRequest<ExplainabilityData>(`/api/explainability${query}`);
  },

  getForecasts(villageId?: string): Promise<{
    villages: { villageId: string; villageName: string; district: string; predictedRisk: RiskLevel }[];
    selected: ForecastSeries;
  }> {
    const query = villageId ? `?village_id=${encodeURIComponent(villageId)}` : '';
    return httpRequest(`/api/forecasts${query}`);
  },

  getAlerts(): Promise<AlertItem[]> {
    return httpRequest<AlertItem[]>('/api/alerts');
  },

  updateAlertStatus(alertId: string, status: AlertStatus): Promise<AlertItem> {
    return httpRequest<AlertItem>(`/api/alerts/${encodeURIComponent(alertId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
};

/**
 * Active API client used by all application pages.
 * Automatically switches between mock prototype data and external FastAPI endpoints.
 */
export const apiService = API_CONFIG.useMockApi ? mockApiService : fastApiService;
