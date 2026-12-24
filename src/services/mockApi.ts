import {
  FORECAST_MONTH,
  FORECAST_MONTH_LABEL,
  INITIAL_SYNTHETIC_ALERTS,
  OBSERVATION_MONTH,
  SYNTHETIC_FORECAST_MAP,
  SYNTHETIC_MONTHLY_TRENDS,
  SYNTHETIC_VILLAGE_RECORDS,
  TELANGANA_DISTRICTS,
} from '../data/syntheticData';
import type {
  AlertItem,
  AlertStatus,
  DashboardStats,
  DistrictRiskSummary,
  ExplainabilityData,
  FeatureContribution,
  ForecastSeries,
  PredictionInput,
  PredictionOutput,
  RiskLevel,
  VillageRecord,
  WaterQualitySummary,
} from '../types';

/**
 * In-memory prototype state so user actions (alert status updates,
 * new synthetic prediction checks) persist across page navigation within the session.
 */
let alertsStore: AlertItem[] = INITIAL_SYNTHETIC_ALERTS.map((a) => ({ ...a }));
let recordsStore: VillageRecord[] = SYNTHETIC_VILLAGE_RECORDS.map((r) => ({ ...r }));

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
  const date = new Date(year, month, 1); // JS months are 0-indexed, so passing month advances by 1
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Generates an explicitly marked MOCK sandbox response for UI demonstration only.
 * Does NOT perform real ML inference; the external FastAPI backend will replace this.
 */
function buildMockSandboxPrediction(input: PredictionInput): PredictionOutput {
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

  // Simple deterministic sandbox tier mapping strictly for mock UI display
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
    id: `MOCK-PRED-${Date.now()}`,
    villageId: input.villageId,
    villageName: input.villageName,
    district: input.district,
    observationMonth: input.observationMonth,
    forecastMonth: getNextMonthString(input.observationMonth),
    predictedRisk,
    predictedCasesNextMonth,
    predictionConfidencePct,
    probabilities: probs,
    topFeatures: contributions.slice(0, 5),
    dataScope: 'Synthetic sandbox',
    isMockResult: true,
    generatedAt: new Date().toISOString(),
  };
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
    };
  },

  async getVillageRecords(): Promise<VillageRecord[]> {
    await delay(100);
    return recordsStore.map((r) => ({ ...r }));
  },

  async getMapData(): Promise<VillageRecord[]> {
    await delay(80);
    return recordsStore.map((r) => ({ ...r }));
  },

  async submitPrediction(input: PredictionInput): Promise<PredictionOutput> {
    await delay(320);
    return buildMockSandboxPrediction(input);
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
    const villages = recordsStore.map((r) => ({
      villageId: r.villageId,
      villageName: r.villageName,
      district: r.district,
      predictedRisk: r.predictedRisk,
    }));
    const selectedId =
      villageId && SYNTHETIC_FORECAST_MAP[villageId] ? villageId : recordsStore[4].villageId;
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
};
