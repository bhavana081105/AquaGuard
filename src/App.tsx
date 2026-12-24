import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { RiskMapPage } from './pages/RiskMapPage';
import { RiskPredictionPage } from './pages/RiskPredictionPage';
import { ExplainableAIPage } from './pages/ExplainableAIPage';
import { ForecastingPage } from './pages/ForecastingPage';
import { AlertsPage } from './pages/AlertsPage';
import { VillageRecordsPage } from './pages/VillageRecordsPage';
import { AboutPage } from './pages/AboutPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function PublicLoginRoute() {
  const { user } = useAuth();
  if (user) {
    return <Navigate to="/dashboard" replace />;
  }
  return <LoginPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<PublicLoginRoute />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="map" element={<RiskMapPage />} />
            <Route path="predict" element={<RiskPredictionPage />} />
            <Route path="explainability" element={<ExplainableAIPage />} />
            <Route path="forecasting" element={<ForecastingPage />} />
            <Route path="alerts" element={<AlertsPage />} />
            <Route path="records" element={<VillageRecordsPage />} />
            <Route path="about" element={<AboutPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
