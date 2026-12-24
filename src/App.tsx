import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { RoleProtectedRoute } from './components/RoleProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { RiskMapPage } from './pages/RiskMapPage';
import { DataSubmissionPage } from './pages/DataSubmissionPage';
import { ExplainableAIPage } from './pages/ExplainableAIPage';
import { ForecastingPage } from './pages/ForecastingPage';
import { AlertsPage } from './pages/AlertsPage';
import { VillageRecordsPage } from './pages/VillageRecordsPage';
import { DatasetsPage } from './pages/DatasetsPage';
import { UserManagementPage } from './pages/UserManagementPage';
import { AboutPage } from './pages/AboutPage';

function AuthLoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-700">
      <div className="flex flex-col items-center gap-3 text-center">
        <div
          className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-slate-600">Verifying session...</p>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <AuthLoadingScreen />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function PublicLoginRoute() {
  const { user, loading } = useAuth();
  if (loading) {
    return <AuthLoadingScreen />;
  }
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
            <Route
              path="dashboard"
              element={
                <RoleProtectedRoute requiredPath="/dashboard">
                  <DashboardPage />
                </RoleProtectedRoute>
              }
            />
            <Route
              path="map"
              element={
                <RoleProtectedRoute requiredPath="/map">
                  <RiskMapPage />
                </RoleProtectedRoute>
              }
            />
            <Route
              path="predict"
              element={
                <RoleProtectedRoute requiredPath="/predict">
                  <DataSubmissionPage />
                </RoleProtectedRoute>
              }
            />
            <Route
              path="explainability"
              element={
                <RoleProtectedRoute requiredPath="/explainability">
                  <ExplainableAIPage />
                </RoleProtectedRoute>
              }
            />
            <Route
              path="forecasting"
              element={
                <RoleProtectedRoute requiredPath="/forecasting">
                  <ForecastingPage />
                </RoleProtectedRoute>
              }
            />
            <Route
              path="alerts"
              element={
                <RoleProtectedRoute requiredPath="/alerts">
                  <AlertsPage />
                </RoleProtectedRoute>
              }
            />
            <Route
              path="records"
              element={
                <RoleProtectedRoute requiredPath="/records">
                  <VillageRecordsPage />
                </RoleProtectedRoute>
              }
            />
            <Route
              path="datasets"
              element={
                <RoleProtectedRoute requiredPath="/datasets">
                  <DatasetsPage />
                </RoleProtectedRoute>
              }
            />
            <Route
              path="users"
              element={
                <RoleProtectedRoute requiredPath="/users">
                  <UserManagementPage />
                </RoleProtectedRoute>
              }
            />
            <Route
              path="about"
              element={
                <RoleProtectedRoute requiredPath="/about">
                  <AboutPage />
                </RoleProtectedRoute>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
