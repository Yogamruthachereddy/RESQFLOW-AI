import {
  Activity,
  BarChart3,
  Bot,
  Building2,
  CloudLightning,
  FilePlus2,
  GitBranch,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  Route,
  ShieldCheck,
  Truck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { ROLE_LABELS, useAuth } from '../../context/AuthContext';
import { useLanguage, type SupportedLang } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { useWebSocket } from '../../context/WebSocketContext';

export function AppShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const { user, demoRoles, enterDemoMode, logout } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const { effectiveOffline, simulatedOffline, setSimulatedOffline, queue, lastSyncedAt, syncNow } = useOffline();
  const { connected } = useWebSocket();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const navigate = useNavigate();

  const navItems = [
    { to: '/command', label: t('commandCenter'), icon: LayoutDashboard },
    { to: '/disasters', label: t('disasterIntel'), icon: CloudLightning },
    { to: '/requests', label: t('emergencyRequests'), icon: FilePlus2 },
    { to: '/inventory', label: t('inventory'), icon: Package },
    { to: '/agents', label: t('agents'), icon: Bot },
    { to: '/fleet', label: t('fleet'), icon: Truck },
    { to: '/routes', label: t('routes'), icon: Route },
    { to: '/relieftwin', label: t('reliefTwin'), icon: GitBranch },
    { to: '/analytics', label: t('analytics'), icon: BarChart3 },
    { to: '/organisations', label: t('organisations'), icon: Building2 },
  ];

  async function handleManualSync() {
    const outcomes = await syncNow();
    if (outcomes.length > 0) {
      setSyncMsg(`Synced ${outcomes.length} item(s): ${outcomes.map((o) => o.status).join(', ')}`);
      setTimeout(() => setSyncMsg(null), 5000);
    }
  }

  return (
    <div className="min-h-screen bg-[#080F1D] text-[#F8FAFC] flex">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-800/80 bg-[#0D1728]">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-800/80 px-5">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-[#2563EB] to-[#22D3EE] shadow-md shadow-cyan-500/20">
              <ShieldCheck className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="font-bold tracking-tight text-sm text-white">RESQFLOW AI</div>
              <div className="text-[10px] font-medium uppercase tracking-widest text-cyan-400">Blue Horizon Ops</div>
            </div>
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition ${
                    isActive
                      ? 'bg-[#2563EB]/20 text-cyan-300 border border-cyan-500/30'
                      : 'text-slate-300 hover:bg-[#111F33] hover:text-white border border-transparent'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-slate-800/80 p-3 space-y-2">
          <div className="rounded-lg bg-[#111F33] p-2.5 border border-slate-700/60 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-slate-400">
                {user ? (user.isDemo ? 'Demo Mode Session' : 'Verified OTP User') : 'Guest Preview'}
              </span>
              {user && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                    user.isDemo
                      ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                      : 'bg-teal-500/15 text-teal-300 border border-teal-500/30'
                  }`}
                >
                  {user.isDemo ? 'DEMO' : 'OTP'}
                </span>
              )}
            </div>

            {(!user || user.isDemo) && (
              <select
                aria-label="Demo Role Switcher"
                value={user?.isDemo ? user.role : ''}
                onChange={(e) => {
                  if (e.target.value) enterDemoMode(e.target.value as Parameters<typeof enterDemoMode>[0]);
                }}
                className="w-full rounded bg-[#080F1D] border border-slate-700 px-2 py-1.5 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
              >
                {!user && <option value="">Enter Demo Role...</option>}
                {demoRoles.map((dr) => (
                  <option key={dr.role} value={dr.role}>
                    {dr.label}
                  </option>
                ))}
              </select>
            )}

            {user && !user.isDemo && (
              <div className="text-xs font-semibold text-teal-200">{ROLE_LABELS[user.role]}</div>
            )}

            {user && (
              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
                <span className="truncate">{user.fullName}</span>
                <button
                  onClick={async () => {
                    await logout();
                    navigate('/login');
                  }}
                  title="Logout & Revoke Session"
                  className="text-slate-400 hover:text-red-400 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-64 bg-[#0D1728] border-r border-slate-800 flex flex-col">
            <div className="flex h-14 items-center justify-between px-4 border-b border-slate-800">
              <span className="font-bold text-sm">RESQFLOW AI</span>
              <button onClick={() => setMobileOpen(false)} className="text-slate-300">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium ${
                        isActive ? 'bg-[#2563EB]/20 text-cyan-300' : 'text-slate-300 hover:bg-[#111F33]'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Command Header */}
        <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#080F1D]/90 backdrop-blur px-4 lg:px-6 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button onClick={() => setMobileOpen(true)} className="lg:hidden rounded-lg border border-slate-700 p-1.5 text-slate-300">
                <Menu className="h-5 w-5" />
              </button>
              <div>
                <h1 className="text-base lg:text-lg font-bold tracking-tight text-white">{title}</h1>
                {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Live WebSocket Indicator */}
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                  connected && !effectiveOffline
                    ? 'border-teal-500/40 bg-teal-500/10 text-teal-300'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                }`}
              >
                <Activity className="h-3 w-3" />
                {effectiveOffline ? 'Offline Mode' : connected ? 'ReliefMind Stream Live' : 'Reconnecting'}
              </span>

              {/* OfflineFirst Toggle & Queue */}
              <button
                onClick={() => setSimulatedOffline(!simulatedOffline)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  effectiveOffline
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                    : 'border-slate-700 bg-[#111F33] text-slate-300 hover:border-cyan-400/40'
                }`}
                title="Toggle OfflineFirst Emergency Mode"
              >
                {effectiveOffline ? <WifiOff className="h-3 w-3" /> : <Wifi className="h-3 w-3" />}
                {effectiveOffline ? 'Offline Mode ON' : 'Go Offline'}
                {queue.length > 0 && (
                  <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-black">{queue.length}</span>
                )}
              </button>

              {queue.length > 0 && !effectiveOffline && (
                <button
                  onClick={handleManualSync}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 border border-cyan-400/50 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" /> Sync ({queue.length})
                </button>
              )}

              {/* LanguageBridge Switcher */}
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#111F33] px-2 py-1 text-xs">
                <Globe className="h-3.5 w-3.5 text-cyan-400" />
                <select
                  aria-label="LanguageBridge selector"
                  value={lang}
                  onChange={(e) => setLang(e.target.value as SupportedLang)}
                  className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer"
                >
                  <option value="en" className="bg-[#0D1728]">English</option>
                  <option value="te" className="bg-[#0D1728]">తెలుగు</option>
                  <option value="hi" className="bg-[#0D1728]">हिन्दी</option>
                </select>
              </div>

              {!user && (
                <Link
                  to="/login"
                  className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-600"
                >
                  Sign In
                </Link>
              )}
            </div>
          </div>

          {effectiveOffline && (
            <div className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
              <span>{t('offlineBanner')}</span>
              {lastSyncedAt && (
                <span className="font-mono text-[11px] text-amber-300">
                  Last Synced: {new Date(lastSyncedAt).toLocaleTimeString()}
                </span>
              )}
            </div>
          )}

          {syncMsg && (
            <div className="mt-2 rounded-lg border border-teal-500/40 bg-teal-500/15 px-3 py-1.5 text-xs text-teal-200">
              {syncMsg}
            </div>
          )}
        </header>

        <main className="flex-1 p-4 lg:p-6 space-y-6">{children}</main>
      </div>
    </div>
  );
}
