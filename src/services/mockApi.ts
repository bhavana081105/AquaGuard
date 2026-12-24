import {
  buildSyntheticMapSnapshot,
  FORECAST_MONTH,
  FORECAST_MONTH_LABEL,
  INITIAL_PREDICTION_HISTORY,
  INITIAL_SYNTHETIC_ALERTS,
  INITIAL_UPLOADED_FILES,
  INITIAL_USER_PROFILES,
  OBSERVATION_MONTH,
  SYNTHETIC_FORECAST_MAP,
  SYNTHETIC_MONTHLY_TRENDS,
  SYNTHETIC_VILLAGE_RECORDS,
  TELANGANA_DISTRICTS,
} from '../data/syntheticData';
import type {
  AlertItem,
  AlertStatus,
  AuthUser,
  BatchPredictionResult,
  DashboardStats,
  DistrictRiskSummary,
  ExplainabilityData,
  FeatureContribution,
  ForecastSeries,
  PredictionInput,
  PredictionOutput,
  RiskLevel,
  UploadedFileRecord,
  UserProfile,
  UserRole,
  VillageRecord,
  WaterQualitySummary,
} from '../types';
import { validateCsvContent } from '../utils/csvValidation';

/**
 * In-memory demo session state so user actions (new observations, CSV batches,
 * alert reviews, user role changes) stay consistent across navigation without
 * claiming real database persistence.
 */
let alertsStore: AlertItem[] = INITIAL_SYNTHETIC_ALERTS.map((a) => ({ ...a }));
let recordsStore: VillageRecord[] = SYNTHETIC_VILLAGE_RECORDS.map((r) => ({ ...r }));
let predictionHistoryStore: PredictionOutput[] = INITIAL_PREDICTION_HISTORY.map((p) => ({ ...p }));
let uploadedFilesStore: UploadedFileRecord[] = INITIAL_UPLOADED_FILES.map((f) => ({ ...f }));
let usersStore: UserProfile[] = INITIAL_USER_PROFILES.map((u) => ({ ...u }));

const REQUIRED_HISTORICAL_MONTHS = 2;
const delay = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));

function computeDistrictDistribution(records: VillageRecord[]): DistrictRiskSummary[] {
  return TELANGANA_DISTRICTS.map((district) => {
    const subset = records.filter((r) => r.district === district);
    return {
      district,
      low: subset.filter((r) => r.predictedRisk === 'Low').length,
      medium: subset.filter((r) => r.predictedRisk === 'Medium').length,
      high: subset.filter((r) => r.predictedRisk === 'High').length,
      totalVillages: subset.length,
      predictedCases: subset.reduce((sum, r) => sum + r.predictedCasesNextMonth, 0),
    };
  });
}

function computeWaterQualitySummary(records: VillageRecord[]): WaterQualitySummary[] {
  const total = records.length || 1;
  const avg = (fn: (r: VillageRecord) => number) =>
    Number((records.reduce((s, r) => s + fn(r), 0) / total).toFixed(2));

  return [
    {
      metric: 'Water pH',
      unit: 'pH',
      average: avg((r) => r.waterPh),
      safeReference: '6.5 – 8.5',
      exceedingCount: records.filter((r) => r.waterPh < 6.5 || r.waterPh > 8.5).length,
      totalCount: records.length,
    },
    {
      metric: 'Turbidity',
      unit: 'NTU',
      average: avg((r) => r.turbidityNtu),
      safeReference: '<= 5.0 NTU',
      exceedingCount: records.filter((r) => r.turbidityNtu > 5).length,
      totalCount: records.length,
    },
    {
      metric: 'Total dissolved solids',
      unit: 'mg/L',
      average: Math.round(avg((r) => r.tdsMgL)),
      safeReference: '<= 500 mg/L',
      exceedingCount: records.filter((r) => r.tdsMgL > 500).length,
      totalCount: records.length,
    },
    {
      metric: 'Residual chlorine',
      unit: 'mg/L',
      average: avg((r) => r.residualChlorineMgL),
      safeReference: '>= 0.20 mg/L',
      exceedingCount: records.filter((r) => r.residualChlorineMgL < 0.2).length,
      totalCount: records.length,
    },
    {
      metric: 'E. coli indicator',
      unit: 'MPN/100mL',
      average: avg((r) => r.ecoliMpn),
      safeReference: '0 MPN/100mL',
      exceedingCount: records.filter((r) => r.ecoliMpn > 0).length,
      totalCount: records.length,
    },
  ];
}

