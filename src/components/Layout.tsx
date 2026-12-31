import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  BookOpen,
  Database,
  Droplets,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  SlidersHorizontal,
  TrendingUp,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { weeklyPageService } from '../services/api';
import type { AlertItem } from '../types';
import { ROLE_PERMISSIONS } from '../utils/rbac';
import { ResearchDisclaimer, RiskIndicator } from './RiskBadge';

interface NavEntry {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  group: 'main' | 'admin' | 'info';
}

const ALL_NAV_ITEMS: NavEntry[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'main' },
  { to: '/map', label: 'Risk Map', icon: MapPin, group: 'main' },
  { to: '/predict', label: 'Data & Prediction', icon: SlidersHorizontal, group: 'main' },
  { to: '/explainability', label: 'Explainable AI', icon: Activity, group: 'main' },
  { to: '/forecasting', label: 'Disease Forecasting', icon: TrendingUp, group: 'main' },
  { to: '/alerts', label: 'Alerts', icon: Bell, group: 'main' },
  { to: '/records', label: 'Village Records', icon: Database, group: 'main' },
  { to: '/datasets', label: 'Uploaded Datasets', icon: FileSpreadsheet, group: 'admin' },
  { to: '/users', label: 'User Management', icon: Users, group: 'admin' },
  { to: '/about', label: 'About Project', icon: BookOpen, group: 'info' },
];

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/map': 'Geospatial Risk Map',
  '/predict': 'Data Submission & Risk Prediction',
  '/explainability': 'Explainable AI',
  '/forecasting': 'Disease Forecasting',
  '/alerts': 'Early Warning Alerts',
  '/records': 'Village Records & Prediction History',
  '/datasets': 'Uploaded Datasets',
  '/users': 'User Management',
  '/about': 'About Project',
};

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);

  const notifRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  const role = user?.role ?? 'Field Worker';
  const permissions = ROLE_PERMISSIONS[role];

  const allowedNavItems = ALL_NAV_ITEMS.filter((item) =>
    permissions.allowedRoutes.includes(item.to)
  );
  const mainNav = allowedNavItems.filter((i) => i.group === 'main');
  const adminNav = allowedNavItems.filter((i) => i.group === 'admin');
  const infoNav = allowedNavItems.filter((i) => i.group === 'info');

  useEffect(() => {
    if (!permissions.canViewAlerts) {
      setAlerts([]);
      return;
    }
    let active = true;
    weeklyPageService
      .getAlerts()
      .then(({ alerts: list }) => {
        if (active) {
          setAlerts(list.map((alert: any) => ({
            id: alert.id,
            villageName: alert.village_name,
            predictedRisk: alert.predicted_risk,
            district: alert.district,
            alertDate: alert.week_start,
            status: alert.status,
          })));
        }
      })
      .catch(() => {
        // Silent in header popover
      });
    return () => {
      active = false;
    };
  }, [location.pathname, permissions.canViewAlerts]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  const unreadAlerts = alerts.filter((a) => a.status === 'New');
  const currentTitle =
    ROUTE_TITLES[location.pathname] ?? 'Early Warning System';

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const renderNavLink = (item: NavEntry) => {
    const Icon = item.icon;
    const label =
      item.to === '/records' && role === 'Field Worker' ? 'My Submissions' : item.label;
    return (
      <li key={item.to}>
        <NavLink
          to={item.to}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-teal-50 text-teal-800'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`
          }
        >
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
          {item.to === '/alerts' && unreadAlerts.length > 0 && (
            <span className="ml-auto text-xs font-mono font-medium text-red-700 tabular-nums">
              {unreadAlerts.length}
            </span>
          )}
        </NavLink>
      </li>
    );
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/35 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Role-aware Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
          <NavLink
            to="/dashboard"
            className="flex min-w-0 items-center gap-2.5 text-slate-900"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white">
              <Droplets className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <span className="font-display text-sm font-bold leading-tight tracking-tight truncate">
              Early Warning System
            </span>
          </NavLink>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
          <div>
            <div className="px-3 pb-1.5 text-[11px] font-semibold text-slate-400">
              {role} workspace
            </div>
            <ul className="space-y-1">{mainNav.map(renderNavLink)}</ul>
          </div>

          {adminNav.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <div className="px-3 pb-1.5 text-[11px] font-semibold text-slate-400">
                Administration
              </div>
              <ul className="space-y-1">{adminNav.map(renderNavLink)}</ul>
            </div>
          )}

          {infoNav.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <ul className="space-y-1">{infoNav.map(renderNavLink)}</ul>
            </div>
          )}
        </nav>

        <div className="border-t border-slate-200 px-4 py-4 text-xs text-slate-500">
          <div className="font-medium text-slate-700">{role}</div>
          <div className="mt-1 leading-relaxed text-[11px]">
            Academic research prototype · Synthetic Telangana data
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0 truncate">
              <span className="font-display text-base font-semibold text-slate-900 sm:text-lg">
                {currentTitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Notifications only for roles with alert view permission */}
            {permissions.canViewAlerts && (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((prev) => !prev);
                    setProfileOpen(false);
                  }}
                  className="relative flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                  aria-label="View alert notifications"
                  aria-expanded={notifOpen}
                >
                  <Bell className="h-4 w-4" />
                  {unreadAlerts.length > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white tabular-nums">
                      {unreadAlerts.length}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-slate-200 bg-white shadow-lg">
                    <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                      <span className="text-sm font-semibold text-slate-900">
                        Recent Mock Alerts
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          navigate('/alerts');
                        }}
                        className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
                      >
                        View all
                      </button>
                    </div>
                    <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                      {alerts.slice(0, 4).map((alert) => (
                        <button
                          key={alert.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            navigate('/alerts');
                          }}
                          className="w-full px-4 py-3 text-left transition-colors hover:bg-slate-50"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-900 truncate">
                              {alert.villageName}
                            </span>
                            <RiskIndicator risk={alert.predictedRisk} showSuffix={false} />
                          </div>
                          <div className="mt-1 text-xs text-slate-500">
                            {alert.district} · {alert.alertDate} · {alert.status}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Profile */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((prev) => !prev);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-md border border-slate-200 px-2.5 py-1.5 text-left transition-colors hover:bg-slate-50"
                aria-expanded={profileOpen}
              >
                <UserCircle className="h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
                <div className="hidden sm:block leading-tight">
                  <div className="text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {user?.name ?? 'Demo User'}
                  </div>
                  <div className="text-[11px] text-slate-500 whitespace-nowrap">
                    {role}
                  </div>
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-lg border border-slate-200 bg-white shadow-lg">
                  <div className="border-b border-slate-100 px-4 py-3">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {user?.name}
                    </div>
                    <div className="text-xs text-slate-500 truncate">{user?.email}</div>
                    <div className="mt-1 text-xs text-teal-800">
                      {role} · Demo authentication
                    </div>
                  </div>
                  <div className="p-2">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-700 transition-colors hover:bg-slate-100 hover:text-red-700"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="hidden md:inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-red-700 whitespace-nowrap shrink-0"
              aria-label="Logout"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        {/* Global prototype disclaimer + explicit data source mode */}
        <ResearchDisclaimer compact />

        {/* Page outlet */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
