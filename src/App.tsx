import { Component, type ErrorInfo, type ReactNode } from 'react';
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

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error details intentionally withheld from UI to avoid exposing sensitive info
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <h1 className="font-display text-lg font-semibold text-slate-900">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              The application encountered an unexpected error while loading. Reload the page to
              try again.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AuthLoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-700">
      <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white px-8 py-6 text-center shadow-sm">
        <div
          className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-slate-700">Verifying session...</p>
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
    <AppErrorBoundary>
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
    </AppErrorBoundary>
  );
}
