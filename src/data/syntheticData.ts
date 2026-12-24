import type {
  AlertItem,
  FeatureContribution,
  ForecastSeries,
  MonthlyHistoricalPoint,
  MonthlyRiskTrend,
  PredictionOutput,
  RiskLevel,
  UploadedFileRecord,
  UserProfile,
  VillageRecord,
  WaterSourceType,
} from '../types';

export const TELANGANA_DISTRICTS = [
  'Adilabad',
  'Khammam',
  'Mahabubnagar',
  'Nalgonda',
  'Nizamabad',
  'Warangal',
] as const;

export const WATER_SOURCE_TYPES: WaterSourceType[] = [
  'Piped Supply',
  'Borewell',
  'Hand Pump',
  'Open Well',
  'Surface Tank',
];

export const OBSERVATION_MONTH = '2026-03';
export const FORECAST_MONTH = '2026-04';
export const FORECAST_MONTH_LABEL = 'Apr 2026';

const HISTORY_MONTHS: { month: string; label: string; seasonalFactor: number; rainBase: number }[] = [
  { month: '2025-04', label: 'Apr 2025', seasonalFactor: 0.78, rainBase: 28 },
  { month: '2025-05', label: 'May 2025', seasonalFactor: 0.85, rainBase: 46 },
  { month: '2025-06', label: 'Jun 2025', seasonalFactor: 1.15, rainBase: 142 },
  { month: '2025-07', label: 'Jul 2025', seasonalFactor: 1.48, rainBase: 225 },
  { month: '2025-08', label: 'Aug 2025', seasonalFactor: 1.56, rainBase: 248 },
  { month: '2025-09', label: 'Sep 2025', seasonalFactor: 1.38, rainBase: 178 },
  { month: '2025-10', label: 'Oct 2025', seasonalFactor: 1.12, rainBase: 92 },
  { month: '2025-11', label: 'Nov 2025', seasonalFactor: 0.82, rainBase: 24 },
  { month: '2025-12', label: 'Dec 2025', seasonalFactor: 0.68, rainBase: 11 },
  { month: '2026-01', label: 'Jan 2026', seasonalFactor: 0.64, rainBase: 8 },
  { month: '2026-02', label: 'Feb 2026', seasonalFactor: 0.72, rainBase: 14 },
  { month: '2026-03', label: 'Mar 2026', seasonalFactor: 0.96, rainBase: 36 },
];

interface SeedVillageSpec {
  idx: number;
  district: string;
  lat: number;
  lng: number;
  population: number;
  source: WaterSourceType;
  risk: RiskLevel;
  rainfall: number;
  temp: number;
  humidity: number;
  sanitation: number;
  interruption: number;
  stagnant: number;
  ph: number;
  turbidity: number;
  tds: number;
  chlorine: number;
  ecoli: number;
  currentCases: number;
  predictedCases: number;
  confidence: number;
  probs: { low: number; medium: number; high: number };
}

/**
 * Explicitly synthetic village profiles centered across Telangana, India.
 * All names, coordinates, water quality measurements, and case counts are fictional.
 */