function getNextMonthString(yyyyMm: string): string {
  const [yStr, mStr] = yyyyMm.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || !month) return FORECAST_MONTH;
  const date = new Date(year, month, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function getHistoricalMonthCount(
  villageId: string,
  extraMonthCounts?: Record<string, number>
): number {
  const hasSeedHistory = Boolean(SYNTHETIC_FORECAST_MAP[villageId]?.historical.length);
  if (hasSeedHistory) {
    return SYNTHETIC_FORECAST_MAP[villageId].historical.length;
  }
  const uploadedMonths = extraMonthCounts?.[villageId] ?? 0;
  const storedMonths = recordsStore.filter((r) => r.villageId === villageId).length;
  return Math.max(uploadedMonths, storedMonths);
}

/**
 * Generates an explicitly marked MOCK sandbox prediction for UI demonstration.
 * Does NOT run a real ML model; FastAPI will replace this in connected mode.
 * Returns `insufficient_history` if a brand-new village lacks prior monthly observations.
 */
function buildMockSandboxPrediction(
  input: PredictionInput,
  actor?: AuthUser | null,
  submissionSource: 'manual' | 'csv' = 'manual',
  availableHistoricalMonths = REQUIRED_HISTORICAL_MONTHS
): PredictionOutput {
  const forecastMonth = getNextMonthString(input.observationMonth);

  if (availableHistoricalMonths < REQUIRED_HISTORICAL_MONTHS) {
    return {
      id: `MOCK-PRED-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      villageId: input.villageId,
      villageName: input.villageName,
      district: input.district,
      latitude: input.latitude,
      longitude: input.longitude,
      observationMonth: input.observationMonth,
      forecastMonth,
      predictedRisk: null,
      predictedCasesNextMonth: null,
      predictionConfidencePct: null,
      probabilities: null,
      topFeatures: [],
      predictionStatus: 'insufficient_history',
      requiredHistoricalMonths: REQUIRED_HISTORICAL_MONTHS,
      availableHistoricalMonths,
      statusMessage: `Insufficient historical observations (${availableHistoricalMonths} month found; at least ${REQUIRED_HISTORICAL_MONTHS} monthly records are required to compute lag and rolling-window features). Upload prior monthly observations for ${input.villageId} and retry.`,
      submittedByName: actor?.name,
      submittedByEmail: actor?.email,
      submittedByRole: actor?.role,
      submissionSource,
      dataScope: 'Synthetic sandbox',
      isMockResult: true,
      generatedAt: new Date().toISOString(),
    };
  }

  const rawContributions: FeatureContribution[] = [
    {
      feature: 'ecoli_mpn',
      label: 'E. coli concentration',
      valueDisplay: `${input.ecoliMpn} MPN/100mL`,
      contribution: Number(((input.ecoliMpn - 2.5) * 0.022).toFixed(3)),
      direction: input.ecoliMpn >= 2.5 ? 'increases' : 'decreases',
      explanation:
        input.ecoliMpn >= 2.5
          ? 'Illustrative mock rule: elevated E. coli indicator counts shift the synthetic demo risk upward.'
          : 'Illustrative mock rule: low E. coli counts reduce the synthetic demo risk score.',
    },
    {
      feature: 'residual_chlorine_mg_l',
      label: 'Residual chlorine',
      valueDisplay: `${input.residualChlorineMgL.toFixed(2)} mg/L`,
      contribution: Number(((0.35 - input.residualChlorineMgL) * 0.52).toFixed(3)),
      direction: input.residualChlorineMgL < 0.35 ? 'increases' : 'decreases',
      explanation:
        input.residualChlorineMgL < 0.35
          ? 'Illustrative mock rule: lower residual chlorine reduces disinfection margin in this demo scenario.'
          : 'Illustrative mock rule: sufficient residual chlorine moderates simulated risk.',
    },
    {
      feature: 'turbidity_ntu',
      label: 'Water turbidity',
      valueDisplay: `${input.turbidityNtu.toFixed(1)} NTU`,
      contribution: Number(((input.turbidityNtu - 3.0) * 0.041).toFixed(3)),
      direction: input.turbidityNtu >= 3.0 ? 'increases' : 'decreases',
      explanation:
        input.turbidityNtu >= 3.0
          ? 'Illustrative mock rule: higher turbidity increases suspended-matter contribution in the demo output.'
          : 'Illustrative mock rule: clearer water lowers the simulated turbidity factor.',
    },
    {
      feature: 'sanitation_coverage_pct',
      label: 'Sanitation coverage',
      valueDisplay: `${input.sanitationCoveragePct}%`,
      contribution: Number(((70 - input.sanitationCoveragePct) * 0.0062).toFixed(3)),
      direction: input.sanitationCoveragePct < 70 ? 'increases' : 'decreases',
      explanation:
        input.sanitationCoveragePct < 70
          ? 'Illustrative mock rule: lower sanitation coverage increases vulnerability in the sandbox response.'
          : 'Illustrative mock rule: stronger sanitation coverage lowers vulnerability.',
    },
    {
      feature: 'rainfall_mm',
      label: 'Monthly rainfall',
      valueDisplay: `${input.rainfallMm} mm`,
      contribution: Number(((input.rainfallMm - 95) * 0.0014).toFixed(3)),
      direction: input.rainfallMm >= 95 ? 'increases' : 'decreases',
      explanation:
        input.rainfallMm >= 95
          ? 'Illustrative mock rule: heavier monthly rainfall adds runoff risk pressure.'
          : 'Illustrative mock rule: lower rainfall reduces runoff contribution.',
    },
    {
      feature: 'water_supply_interruption_hrs',
      label: 'Supply interruption',
      valueDisplay: `${input.waterSupplyInterruptionHours} hrs/month`,
      contribution: Number(((input.waterSupplyInterruptionHours - 10) * 0.0075).toFixed(3)),
      direction: input.waterSupplyInterruptionHours >= 10 ? 'increases' : 'decreases',
      explanation:
        input.waterSupplyInterruptionHours >= 10
          ? 'Illustrative mock rule: extended supply interruptions raise storage exposure.'
          : 'Illustrative mock rule: reliable supply continuity reduces exposure.',
    },
    {
      feature: 'reported_cases_current',
      label: 'Current-month reported cases',
      valueDisplay: `${input.reportedCasesCurrentMonth} cases`,
      contribution: Number(((input.reportedCasesCurrentMonth - 8) * 0.009).toFixed(3)),
      direction: input.reportedCasesCurrentMonth >= 8 ? 'increases' : 'decreases',
      explanation:
        input.reportedCasesCurrentMonth >= 8
          ? 'Illustrative mock rule: higher baseline cases elevate the next-month demo projection.'
          : 'Illustrative mock rule: lower baseline cases temper the demo projection.',
    },
  ];
  const contributions = rawContributions.sort(
    (a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)
  );

  const compositeScore = contributions.reduce((sum, c) => sum + c.contribution, 0);
  let predictedRisk: RiskLevel = 'Low';
  let probs = { low: 0.81, medium: 0.15, high: 0.04 };
  let caseMultiplier = 1.05;

  if (compositeScore >= 0.45) {
    predictedRisk = 'High';
    probs = { low: 0.07, medium: 0.22, high: 0.71 };
    caseMultiplier = 1.38;
  } else if (compositeScore >= 0.05) {
    predictedRisk = 'Medium';
    probs = { low: 0.22, medium: 0.57, high: 0.21 };
    caseMultiplier = 1.24;
  }

  const predictedCasesNextMonth = Math.max(
    1,
    Math.round(Math.max(2, input.reportedCasesCurrentMonth) * caseMultiplier)
  );
  const predictionConfidencePct = Math.round(Math.max(probs.low, probs.medium, probs.high) * 100);

  return {
    id: `MOCK-PRED-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    villageId: input.villageId,
    villageName: input.villageName,
    district: input.district,
    latitude: input.latitude,
    longitude: input.longitude,
    observationMonth: input.observationMonth,
    forecastMonth,
    predictedRisk,
    predictedCasesNextMonth,
    predictionConfidencePct,
    probabilities: probs,
    topFeatures: contributions.slice(0, 5),
    predictionStatus: 'completed_mock',
    statusMessage: 'Completed using mock sandbox rules (not real ML inference).',
    requiredHistoricalMonths: REQUIRED_HISTORICAL_MONTHS,
    availableHistoricalMonths,
    submittedByName: actor?.name,
    submittedByEmail: actor?.email,
    submittedByRole: actor?.role,
    submissionSource,
    dataScope: 'Synthetic sandbox',
    isMockResult: true,
    generatedAt: new Date().toISOString(),
  };
}

function maybeCreateAlertFromPrediction(
  input: PredictionInput,
  prediction: PredictionOutput
): AlertItem | null {
  if (
    prediction.predictionStatus === 'insufficient_history' ||
    !prediction.predictedRisk ||
    prediction.predictedRisk === 'Low' ||
    prediction.predictedCasesNextMonth === null
  ) {
    return null;
  }

  const newAlert: AlertItem = {
    id: `ALT-MOCK-${Date.now()}-${Math.floor(Math.random() * 100)}`,
    predictionId: prediction.id,
    villageId: input.villageId,
    villageName: input.villageName,
    district: input.district,
    alertDate: new Date().toISOString().slice(0, 10),
    predictedRisk: prediction.predictedRisk,
    predictedCasesNextMonth: prediction.predictedCasesNextMonth,
    triggerSummary: `Derived from mock prediction: E. coli ${input.ecoliMpn} MPN/100mL, turbidity ${input.turbidityNtu.toFixed(1)} NTU, chlorine ${input.residualChlorineMgL.toFixed(2)} mg/L. Not a verified outbreak.`,
    recommendedActions:
      prediction.predictedRisk === 'High'
        ? [
            'Prioritize confirmatory water-quality sampling at primary source.',
            'Review chlorination dosing and supply interruption records.',
            'Flag record for health officer verification before any action.',
          ]
        : [
            'Monitor next monthly water-quality readings closely.',
            'Schedule routine residual chlorine spot-check.',
          ],
    status: 'New',
    source: 'Mock alert (prototype)',
  };

  alertsStore = [newAlert, ...alertsStore];
  return newAlert;
}

function upsertVillageRecordFromPrediction(
  input: PredictionInput,
  prediction: PredictionOutput,
  actor?: AuthUser | null,
  submissionSource: 'manual' | 'csv' = 'manual'
) {
  if (
    prediction.predictionStatus === 'insufficient_history' ||
    !prediction.predictedRisk ||
    prediction.predictedCasesNextMonth === null ||
    prediction.predictionConfidencePct === null ||
    !prediction.probabilities
  ) {
    return;
  }

  const record: VillageRecord = {
    id: `rec-${input.observationMonth}-${input.villageId}`,
    villageId: input.villageId,
    villageName: input.villageName,
    district: input.district,
    latitude: input.latitude,
    longitude: input.longitude,
    observationMonth: input.observationMonth,
    population: input.population,
    waterSourceType: input.waterSourceType,
    rainfallMm: input.rainfallMm,
    temperatureC: input.temperatureC,
    humidityPct: input.humidityPct,
    sanitationCoveragePct: input.sanitationCoveragePct,
    waterSupplyInterruptionHours: input.waterSupplyInterruptionHours,
    stagnantWaterSites: input.stagnantWaterSites,
    waterPh: input.waterPh,
    turbidityNtu: input.turbidityNtu,
    tdsMgL: input.tdsMgL,
    residualChlorineMgL: input.residualChlorineMgL,
    ecoliMpn: input.ecoliMpn,
    reportedCasesCurrentMonth: input.reportedCasesCurrentMonth,
    predictedCasesNextMonth: prediction.predictedCasesNextMonth,
    predictedRisk: prediction.predictedRisk,
    predictionConfidencePct: prediction.predictionConfidencePct,
    probabilities: prediction.probabilities,
    topFeatures: prediction.topFeatures,
    dataScope: 'Synthetic sandbox',
    submittedByEmail: actor?.email,
    submittedByName: actor?.name,
    submittedByRole: actor?.role,
    submissionSource,
  };

  const existingIdx = recordsStore.findIndex(
    (r) => r.villageId === input.villageId && r.observationMonth === input.observationMonth
  );
  if (existingIdx >= 0) {
    recordsStore = recordsStore.map((r, i) => (i === existingIdx ? record : r));
  } else {
    recordsStore = [record, ...recordsStore];
  }
}

export const mockApiService = {
  async getDashboardStats(): Promise<DashboardStats> {
    await delay(100);
    return {
      observationMonth: OBSERVATION_MONTH,
      forecastMonth: FORECAST_MONTH,
      totalVillages: recordsStore.length,
      lowRiskCount: recordsStore.filter((r) => r.predictedRisk === 'Low').length,
      mediumRiskCount: recordsStore.filter((r) => r.predictedRisk === 'Medium').length,
      highRiskCount: recordsStore.filter((r) => r.predictedRisk === 'High').length,
      totalPredictedCasesNextMonth: recordsStore.reduce(
        (sum, r) => sum + r.predictedCasesNextMonth,
        0
      ),
      monthlyTrends: SYNTHETIC_MONTHLY_TRENDS,
      districtDistribution: computeDistrictDistribution(recordsStore),
      waterQualitySummary: computeWaterQualitySummary(recordsStore),
      recentAlerts: alertsStore.slice(0, 5),
      adminSummary: {
        totalUsers: usersStore.length,
        activeUsers: usersStore.filter((u) => u.isActive).length,
        uploadedFilesCount: uploadedFilesStore.length,
        predictionHistoryCount: predictionHistoryStore.length,
      },
    };
  },

  async getVillageRecords(): Promise<VillageRecord[]> {
    await delay(100);
    return recordsStore.map((r) => ({ ...r }));
  },

  async getMapData(observationMonth?: string): Promise<VillageRecord[]> {
    await delay(80);
    const month = observationMonth || OBSERVATION_MONTH;
    if (month === OBSERVATION_MONTH) {
      return recordsStore.map((r) => ({ ...r }));
    }
    return buildSyntheticMapSnapshot(month);
  },

  async submitManualObservation(
    input: PredictionInput,
    actor?: AuthUser | null
  ): Promise<PredictionOutput> {
    await delay(280);
    const availableMonths = getHistoricalMonthCount(input.villageId);
    const prediction = buildMockSandboxPrediction(input, actor, 'manual', availableMonths);
    predictionHistoryStore = [prediction, ...predictionHistoryStore];
    upsertVillageRecordFromPrediction(input, prediction, actor, 'manual');
    maybeCreateAlertFromPrediction(input, prediction);
    return prediction;
  },

  async submitPrediction(
    input: PredictionInput,
    actor?: AuthUser | null
  ): Promise<PredictionOutput> {
    return this.submitManualObservation(input, actor);
  },

  async validateCsv(csvText: string, filename: string, fileSizeBytes: number) {
    await delay(120);
    return validateCsvContent(csvText, filename, fileSizeBytes);
  },

  async submitBatchPredictions(
    validRows: PredictionInput[],
    fileMeta: { filename: string; sizeBytes: number; totalRows: number; invalidRows: number },
    actor?: AuthUser | null
  ): Promise<BatchPredictionResult> {
    await delay(420);

    // Count distinct months per village across uploaded rows
    const villageMonthMap: Record<string, Set<string>> = {};
    for (const row of validRows) {
      if (!villageMonthMap[row.villageId]) villageMonthMap[row.villageId] = new Set();
      villageMonthMap[row.villageId].add(row.observationMonth);
    }
    const extraMonthCounts: Record<string, number> = Object.fromEntries(
      Object.entries(villageMonthMap).map(([id, set]) => [id, set.size])
    );

    const results: PredictionOutput[] = [];
    const alertsGenerated: AlertItem[] = [];

    for (const row of validRows) {
      const availableMonths = getHistoricalMonthCount(row.villageId, extraMonthCounts);
      const pred = buildMockSandboxPrediction(row, actor, 'csv', availableMonths);
      results.push(pred);
      predictionHistoryStore = [pred, ...predictionHistoryStore];
      upsertVillageRecordFromPrediction(row, pred, actor, 'csv');
      const maybeAlert = maybeCreateAlertFromPrediction(row, pred);
      if (maybeAlert) alertsGenerated.push(maybeAlert);
    }

    const months = [...new Set(validRows.map((r) => r.observationMonth))].sort();
    const observationMonthRange =
      months.length === 0
        ? 'N/A'
        : months.length === 1
          ? months[0]
          : `${months[0]} to ${months[months.length - 1]}`;

    const uploadedFile: UploadedFileRecord = {
      id: `FILE-MOCK-${Date.now()}`,
      filename: fileMeta.filename,
      sizeBytes: fileMeta.sizeBytes,
      uploadedByName: actor?.name ?? 'Demo User',
      uploadedByEmail: actor?.email ?? 'demo@research.local',
      uploadedByRole: actor?.role ?? 'Health Officer',
      totalRows: fileMeta.totalRows,
      validRows: validRows.length,
      invalidRows: fileMeta.invalidRows,
      observationMonthRange,
      status: fileMeta.invalidRows > 0 && validRows.length === 0 ? 'Validation errors' : 'Processed (mock)',
      uploadedAt: new Date().toISOString(),
      isMock: true,
    };

    uploadedFilesStore = [uploadedFile, ...uploadedFilesStore];

    return {
      uploadedFile,
      results,
      alertsGenerated,
      summary: {
        total: results.length,
        high: results.filter((r) => r.predictedRisk === 'High').length,
        medium: results.filter((r) => r.predictedRisk === 'Medium').length,
        low: results.filter((r) => r.predictedRisk === 'Low').length,
        insufficientHistory: results.filter((r) => r.predictionStatus === 'insufficient_history')
          .length,
      },
    };
  },

  async getPredictionHistory(filterEmail?: string): Promise<PredictionOutput[]> {
    await delay(90);
    if (!filterEmail) return predictionHistoryStore.map((p) => ({ ...p }));
    return predictionHistoryStore
      .filter((p) => p.submittedByEmail === filterEmail)
      .map((p) => ({ ...p }));
  },

  async getUploadedFiles(): Promise<UploadedFileRecord[]> {
    await delay(90);
    return uploadedFilesStore.map((f) => ({ ...f }));
  },

  async deleteUploadedFile(fileId: string): Promise<void> {
    await delay(80);
    uploadedFilesStore = uploadedFilesStore.filter((f) => f.id !== fileId);
  },

  async getPredictionExplanation(villageId?: string): Promise<ExplainabilityData> {
    await delay(110);
    const target =
      (villageId && recordsStore.find((r) => r.villageId === villageId)) ||
      recordsStore.find((r) => r.predictedRisk === 'High') ||
      recordsStore[0];

    const topPositive = target.topFeatures.filter((f) => f.contribution > 0).slice(0, 2);
    const topNegative = target.topFeatures.filter((f) => f.contribution < 0).slice(0, 2);

    const positiveText =
      topPositive.length > 0
        ? `Risk-increasing factors are led by ${topPositive.map((f) => f.label.toLowerCase()).join(' and ')}.`
        : 'No major upward risk drivers exceeded the synthetic baseline in this observation.';
    const negativeText =
      topNegative.length > 0
        ? `Protective downward factors include ${topNegative.map((f) => f.label.toLowerCase()).join(' and ')}.`
        : 'Protective parameters are currently below the synthetic reference threshold.';

    return {
      villageId: target.villageId,
      villageName: target.villageName,
      district: target.district,
      observationMonth: target.observationMonth,
      forecastMonth: FORECAST_MONTH_LABEL,
      predictedRisk: target.predictedRisk,
      predictedCasesNextMonth: target.predictedCasesNextMonth,
      predictionConfidencePct: target.predictionConfidencePct,
      baseRiskScore: 0.34,
      probabilities: target.probabilities,
      contributions: target.topFeatures,
      summary: `${positiveText} ${negativeText} Note: All contribution values shown here are mock sample explanations representing the planned SHAP output structure from the external FastAPI service.`,
      isMockData: true,
    };
  },

  async getForecasts(villageId?: string): Promise<{
    villages: { villageId: string; villageName: string; district: string; predictedRisk: RiskLevel }[];
    selected: ForecastSeries;
  }> {
    await delay(100);
    const villages = recordsStore
      .filter((r) => SYNTHETIC_FORECAST_MAP[r.villageId])
      .map((r) => ({
        villageId: r.villageId,
        villageName: r.villageName,
        district: r.district,
        predictedRisk: r.predictedRisk,
      }));
    const selectedId =
      villageId && SYNTHETIC_FORECAST_MAP[villageId]
        ? villageId
        : SYNTHETIC_VILLAGE_RECORDS[4].villageId;
    return {
      villages,
      selected: SYNTHETIC_FORECAST_MAP[selectedId],
    };
  },

  async getAlerts(): Promise<AlertItem[]> {
    await delay(90);
    return alertsStore.map((a) => ({ ...a }));
  },

  async updateAlertStatus(alertId: string, status: AlertStatus): Promise<AlertItem> {
    await delay(80);
    alertsStore = alertsStore.map((alert) =>
      alert.id === alertId ? { ...alert, status } : alert
    );
    const updated = alertsStore.find((a) => a.id === alertId);
    if (!updated) {
      throw new Error(`Alert ${alertId} not found`);
    }
    return { ...updated };
  },

  async getUsers(): Promise<UserProfile[]> {
    await delay(90);
    return usersStore.map((u) => ({ ...u }));
  },

  async updateUserRole(userId: string, role: UserRole): Promise<UserProfile> {
    await delay(80);
    usersStore = usersStore.map((u) => (u.id === userId ? { ...u, role } : u));
    const updated = usersStore.find((u) => u.id === userId);
    if (!updated) throw new Error(`User ${userId} not found`);
    return { ...updated };
  },

  async toggleUserActive(userId: string): Promise<UserProfile> {
    await delay(80);
    usersStore = usersStore.map((u) => (u.id === userId ? { ...u, isActive: !u.isActive } : u));
    const updated = usersStore.find((u) => u.id === userId);
    if (!updated) throw new Error(`User ${userId} not found`);
    return { ...updated };
  },
};
