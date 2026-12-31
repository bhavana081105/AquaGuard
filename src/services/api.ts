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
import { isSupabaseConfigured, supabase } from '../lib/supabase';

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
export interface WeeklyPredictionResponse {
  status: string;
  message: string;
  predictions: {
    village_id: string;
    week_start: string;
    predicted_risk: 'Low' | 'Medium' | 'High';
    probability_low: number;
    probability_medium: number;
    probability_high: number;
    probability_sum: number;
  }[];
  explanations: {
    village_id: string;
    week_start: string;
    predicted_risk: string;
    explained_class: string;
    top_factors: {
      feature: string;
      shap_value: number;
      direction: string;
    }[];
  }[];
  persistence?: {
    enabled: boolean;
    saved: boolean;
    batch_id?: string;
    message: string;
  };
  metadata: {
    selected_model: string;
    schema_version?: string | null;
    history_latest_week: string;
    new_observation_start: string;
    new_observation_end: string;
    history_rows: number;
    new_observation_rows: number;
    prediction_rows: number;
    raw_feature_count: number;
    transformed_feature_count: number;
    class_names: string[];
    training_data_note?: string | null;
    warning: string;
  };
}

function formatInferenceErrorDetail(rawError: unknown): string {
  if (typeof rawError !== 'string') return '';
  const cleaned = rawError.trim();
  if (!cleaned) return '';

  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const valueErrorLine = [...lines]
    .reverse()
    .find((line) => /^(ValueError|FileNotFoundError|RuntimeError):/.test(line));

  if (valueErrorLine) return valueErrorLine;

  const tail = lines.slice(-3).join(' ');
  return tail.length > 400 ? `${tail.slice(0, 400)}...` : tail;
}

export async function predictWeeklyCsv(
  file: File
): Promise<WeeklyPredictionResponse> {
  const baseUrl = API_CONFIG.baseUrl.replace(/\/$/, '');
  const endpoint = `${baseUrl}/predict`;
  const formData = new FormData();
  formData.append('file', file);

  let accessToken: string | null = null;
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token) {
      throw new Error('Your Supabase session has expired. Please sign in again before submitting weekly data.');
    }
    accessToken = data.session.access_token;
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: formData,
    });
  } catch {
    throw new Error(
      `Unable to reach the prediction API at ${endpoint}. Make sure the FastAPI server is running and allows requests from this origin.`
    );
  }

  if (!response.ok) {
    const error = await response.json().catch(() => null);
    const detail = error?.detail;

    if (typeof detail === 'string' && detail.trim()) {
      throw new Error(detail);
    }

    if (detail && typeof detail === 'object') {
      const message =
        typeof detail.message === 'string' && detail.message.trim()
          ? detail.message.trim()
          : 'Weekly prediction request failed.';
      const diagnostic = formatInferenceErrorDetail(detail.error);
      throw new Error(diagnostic ? `${message} ${diagnostic}` : message);
    }

    throw new Error(
      `Weekly prediction request failed (HTTP ${response.status}).`
    );
  }

  return response.json() as Promise<WeeklyPredictionResponse>;
}