const VILLAGE_SEEDS: SeedVillageSpec[] = [
  // Adilabad
  {
    idx: 1, district: 'Adilabad', lat: 19.6712, lng: 78.5324, population: 3420,
    source: 'Open Well', risk: 'High', rainfall: 196, temp: 31.4, humidity: 78,
    sanitation: 44, interruption: 26, stagnant: 11, ph: 6.1, turbidity: 8.6, tds: 745,
    chlorine: 0.08, ecoli: 18, currentCases: 24, predictedCases: 33, confidence: 84,
    probs: { low: 0.06, medium: 0.21, high: 0.73 },
  },
  {
    idx: 2, district: 'Adilabad', lat: 19.4425, lng: 78.8141, population: 2180,
    source: 'Hand Pump', risk: 'Medium', rainfall: 118, temp: 30.8, humidity: 69,
    sanitation: 61, interruption: 12, stagnant: 5, ph: 6.8, turbidity: 4.7, tds: 560,
    chlorine: 0.22, ecoli: 5, currentCases: 11, predictedCases: 15, confidence: 76,
    probs: { low: 0.22, medium: 0.59, high: 0.19 },
  },
  {
    idx: 3, district: 'Adilabad', lat: 19.2186, lng: 78.6512, population: 4120,
    source: 'Piped Supply', risk: 'Low', rainfall: 62, temp: 29.5, humidity: 58,
    sanitation: 86, interruption: 3, stagnant: 1, ph: 7.2, turbidity: 1.4, tds: 310,
    chlorine: 0.52, ecoli: 0, currentCases: 3, predictedCases: 3, confidence: 89,
    probs: { low: 0.86, medium: 0.11, high: 0.03 },
  },
  {
    idx: 4, district: 'Adilabad', lat: 19.5189, lng: 79.2248, population: 2890,
    source: 'Surface Tank', risk: 'High', rainfall: 212, temp: 31.9, humidity: 81,
    sanitation: 48, interruption: 22, stagnant: 9, ph: 6.2, turbidity: 7.9, tds: 690,
    chlorine: 0.10, ecoli: 14, currentCases: 19, predictedCases: 28, confidence: 81,
    probs: { low: 0.08, medium: 0.24, high: 0.68 },
  },

  // Khammam
  {
    idx: 5, district: 'Khammam', lat: 17.2473, lng: 80.1514, population: 4650,
    source: 'Surface Tank', risk: 'High', rainfall: 228, temp: 32.6, humidity: 83,
    sanitation: 42, interruption: 28, stagnant: 12, ph: 6.0, turbidity: 9.2, tds: 780,
    chlorine: 0.05, ecoli: 22, currentCases: 29, predictedCases: 41, confidence: 86,
    probs: { low: 0.04, medium: 0.17, high: 0.79 },
  },
  {
    idx: 6, district: 'Khammam', lat: 17.5234, lng: 80.4215, population: 3110,
    source: 'Borewell', risk: 'Medium', rainfall: 132, temp: 31.1, humidity: 72,
    sanitation: 59, interruption: 14, stagnant: 6, ph: 6.7, turbidity: 5.1, tds: 595,
    chlorine: 0.19, ecoli: 6, currentCases: 13, predictedCases: 17, confidence: 74,
    probs: { low: 0.20, medium: 0.56, high: 0.24 },
  },
  {
    idx: 7, district: 'Khammam', lat: 17.0182, lng: 80.6192, population: 3790,
    source: 'Piped Supply', risk: 'Low', rainfall: 74, temp: 30.2, humidity: 61,
    sanitation: 83, interruption: 4, stagnant: 2, ph: 7.3, turbidity: 1.8, tds: 340,
    chlorine: 0.48, ecoli: 0, currentCases: 4, predictedCases: 4, confidence: 87,
    probs: { low: 0.82, medium: 0.14, high: 0.04 },
  },
  {
    idx: 8, district: 'Khammam', lat: 17.7104, lng: 80.8931, population: 2540,
    source: 'Open Well', risk: 'Medium', rainfall: 144, temp: 31.5, humidity: 74,
    sanitation: 56, interruption: 16, stagnant: 7, ph: 6.6, turbidity: 5.4, tds: 615,
    chlorine: 0.17, ecoli: 7, currentCases: 14, predictedCases: 19, confidence: 73,
    probs: { low: 0.18, medium: 0.54, high: 0.28 },
  },

  // Mahabubnagar
  {
    idx: 9, district: 'Mahabubnagar', lat: 16.7488, lng: 78.0035, population: 3280,
    source: 'Borewell', risk: 'Low', rainfall: 54, temp: 32.1, humidity: 49,
    sanitation: 79, interruption: 5, stagnant: 1, ph: 7.1, turbidity: 1.9, tds: 385,
    chlorine: 0.44, ecoli: 0, currentCases: 4, predictedCases: 5, confidence: 85,
    probs: { low: 0.79, medium: 0.17, high: 0.04 },
  },
  {
    idx: 10, district: 'Mahabubnagar', lat: 16.4321, lng: 77.7812, population: 2760,
    source: 'Hand Pump', risk: 'Medium', rainfall: 108, temp: 32.8, humidity: 64,
    sanitation: 58, interruption: 15, stagnant: 5, ph: 7.9, turbidity: 4.5, tds: 640,
    chlorine: 0.20, ecoli: 4, currentCases: 10, predictedCases: 14, confidence: 72,
    probs: { low: 0.24, medium: 0.57, high: 0.19 },
  },
  {
    idx: 11, district: 'Mahabubnagar', lat: 16.2194, lng: 78.2845, population: 2210,
    source: 'Open Well', risk: 'High', rainfall: 174, temp: 33.2, humidity: 73,
    sanitation: 46, interruption: 24, stagnant: 8, ph: 8.3, turbidity: 7.4, tds: 825,
    chlorine: 0.09, ecoli: 15, currentCases: 21, predictedCases: 29, confidence: 80,
    probs: { low: 0.09, medium: 0.25, high: 0.66 },
  },
  {
    idx: 12, district: 'Mahabubnagar', lat: 16.9218, lng: 77.6194, population: 3940,
    source: 'Piped Supply', risk: 'Low', rainfall: 48, temp: 31.6, humidity: 46,
    sanitation: 88, interruption: 2, stagnant: 1, ph: 7.2, turbidity: 1.2, tds: 290,
    chlorine: 0.56, ecoli: 0, currentCases: 2, predictedCases: 2, confidence: 91,
    probs: { low: 0.90, medium: 0.08, high: 0.02 },
  },

  // Nalgonda
  {
    idx: 13, district: 'Nalgonda', lat: 17.0575, lng: 79.2684, population: 4320,
    source: 'Borewell', risk: 'Medium', rainfall: 112, temp: 33.0, humidity: 62,
    sanitation: 62, interruption: 13, stagnant: 4, ph: 8.1, turbidity: 4.8, tds: 695,
    chlorine: 0.21, ecoli: 5, currentCases: 12, predictedCases: 16, confidence: 75,
    probs: { low: 0.21, medium: 0.58, high: 0.21 },
  },
  {
    idx: 14, district: 'Nalgonda', lat: 16.8142, lng: 79.5612, population: 3050,
    source: 'Open Well', risk: 'High', rainfall: 189, temp: 33.4, humidity: 76,
    sanitation: 43, interruption: 27, stagnant: 10, ph: 8.5, turbidity: 8.1, tds: 870,
    chlorine: 0.07, ecoli: 19, currentCases: 25, predictedCases: 34, confidence: 83,
    probs: { low: 0.05, medium: 0.22, high: 0.73 },
  },
  {
    idx: 15, district: 'Nalgonda', lat: 17.3198, lng: 79.0211, population: 3870,
    source: 'Piped Supply', risk: 'Low', rainfall: 66, temp: 31.8, humidity: 53,
    sanitation: 84, interruption: 4, stagnant: 1, ph: 7.4, turbidity: 1.6, tds: 355,
    chlorine: 0.50, ecoli: 0, currentCases: 3, predictedCases: 4, confidence: 88,
    probs: { low: 0.84, medium: 0.13, high: 0.03 },
  },
  {
    idx: 16, district: 'Nalgonda', lat: 17.1841, lng: 79.7125, population: 2490,
    source: 'Hand Pump', risk: 'Low', rainfall: 72, temp: 32.0, humidity: 55,
    sanitation: 77, interruption: 6, stagnant: 2, ph: 7.5, turbidity: 2.3, tds: 410,
    chlorine: 0.39, ecoli: 1, currentCases: 5, predictedCases: 6, confidence: 81,
    probs: { low: 0.74, medium: 0.20, high: 0.06 },
  },

  // Nizamabad
  {
    idx: 17, district: 'Nizamabad', lat: 18.6725, lng: 78.0941, population: 4180,
    source: 'Piped Supply', risk: 'Low', rainfall: 69, temp: 30.1, humidity: 57,
    sanitation: 85, interruption: 3, stagnant: 1, ph: 7.1, turbidity: 1.5, tds: 325,
    chlorine: 0.54, ecoli: 0, currentCases: 3, predictedCases: 3, confidence: 88,
    probs: { low: 0.85, medium: 0.12, high: 0.03 },
  },
  {
    idx: 18, district: 'Nizamabad', lat: 18.9214, lng: 78.3482, population: 2940,
    source: 'Surface Tank', risk: 'Medium', rainfall: 138, temp: 30.9, humidity: 71,
    sanitation: 57, interruption: 17, stagnant: 6, ph: 6.5, turbidity: 5.3, tds: 580,
    chlorine: 0.18, ecoli: 6, currentCases: 13, predictedCases: 18, confidence: 74,
    probs: { low: 0.19, medium: 0.56, high: 0.25 },
  },
  {
    idx: 19, district: 'Nizamabad', lat: 18.4126, lng: 77.9514, population: 3610,
    source: 'Hand Pump', risk: 'Low', rainfall: 58, temp: 29.8, humidity: 52,
    sanitation: 81, interruption: 5, stagnant: 2, ph: 7.3, turbidity: 2.1, tds: 370,
    chlorine: 0.42, ecoli: 1, currentCases: 4, predictedCases: 5, confidence: 83,
    probs: { low: 0.77, medium: 0.18, high: 0.05 },
  },
  {
    idx: 20, district: 'Nizamabad', lat: 18.7845, lng: 78.6109, population: 2380,
    source: 'Open Well', risk: 'Medium', rainfall: 126, temp: 31.2, humidity: 68,
    sanitation: 60, interruption: 14, stagnant: 5, ph: 6.6, turbidity: 4.9, tds: 545,
    chlorine: 0.23, ecoli: 5, currentCases: 11, predictedCases: 14, confidence: 76,
    probs: { low: 0.23, medium: 0.59, high: 0.18 },
  },

  // Warangal
  {
    idx: 21, district: 'Warangal', lat: 17.9689, lng: 79.5941, population: 4820,
    source: 'Piped Supply', risk: 'Low', rainfall: 71, temp: 30.6, humidity: 59,
    sanitation: 87, interruption: 3, stagnant: 1, ph: 7.2, turbidity: 1.3, tds: 305,
    chlorine: 0.55, ecoli: 0, currentCases: 3, predictedCases: 3, confidence: 90,
    probs: { low: 0.88, medium: 0.09, high: 0.03 },
  },
  {
    idx: 22, district: 'Warangal', lat: 18.1942, lng: 79.9214, population: 3390,
    source: 'Surface Tank', risk: 'High', rainfall: 204, temp: 32.1, humidity: 80,
    sanitation: 45, interruption: 25, stagnant: 11, ph: 6.1, turbidity: 8.4, tds: 760,
    chlorine: 0.06, ecoli: 17, currentCases: 23, predictedCases: 32, confidence: 82,
    probs: { low: 0.07, medium: 0.22, high: 0.71 },
  },
  {
    idx: 23, district: 'Warangal', lat: 17.7815, lng: 79.8842, population: 2670,
    source: 'Borewell', risk: 'Medium', rainfall: 121, temp: 31.3, humidity: 67,
    sanitation: 63, interruption: 11, stagnant: 4, ph: 6.9, turbidity: 4.3, tds: 530,
    chlorine: 0.24, ecoli: 4, currentCases: 9, predictedCases: 13, confidence: 77,
    probs: { low: 0.25, medium: 0.58, high: 0.17 },
  },
  {
    idx: 24, district: 'Warangal', lat: 18.0812, lng: 79.3105, population: 3140,
    source: 'Hand Pump', risk: 'Low', rainfall: 64, temp: 30.4, humidity: 56,
    sanitation: 80, interruption: 4, stagnant: 2, ph: 7.3, turbidity: 1.9, tds: 360,
    chlorine: 0.45, ecoli: 0, currentCases: 4, predictedCases: 4, confidence: 84,
    probs: { low: 0.80, medium: 0.16, high: 0.04 },
  },
];

