import type {
  AlertItem,
  AlertStatus,
  AuthUser,
  BatchPredictionResult,
  CsvValidationResult,
  DashboardStats,
  ExplainabilityData,
  ForecastSeries,
  PredictionInput,
  PredictionOutput,
  RiskLevel,
  UploadedFileRecord,
  UserProfile,
  UserRole,
  VillageRecord,
} from '../types';
import { API_CONFIG } from './config';
import { mockApiService } from './mockApi';

/**
 * Future FastAPI backend HTTP client.
 * Configure VITE_API_BASE_URL (default: http://localhost:8000) and set
 * VITE_USE_MOCK_API=false once the external Python FastAPI + Supabase service is running.
 *
 * Authentication, authorization, ML inference, feature engineering (38 engineered features),
 * CSV persistence, and PostgreSQL read/write operations will be enforced by FastAPI + Supabase.
 * No Supabase service-role keys or database passwords exist in frontend code.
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

  getMapData(observationMonth?: string): Promise<VillageRecord[]> {
    const query = observationMonth
      ? `?observation_month=${encodeURIComponent(observationMonth)}`
      : '';
    return httpRequest<VillageRecord[]>(`/api/map/villages${query}`);
  },

  submitManualObservation(
    input: PredictionInput,
    _actor?: AuthUser | null
  ): Promise<PredictionOutput> {
    return httpRequest<PredictionOutput>('/api/observations/submit', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  submitPrediction(
    input: PredictionInput,
    _actor?: AuthUser | null
  ): Promise<PredictionOutput> {
    return httpRequest<PredictionOutput>('/api/predict', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  validateCsv(
    csvText: string,
    filename: string,
    fileSizeBytes: number
  ): Promise<CsvValidationResult> {
    return httpRequest<CsvValidationResult>('/api/uploads/csv/validate', {
      method: 'POST',
      body: JSON.stringify({ csv_text: csvText, filename, file_size_bytes: fileSizeBytes }),
    });
  },

  submitBatchPredictions(
    validRows: PredictionInput[],
    fileMeta: { filename: string; sizeBytes: number; totalRows: number; invalidRows: number },
    _actor?: AuthUser | null
  ): Promise<BatchPredictionResult> {
    return httpRequest<BatchPredictionResult>('/api/predict/batch', {
      method: 'POST',
      body: JSON.stringify({ rows: validRows, file_meta: fileMeta }),
    });
  },

  getPredictionHistory(filterEmail?: string): Promise<PredictionOutput[]> {
    const query = filterEmail ? `?submitted_by=${encodeURIComponent(filterEmail)}` : '';
    return httpRequest<PredictionOutput[]>(`/api/predictions/history${query}`);
  },

  getUploadedFiles(): Promise<UploadedFileRecord[]> {
    return httpRequest<UploadedFileRecord[]>('/api/uploads');
  },

  deleteUploadedFile(fileId: string): Promise<void> {
    return httpRequest<void>(`/api/uploads/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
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

  getUsers(): Promise<UserProfile[]> {
    return httpRequest<UserProfile[]>('/api/admin/users');
  },

  updateUserRole(userId: string, role: UserRole): Promise<UserProfile> {
    return httpRequest<UserProfile>(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  },

  toggleUserActive(userId: string): Promise<UserProfile> {
    return httpRequest<UserProfile>(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
    });
  },
};

/**
 * Typed auth service interface ready for future Supabase Auth integration.
 */
export const authServiceConfig = {
  provider: API_CONFIG.useMockApi ? 'Demo mock authentication' : 'Supabase Auth (via FastAPI)',
};

export const apiService = API_CONFIG.useMockApi ? mockApiService : fastApiService;
