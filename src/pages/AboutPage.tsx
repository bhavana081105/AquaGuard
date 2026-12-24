export function AboutPage() {
  const sections = [
    {
      title: 'Problem statement',
      body: 'Rural communities frequently rely on decentralized drinking water sources such as open wells, hand pumps, and surface tanks that are sensitive to seasonal rainfall runoff, supply interruptions, and limited disinfection monitoring. Traditional reactive reporting often identifies elevated water-borne disease incidence only after clusters have already emerged.',
    },
    {
      title: 'Project objectives',
      list: [
        'Structure monthly village-level environmental, sanitation, water-quality, and reported case data into a unified research workflow.',
        'Support geospatial visualization of fictional rural settlements across Telangana districts with color-coded risk tiers.',
        'Prepare an explainable machine learning interface showing both next-month risk classification (Low, Medium, High) and next-month expected case counts.',
        'Provide transparent SHAP-style feature attribution summaries so non-technical reviewers can inspect which factors influence a prediction.',
        'Implement an early warning alert review workflow (New, Reviewed, Resolved) with mock preventive action checklists.',
      ],
    },
    {
      title: 'Spatiotemporal analysis',
      body: 'The planned Python backend combines spatial village attributes (district grouping, coordinates, water source type, local stagnant water pockets) with temporal rolling indicators (monthly seasonality, prior-month reported cases, rainfall lag features). In this frontend prototype, raw monthly observations are captured via the Risk Prediction form so engineered features remain strictly backend-managed.',
    },
    {
      title: 'Machine learning prediction',
      body: 'The target external pipeline is designed to output two next-month estimates per village: a three-class risk category (Low, Medium, High) with class probability estimates, and a next-month reported disease case count. This web application currently runs on mock API services only; no ML inference is executed inside the browser and no model accuracy figures are claimed here.',
    },
    {
      title: 'Explainable AI',
      body: 'To avoid opaque black-box outputs, the Explainable AI page reserves a structured view for local SHAP-style feature contributions. Positive weights represent factors pushing risk upward above the baseline, while negative weights represent protective factors lowering risk. Current charts display clearly labeled mock sample attributions.',
    },
    {
      title: 'Geospatial visualization',
      body: 'Interactive mapping uses Leaflet with OpenStreetMap base tiles to display fictional rural coordinates across six sample Telangana districts (Adilabad, Khammam, Mahabubnagar, Nalgonda, Nizamabad, and Warangal). Filtering by search term, district, and risk tier helps reviewers focus on high-priority clusters.',
    },
    {
      title: 'Early warning mechanism',
      body: 'Villages classified as High or Medium risk generate prototype early warning entries containing trigger summaries, recommended field verification checklists, and triage status controls (New, Reviewed, Resolved). In production research deployments, alert persistence and audit logs would be backed by PostgreSQL via the FastAPI service.',
    },
    {
      title: 'Limitations of synthetic data',
      list: [
        'All village names (e.g., Fictional_Village_001), coordinates, water-quality metrics, and reported disease counts in this application are entirely synthetic.',
        'No real patient records, clinical validations, or verified public health surveillance datasets are used.',
        'Relationships shown in mock charts and mock SHAP explanations are illustrative placeholders for demonstrating software architecture, not epidemiological findings.',
        'This prototype must never be used to issue real-world health advisories or allocate emergency medical resources.',
      ],
    },
    {
      title: 'Future scope',
      list: [
        'Connect this React frontend to an external Python FastAPI backend exposing typed endpoints for auth verification, dashboard stats, manual observations, CSV validation, batch prediction, SHAP explanations, forecasts, alerts, and user management.',
        'Persist the core entities in Supabase PostgreSQL managed by FastAPI: User profiles, Villages, Monthly observations, Uploaded files, Predictions, SHAP explanations, and Alerts.',
        'Replace demo authentication with Supabase Auth and enforce real RBAC authorization server-side inside FastAPI and Supabase Row-Level Security.',
        'Generate all 38 engineered lag and rolling-window ML features exclusively on the backend before model inference.',
        'Validate models on authorized, anonymized historical datasets before drawing any empirical or clinical conclusions.',
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <header className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
        <div className="text-xs font-medium text-teal-800">
          Final-Year Computer Science Engineering Major Project
        </div>
        <h1 className="mt-2 font-display text-2xl font-bold leading-snug tracking-tight text-slate-900 sm:text-3xl [text-wrap:balance]">
          An ML-Based Geospatial Early Warning System for Water-Borne Disease Risk Assessment in
          Rural Areas.
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-slate-600">
          This web application is an academic research prototype built with React, TypeScript,
          Tailwind CSS, Recharts, and Leaflet. All datasets, forecasts, alerts, and explanations
          displayed in this interface are synthetic mock artifacts intended purely to demonstrate
          system design and future backend integration readiness.
        </p>
      </header>

      {/* System architecture SVG diagram */}
      <section className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
        <h2 className="font-display text-lg font-semibold text-slate-900">System architecture</h2>
        <p className="mt-1 text-sm text-slate-600">
          Decoupled frontend architecture prepared to connect to an external FastAPI inference
          service and Supabase PostgreSQL database.
        </p>

        <div className="mt-6 overflow-x-auto">
          <svg
            viewBox="0 0 820 190"
            className="h-auto w-full min-w-[660px]"
            role="img"
            aria-label="Planned system architecture diagram connecting React frontend to FastAPI backend, ML and SHAP engine, and Supabase PostgreSQL"
          >
            {/* Box 1: Frontend */}
            <rect x="10" y="30" width="175" height="120" rx="8" fill="#f0fdfa" stroke="#0f766e" strokeWidth="1.5" />
            <text x="97" y="60" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="13" fontWeight="700" fill="#134e4a">
              React Frontend
            </text>
            <text x="97" y="82" textAnchor="middle" fontFamily="Public Sans, sans-serif" fontSize="11" fill="#334155">
              TypeScript + Vite
            </text>
            <text x="97" y="100" textAnchor="middle" fontFamily="Public Sans, sans-serif" fontSize="11" fill="#334155">
              Leaflet + Recharts
            </text>
            <text x="97" y="128" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="10" fill="#0f766e">
              Current prototype
            </text>

            {/* Arrow 1 -> 2 */}
            <line x1="185" y1="90" x2="225" y2="90" stroke="#64748b" strokeWidth="1.5" />
            <polygon points="225,85 235,90 225,95" fill="#64748b" />
            <text x="210" y="80" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="9.5" fill="#475569">
              REST API
            </text>

            {/* Box 2: FastAPI */}
            <rect x="235" y="30" width="175" height="120" rx="8" fill="#f8fafc" stroke="#475569" strokeWidth="1.5" strokeDasharray="5 3" />
            <text x="322" y="60" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="13" fontWeight="700" fill="#0f172a">
              Python FastAPI
            </text>
            <text x="322" y="82" textAnchor="middle" fontFamily="Public Sans, sans-serif" fontSize="11" fill="#334155">
              Feature engineering
            </text>
            <text x="322" y="100" textAnchor="middle" fontFamily="Public Sans, sans-serif" fontSize="11" fill="#334155">
              Validation &amp; API routes
            </text>
            <text x="322" y="128" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="10" fill="#64748b">
              External (planned)
            </text>

            {/* Arrow 2 -> 3 */}
            <line x1="410" y1="68" x2="450" y2="68" stroke="#64748b" strokeWidth="1.5" />
            <polygon points="450,63 460,68 450,73" fill="#64748b" />

            {/* Arrow 2 -> 4 */}
            <line x1="410" y1="115" x2="450" y2="115" stroke="#64748b" strokeWidth="1.5" />
            <polygon points="450,110 460,115 450,120" fill="#64748b" />

            {/* Box 3: ML + SHAP */}
            <rect x="460" y="16" width="175" height="72" rx="8" fill="#eff6ff" stroke="#0369a1" strokeWidth="1.5" strokeDasharray="5 3" />
            <text x="547" y="42" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="12.5" fontWeight="700" fill="#0c4a6e">
              ML &amp; SHAP Engine
            </text>
            <text x="547" y="61" textAnchor="middle" fontFamily="Public Sans, sans-serif" fontSize="10.5" fill="#334155">
              Risk tier + next-month cases
            </text>
            <text x="547" y="76" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="9.5" fill="#0369a1">
              Synthetic training sandbox
            </text>

            {/* Box 4: Database */}
            <rect x="460" y="102" width="175" height="72" rx="8" fill="#f8fafc" stroke="#475569" strokeWidth="1.5" strokeDasharray="5 3" />
            <text x="547" y="128" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="12.5" fontWeight="700" fill="#0f172a">
              Supabase PostgreSQL
            </text>
            <text x="547" y="147" textAnchor="middle" fontFamily="Public Sans, sans-serif" fontSize="10.5" fill="#334155">
              Records, alerts &amp; auth
            </text>
            <text x="547" y="162" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="9.5" fill="#64748b">
              External (planned)
            </text>

            {/* Arrow 3 -> 5 */}
            <line x1="635" y1="52" x2="665" y2="90" stroke="#64748b" strokeWidth="1.5" />
            {/* Arrow 4 -> 5 */}
            <line x1="635" y1="138" x2="665" y2="90" stroke="#64748b" strokeWidth="1.5" />

            {/* Box 5: Stakeholders */}
            <rect x="665" y="45" width="145" height="90" rx="8" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
            <text x="737" y="76" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="12" fontWeight="700" fill="#0f172a">
              Prototype Roles
            </text>
            <text x="737" y="96" textAnchor="middle" fontFamily="Public Sans, sans-serif" fontSize="10.5" fill="#475569">
              Administrator
            </text>
            <text x="737" y="111" textAnchor="middle" fontFamily="Public Sans, sans-serif" fontSize="10.5" fill="#475569">
              Health Officer
            </text>
            <text x="737" y="126" textAnchor="middle" fontFamily="Public Sans, sans-serif" fontSize="10.5" fill="#475569">
              Field Worker
            </text>
          </svg>
        </div>

        <p className="mt-4 text-xs text-slate-500">
          API base URL is configurable via <code className="font-mono text-slate-700">VITE_API_BASE_URL</code> (default{' '}
          <code className="font-mono text-slate-700">http://localhost:8000</code>). Prediction components never connect directly to Supabase.
        </p>
      </section>

      {/* Remaining sections */}
      <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
        {sections.map((section) => (
          <section key={section.title} className="p-6 sm:px-8">
            <h2 className="font-display text-lg font-semibold text-slate-900">{section.title}</h2>
            {section.body && (
              <p className="mt-2.5 text-sm leading-relaxed text-slate-700">{section.body}</p>
            )}
            {section.list && (
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-700">
                {section.list.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