function buildMockContributions(seed: SeedVillageSpec): FeatureContribution[] {
  const ecoliEffect = Number(((seed.ecoli - 2.5) * 0.022).toFixed(3));
  const chlorineEffect = Number(((0.35 - seed.chlorine) * 0.52).toFixed(3));
  const turbidityEffect = Number(((seed.turbidity - 3.0) * 0.041).toFixed(3));
  const rainfallEffect = Number(((seed.rainfall - 95) * 0.0014).toFixed(3));
  const sanitationEffect = Number(((70 - seed.sanitation) * 0.0062).toFixed(3));
  const interruptionEffect = Number(((seed.interruption - 10) * 0.0075).toFixed(3));
  const stagnantEffect = Number(((seed.stagnant - 4) * 0.018).toFixed(3));
  const casesEffect = Number(((seed.currentCases - 8) * 0.009).toFixed(3));

  const items: FeatureContribution[] = [
    {
      feature: 'ecoli_mpn',
      label: 'E. coli concentration',
      valueDisplay: `${seed.ecoli} MPN/100mL`,
      contribution: ecoliEffect,
      direction: ecoliEffect >= 0 ? 'increases' : 'decreases',
      explanation:
        ecoliEffect >= 0
          ? 'Elevated bacterial indicator counts are strongly associated with potential fecal contamination in rural drinking water samples.'
          : 'Zero or minimal E. coli counts lower the simulated contamination risk relative to the synthetic baseline.',
    },
    {
      feature: 'residual_chlorine_mg_l',
      label: 'Residual chlorine',
      valueDisplay: `${seed.chlorine.toFixed(2)} mg/L`,
      contribution: chlorineEffect,
      direction: chlorineEffect >= 0 ? 'increases' : 'decreases',
      explanation:
        chlorineEffect >= 0
          ? 'Low residual chlorine indicates reduced ongoing disinfection protection during storage and distribution.'
          : 'Adequate residual chlorine levels help suppress microbial regrowth in the supply network.',
    },
    {
      feature: 'turbidity_ntu',
      label: 'Water turbidity',
      valueDisplay: `${seed.turbidity.toFixed(1)} NTU`,
      contribution: turbidityEffect,
      direction: turbidityEffect >= 0 ? 'increases' : 'decreases',
      explanation:
        turbidityEffect >= 0
          ? 'Higher turbidity suggests suspended particles that can shield microorganisms and reduce chlorination efficiency.'
          : 'Clear water with low turbidity reduces particle-associated transport risk.',
    },
    {
      feature: 'rainfall_mm',
      label: 'Monthly rainfall',
      valueDisplay: `${seed.rainfall} mm`,
      contribution: rainfallEffect,
      direction: rainfallEffect >= 0 ? 'increases' : 'decreases',
      explanation:
        rainfallEffect >= 0
          ? 'Heavier rainfall increases runoff into open wells and surface tanks, raising simulated contamination exposure.'
          : 'Moderate or low rainfall reduces surface runoff pressure on local water sources.',
    },
    {
      feature: 'sanitation_coverage_pct',
      label: 'Sanitation coverage',
      valueDisplay: `${seed.sanitation}%`,
      contribution: sanitationEffect,
      direction: sanitationEffect >= 0 ? 'increases' : 'decreases',
      explanation:
        sanitationEffect >= 0
          ? 'Below-average household sanitation coverage raises vulnerability to secondary environmental contamination.'
          : 'Higher sanitation coverage provides a protective barrier against pathogen transmission.',
    },
    {
      feature: 'water_supply_interruption_hrs',
      label: 'Supply interruption',
      valueDisplay: `${seed.interruption} hrs/month`,
      contribution: interruptionEffect,
      direction: interruptionEffect >= 0 ? 'increases' : 'decreases',
      explanation:
        interruptionEffect >= 0
          ? 'Frequent supply interruptions can cause back-siphonage and encourage prolonged household water storage.'
          : 'Consistent supply continuity lowers reliance on unverified alternate water sources.',
    },
    {
      feature: 'stagnant_water_sites',
      label: 'Stagnant water sites',
      valueDisplay: `${seed.stagnant} sites`,
      contribution: stagnantEffect,
      direction: stagnantEffect >= 0 ? 'increases' : 'decreases',
      explanation:
        stagnantEffect >= 0
          ? 'More standing water sites near drainage corridors contribute to environmental exposure risk.'
          : 'Few stagnant water pockets around the settlement keep local environmental exposure lower.',
    },
    {
      feature: 'reported_cases_current',
      label: 'Current-month reported cases',
      valueDisplay: `${seed.currentCases} cases`,
      contribution: casesEffect,
      direction: casesEffect >= 0 ? 'increases' : 'decreases',
      explanation:
        casesEffect >= 0
          ? 'Elevated current-month incidence creates upward momentum for the following month in the synthetic time series.'
          : 'Low baseline reported cases moderate the projected incidence for the next observation cycle.',
    },
  ];

  return items.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
}

export const SYNTHETIC_VILLAGE_RECORDS: VillageRecord[] = VILLAGE_SEEDS.map((seed) => {
  const padded = String(seed.idx).padStart(3, '0');
  const contributions = buildMockContributions(seed);
  return {
    id: `rec-${OBSERVATION_MONTH}-${padded}`,
    villageId: `TG-SYN-${padded}`,
    villageName: `Fictional_Village_${padded}`,
    district: seed.district,
    latitude: seed.lat,
    longitude: seed.lng,
    observationMonth: OBSERVATION_MONTH,
    population: seed.population,
    waterSourceType: seed.source,
    rainfallMm: seed.rainfall,
    temperatureC: seed.temp,
    humidityPct: seed.humidity,
    sanitationCoveragePct: seed.sanitation,
    waterSupplyInterruptionHours: seed.interruption,
    stagnantWaterSites: seed.stagnant,
    waterPh: seed.ph,
    turbidityNtu: seed.turbidity,
    tdsMgL: seed.tds,
    residualChlorineMgL: seed.chlorine,
    ecoliMpn: seed.ecoli,
    reportedCasesCurrentMonth: seed.currentCases,
    predictedCasesNextMonth: seed.predictedCases,
    predictedRisk: seed.risk,
    predictionConfidencePct: seed.confidence,
    probabilities: seed.probs,
    topFeatures: contributions,
    dataScope: 'Synthetic sandbox',
  };
});

function deterministicNoise(seedNum: number, monthIdx: number): number {
  const x = Math.sin(seedNum * 12.9898 + monthIdx * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export const SYNTHETIC_FORECAST_MAP: Record<string, ForecastSeries> = Object.fromEntries(
  SYNTHETIC_VILLAGE_RECORDS.map((v, vIdx) => {
    const baseCases = Math.max(2, v.reportedCasesCurrentMonth * 0.9);
    const historical: MonthlyHistoricalPoint[] = HISTORY_MONTHS.map((m, mIdx) => {
      const noise = 0.84 + deterministicNoise(vIdx + 1, mIdx + 1) * 0.34;
      const isLast = m.month === OBSERVATION_MONTH;
      const reportedCases = isLast
        ? v.reportedCasesCurrentMonth
        : Math.max(1, Math.round(baseCases * m.seasonalFactor * noise));
      const rainfallMm = isLast
        ? v.rainfallMm
        : Math.max(4, Math.round(m.rainBase * (0.8 + deterministicNoise(vIdx + 3, mIdx + 2) * 0.45)));
      const turbidityNtu = isLast
        ? v.turbidityNtu
        : Number(
            Math.max(
              0.8,
              v.turbidityNtu * (0.55 + m.seasonalFactor * 0.45) * (0.9 + deterministicNoise(vIdx + 7, mIdx) * 0.2)
            ).toFixed(1)
          );

      let riskLevel: RiskLevel = 'Low';
      if (reportedCases >= 18) riskLevel = 'High';
      else if (reportedCases >= 9) riskLevel = 'Medium';

      return {
        month: m.month,
        label: m.label,
        reportedCases,
        rainfallMm,
        turbidityNtu,
        riskLevel,
      };
    });

    return [
      v.villageId,
      {
        villageId: v.villageId,
        villageName: v.villageName,
        district: v.district,
        historical,
        nextMonthForecast: {
          month: FORECAST_MONTH,
          label: FORECAST_MONTH_LABEL,
          predictedCases: v.predictedCasesNextMonth,
          predictedRisk: v.predictedRisk,
          confidencePct: v.predictionConfidencePct,
        },
        dataScope: 'Synthetic sandbox',
        isMockData: true,
      } satisfies ForecastSeries,
    ];
  })
);

export const SYNTHETIC_MONTHLY_TRENDS: MonthlyRiskTrend[] = HISTORY_MONTHS.map((m, mIdx) => {
  let low = 0;
  let medium = 0;
  let high = 0;
  let totalCases = 0;

  for (const v of SYNTHETIC_VILLAGE_RECORDS) {
    const point = SYNTHETIC_FORECAST_MAP[v.villageId].historical[mIdx];
    totalCases += point.reportedCases;
    if (point.riskLevel === 'High') high += 1;
    else if (point.riskLevel === 'Medium') medium += 1;
    else low += 1;
  }

  return {
    month: m.month,
    label: m.label,
    low,
    medium,
    high,
    totalCases,
  };
});

export const INITIAL_SYNTHETIC_ALERTS: AlertItem[] = [
  {
    id: 'ALT-SYN-001',
    villageId: 'TG-SYN-005',
    villageName: 'Fictional_Village_005',
    district: 'Khammam',
    alertDate: '2026-03-26',
    predictedRisk: 'High',
    predictedCasesNextMonth: 41,
    triggerSummary: 'Elevated E. coli (22 MPN/100mL), turbidity (9.2 NTU), and low residual chlorine (0.05 mg/L).',
    recommendedActions: [
      'Schedule confirmatory water quality sampling at surface tank intake.',
      'Initiate temporary chlorination advisory and household boiling guidance.',
      'Inspect distribution valves following 28-hour supply interruption window.',
    ],
    status: 'New',
    source: 'Mock alert (prototype)',
  },
  {
    id: 'ALT-SYN-002',
    villageId: 'TG-SYN-014',
    villageName: 'Fictional_Village_014',
    district: 'Nalgonda',
    alertDate: '2026-03-25',
    predictedRisk: 'High',
    predictedCasesNextMonth: 34,
    triggerSummary: 'High TDS (870 mg/L), E. coli (19 MPN/100mL), and 10 nearby stagnant water sites.',
    recommendedActions: [
      'Audit open well lining for surface runoff ingress after rainfall.',
      'Distribute chlorine tablets through local field worker checklist.',
      'Monitor weekly symptom logs at primary sub-center.',
    ],
    status: 'New',
    source: 'Mock alert (prototype)',
  },
  {
    id: 'ALT-SYN-003',
    villageId: 'TG-SYN-001',
    villageName: 'Fictional_Village_001',
    district: 'Adilabad',
    alertDate: '2026-03-24',
    predictedRisk: 'High',
    predictedCasesNextMonth: 33,
    triggerSummary: 'Turbidity spike (8.6 NTU), pH drop (6.1), and 44% sanitation coverage.',
    recommendedActions: [
      'Verify open well protection apron and surrounding drainage channels.',
      'Coordinate rapid residual chlorine spot-checks across supply points.',
    ],
    status: 'Reviewed',
    source: 'Mock alert (prototype)',
  },
  {
    id: 'ALT-SYN-004',
    villageId: 'TG-SYN-022',
    villageName: 'Fictional_Village_022',
    district: 'Warangal',
    alertDate: '2026-03-23',
    predictedRisk: 'High',
    predictedCasesNextMonth: 32,
    triggerSummary: 'Surface tank turbidity (8.4 NTU) with 25-hour supply interruption and 17 MPN/100mL E. coli.',
    recommendedActions: [
      'Flush localized storage tanks and re-test residual chlorine levels.',
      'Conduct sanitation drainage clearance near stagnant pockets.',
    ],
    status: 'New',
    source: 'Mock alert (prototype)',
  },
  {
    id: 'ALT-SYN-005',
    villageId: 'TG-SYN-011',
    villageName: 'Fictional_Village_011',
    district: 'Mahabubnagar',
    alertDate: '2026-03-22',
    predictedRisk: 'High',
    predictedCasesNextMonth: 29,
    triggerSummary: 'Elevated E. coli (15 MPN/100mL) and high pH (8.3) alongside 825 mg/L TDS.',
    recommendedActions: [
      'Cross-verify borewell/open well blending ratio and filtration media.',
      'Issue precautionary safe-water handling brochure to households.',
    ],
    status: 'Reviewed',
    source: 'Mock alert (prototype)',
  },
  {
    id: 'ALT-SYN-006',
    villageId: 'TG-SYN-004',
    villageName: 'Fictional_Village_004',
    district: 'Adilabad',
    alertDate: '2026-03-21',
    predictedRisk: 'High',
    predictedCasesNextMonth: 28,
    triggerSummary: 'Heavy rainfall (212 mm) paired with low chlorine (0.10 mg/L) and 14 MPN/100mL E. coli.',
    recommendedActions: [
      'Increase post-rainfall sampling frequency on surface tank feed lines.',
      'Clear blocked storm drains adjacent to communal standposts.',
    ],
    status: 'Reviewed',
    source: 'Mock alert (prototype)',
  },
  {
    id: 'ALT-SYN-007',
    villageId: 'TG-SYN-008',
    villageName: 'Fictional_Village_008',
    district: 'Khammam',
    alertDate: '2026-03-20',
    predictedRisk: 'Medium',
    predictedCasesNextMonth: 19,
    triggerSummary: 'Moderate turbidity (5.4 NTU) and E. coli (7 MPN/100mL) following 144 mm rainfall.',
    recommendedActions: [
      'Repeat residual chlorine check within 7 days.',
      'Review household water storage hygiene awareness status.',
    ],
    status: 'New',
    source: 'Mock alert (prototype)',
  },
  {
    id: 'ALT-SYN-008',
    villageId: 'TG-SYN-018',
    villageName: 'Fictional_Village_018',
    district: 'Nizamabad',
    alertDate: '2026-03-19',
    predictedRisk: 'Medium',
    predictedCasesNextMonth: 18,
    triggerSummary: 'Surface tank turbidity at 5.3 NTU with 17-hour supply gap.',
    recommendedActions: [
      'Check filtration backwash schedule at village water treatment point.',
      'Log next field observation earlier in the monthly cycle.',
    ],
    status: 'New',
    source: 'Mock alert (prototype)',
  },
  {
    id: 'ALT-SYN-009',
    villageId: 'TG-SYN-006',
    villageName: 'Fictional_Village_006',
    district: 'Khammam',
    alertDate: '2026-03-18',
    predictedRisk: 'Medium',
    predictedCasesNextMonth: 17,
    triggerSummary: 'Borewell samples show 5.1 NTU turbidity and 6 MPN/100mL E. coli.',
    recommendedActions: [
      'Inspect wellhead seal integrity and nearby wastewater runoff.',
    ],
    status: 'Resolved',
    source: 'Mock alert (prototype)',
  },
  {
    id: 'ALT-SYN-010',
    villageId: 'TG-SYN-013',
    villageName: 'Fictional_Village_013',
    district: 'Nalgonda',
    alertDate: '2026-03-17',
    predictedRisk: 'Medium',
    predictedCasesNextMonth: 16,
    triggerSummary: 'TDS at 695 mg/L and residual chlorine slightly below target (0.21 mg/L).',
    recommendedActions: [
      'Adjust routine chlorination dosage target and re-sample in two weeks.',
    ],
    status: 'Reviewed',
    source: 'Mock alert (prototype)',
  },
  {
    id: 'ALT-SYN-011',
    villageId: 'TG-SYN-002',
    villageName: 'Fictional_Village_002',
    district: 'Adilabad',
    alertDate: '2026-03-16',
    predictedRisk: 'Medium',
    predictedCasesNextMonth: 15,
    triggerSummary: 'Moderate bacterial indicator presence (5 MPN/100mL) with 5 stagnant water pockets.',
    recommendedActions: [
      'Coordinate local sanitation check around hand pump platforms.',
    ],
    status: 'Resolved',
    source: 'Mock alert (prototype)',
  },
  {
    id: 'ALT-SYN-012',
    villageId: 'TG-SYN-023',
    villageName: 'Fictional_Village_023',
    district: 'Warangal',
    alertDate: '2026-03-14',
    predictedRisk: 'Medium',
    predictedCasesNextMonth: 13,
    triggerSummary: 'Slightly elevated turbidity (4.3 NTU) and 11-hour supply interruption.',
    recommendedActions: [
      'Continue standard monthly surveillance and inspect pipeline joints.',
    ],
    status: 'Resolved',
    source: 'Mock alert (prototype)',
  },
];

export const AVAILABLE_OBSERVATION_MONTHS = [
  '2026-03',
  '2026-02',
  '2026-01',
  '2025-12',
  '2025-11',
  '2025-10',
] as const;

export function buildSyntheticMapSnapshot(observationMonth: string): VillageRecord[] {
  if (observationMonth === OBSERVATION_MONTH) {
    return SYNTHETIC_VILLAGE_RECORDS.map((r) => ({ ...r }));
  }

  return SYNTHETIC_VILLAGE_RECORDS.map((v) => {
    const hist = SYNTHETIC_FORECAST_MAP[v.villageId]?.historical.find(
      (h) => h.month === observationMonth
    );
    if (!hist) return { ...v, observationMonth };

    const predictedCases = Math.max(1, Math.round(hist.reportedCases * (hist.riskLevel === 'High' ? 1.28 : hist.riskLevel === 'Medium' ? 1.15 : 1.04)));
    const probs =
      hist.riskLevel === 'High'
        ? { low: 0.08, medium: 0.24, high: 0.68 }
        : hist.riskLevel === 'Medium'
          ? { low: 0.25, medium: 0.54, high: 0.21 }
          : { low: 0.84, medium: 0.12, high: 0.04 };

    return {
      ...v,
      id: `rec-${observationMonth}-${v.villageId}`,
      observationMonth,
      rainfallMm: hist.rainfallMm,
      turbidityNtu: hist.turbidityNtu,
      reportedCasesCurrentMonth: hist.reportedCases,
      predictedCasesNextMonth: predictedCases,
      predictedRisk: hist.riskLevel,
      predictionConfidencePct: Math.round(Math.max(probs.low, probs.medium, probs.high) * 100),
      probabilities: probs,
    };
  });
}

export const INITIAL_USER_PROFILES: UserProfile[] = [
  {
    id: 'usr-admin-01',
    name: 'Dr. Kavitha Rao (Demo)',
    email: 'admin@demo.research.local',
    role: 'Administrator',
    districtScope: 'All Telangana districts (synthetic)',
    isActive: true,
    createdAt: '2026-01-12',
    source: 'Mock profile (demo)',
  },
  {
    id: 'usr-officer-01',
    name: 'Anil Sharma (Demo)',
    email: 'health.officer@demo.research.local',
    role: 'Health Officer',
    districtScope: 'All Telangana districts (synthetic)',
    isActive: true,
    createdAt: '2026-01-18',
    source: 'Mock profile (demo)',
  },
  {
    id: 'usr-officer-02',
    name: 'Meena Reddy (Demo)',
    email: 'officer.khammam@demo.research.local',
    role: 'Health Officer',
    districtScope: 'Khammam & Nalgonda (synthetic)',
    isActive: true,
    createdAt: '2026-02-02',
    source: 'Mock profile (demo)',
  },
  {
    id: 'usr-field-01',
    name: 'Suresh Kumar (Demo)',
    email: 'field.worker@demo.research.local',
    role: 'Field Worker',
    districtScope: 'Khammam (synthetic)',
    isActive: true,
    createdAt: '2026-02-14',
    source: 'Mock profile (demo)',
  },
  {
    id: 'usr-field-02',
    name: 'Lakshmi Devi (Demo)',
    email: 'field.adilabad@demo.research.local',
    role: 'Field Worker',
    districtScope: 'Adilabad (synthetic)',
    isActive: false,
    createdAt: '2026-02-20',
    source: 'Mock profile (demo)',
  },
];

export const INITIAL_UPLOADED_FILES: UploadedFileRecord[] = [
  {
    id: 'FILE-SYN-001',
    filename: 'telangana_synthetic_2026_03_batch.csv',
    sizeBytes: 4820,
    uploadedByName: 'Anil Sharma (Demo)',
    uploadedByEmail: 'health.officer@demo.research.local',
    uploadedByRole: 'Health Officer',
    totalRows: 24,
    validRows: 24,
    invalidRows: 0,
    observationMonthRange: '2026-03',
    status: 'Processed (mock)',
    uploadedAt: '2026-03-26T09:15:00.000Z',
    isMock: true,
  },
  {
    id: 'FILE-SYN-002',
    filename: 'khammam_historical_lag_seed.csv',
    sizeBytes: 6144,
    uploadedByName: 'Suresh Kumar (Demo)',
    uploadedByEmail: 'field.worker@demo.research.local',
    uploadedByRole: 'Field Worker',
    totalRows: 12,
    validRows: 11,
    invalidRows: 1,
    observationMonthRange: '2026-01 to 2026-03',
    status: 'Processed (mock)',
    uploadedAt: '2026-03-22T14:40:00.000Z',
    isMock: true,
  },
];

export const INITIAL_PREDICTION_HISTORY: PredictionOutput[] = SYNTHETIC_VILLAGE_RECORDS.slice(
  0,
  8
).map((v, idx) => ({
  id: `PRED-SYN-${String(idx + 1).padStart(3, '0')}`,
  villageId: v.villageId,
  villageName: v.villageName,
  district: v.district,
  latitude: v.latitude,
  longitude: v.longitude,
  observationMonth: v.observationMonth,
  forecastMonth: FORECAST_MONTH,
  predictedRisk: v.predictedRisk,
  predictedCasesNextMonth: v.predictedCasesNextMonth,
  predictionConfidencePct: v.predictionConfidencePct,
  probabilities: v.probabilities,
  topFeatures: v.topFeatures.slice(0, 5),
  predictionStatus: 'completed_mock',
  statusMessage: 'Mock sandbox prediction generated from synthetic monthly records.',
  submittedByName: idx % 2 === 0 ? 'Suresh Kumar (Demo)' : 'Anil Sharma (Demo)',
  submittedByEmail:
    idx % 2 === 0 ? 'field.worker@demo.research.local' : 'health.officer@demo.research.local',
  submittedByRole: idx % 2 === 0 ? 'Field Worker' : 'Health Officer',
  submissionSource: idx % 3 === 0 ? 'csv' : 'manual',
  dataScope: 'Synthetic sandbox',
  isMockResult: true,
  generatedAt: '2026-03-26T10:00:00.000Z',
}));

