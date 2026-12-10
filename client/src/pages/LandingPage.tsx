import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Bot,
  CloudLightning,
  Compass,
  GitBranch,
  HeartHandshake,
  Lock,
  PackageCheck,
  QrCode,
  Route,
  Scale,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { OperationsMap, type MapRegion, type MapRoute, type MapVehicle, type MapWarehouse } from '../components/maps/OperationsMap';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

export function LandingPage() {
  const { enterDemoMode } = useAuth();
  const navigate = useNavigate();
  const [mapData, setMapData] = useState<{
    regions: MapRegion[];
    warehouses: MapWarehouse[];
    routes: MapRoute[];
    vehicles: MapVehicle[];
  }>({ regions: [], warehouses: [], routes: [], vehicles: [] });

  useEffect(() => {
    apiFetch<{
      regions: MapRegion[];
      warehouses: MapWarehouse[];
      routes: MapRoute[];
      vehicles: MapVehicle[];
    }>('/api/dashboard/map-state', { skipAuth: true })
      .then(setMapData)
      .catch(() => undefined);
  }, []);

  async function launchDemo() {
    await enterDemoMode('emergency_admin');
    navigate('/command');
  }

  const agents = [
    { name: 'DisasterPulse', role: 'Weather & Severity Intel', icon: CloudLightning, color: 'text-cyan-400' },
    { name: 'NeedSignal', role: 'Predictive Demand Radar', icon: Activity, color: 'text-blue-400' },
    { name: 'StockWise', role: 'Transaction-Safe Inventory', icon: PackageCheck, color: 'text-teal-400' },
    { name: 'RouteShield', role: 'Dynamic Corridor Intel', icon: Route, color: 'text-amber-400' },
    { name: 'FleetSync', role: 'Vehicle & Telemetry Sync', icon: Truck, color: 'text-cyan-300' },
    { name: 'FairShare', role: 'Equitable Allocation AI', icon: Scale, color: 'text-violet-400' },
    { name: 'ConnectAI', role: 'EN / TE / HI Alerts', icon: HeartHandshake, color: 'text-teal-300' },
    { name: 'ImpactIQ', role: 'Proof of Relief Analytics', icon: ShieldCheck, color: 'text-blue-300' },
  ];

  return (
    <div className="min-h-screen bg-[#080F1D] text-[#F8FAFC]">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#080F1D]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-[#2563EB] to-[#22D3EE]">
              <ShieldCheck className="h-5 w-5 text-white" />
            </div>
            <div>
              <span className="font-bold tracking-tight text-white">RESQFLOW AI</span>
              <span className="ml-2 hidden sm:inline text-xs text-cyan-400">
                Resilient Emergency Supply & Quick-response Flow Intelligence
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Link
              to="/login"
              className="rounded-lg border border-slate-700 bg-[#111F33] px-3.5 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50"
            >
              Sign In / Register
            </Link>
            <button
              onClick={launchDemo}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-600 cursor-pointer shadow-lg shadow-blue-600/25"
            >
              Launch Live Demo <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-800/80 bg-gradient-to-b from-[#0D1728] via-[#080F1D] to-[#080F1D] py-14 lg:py-20">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-12">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="lg:col-span-6 space-y-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-cyan-300">
              <Bot className="h-3.5 w-3.5" /> Don&apos;t just monitor disasters. Coordinate the response.
            </div>

            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.1]">
              WHEN DISASTER STRIKES,{' '}
              <span className="bg-gradient-to-r from-[#22D3EE] via-[#2563EB] to-[#14B8A6] bg-clip-text text-transparent">
                INTELLIGENCE DELIVERS HOPE.
              </span>
            </h1>

            <p className="text-base sm:text-lg text-slate-300 leading-relaxed">
              One intelligent network. Multiple AI agents. Coordinated relief for every affected community.
            </p>

            <p className="text-xs sm:text-sm text-slate-400">
              &ldquo;When Every Second Counts, Intelligence Moves Relief.&rdquo; Built for floods, cyclones, earthquakes,
              landslides, and large-scale humanitarian logistics with human-supervised autonomous workflows.
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                onClick={launchDemo}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#22D3EE] px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 hover:opacity-95 cursor-pointer"
              >
                Enter Operation Blue Horizon <ArrowRight className="h-4 w-4" />
              </button>
              <Link
                to="/relieftwin"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#111F33] px-5 py-3 text-sm font-semibold text-slate-200 hover:border-cyan-400/50"
              >
                <GitBranch className="h-4 w-4 text-violet-400" /> Explore ReliefTwin
              </Link>
            </div>

            {/* Community Impact Stats */}
            <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-800/80">
              <div>
                <div className="text-xl font-bold text-cyan-300">8 Agents</div>
                <div className="text-[11px] text-slate-400">Event-driven ReliefMind</div>
              </div>
              <div>
                <div className="text-xl font-bold text-teal-300">100% ACID</div>
                <div className="text-[11px] text-slate-400">Zero double stock allocation</div>
              </div>
              <div>
                <div className="text-xl font-bold text-violet-300">3 Languages</div>
                <div className="text-[11px] text-slate-400">EN • తెలుగు • हिन्दी</div>
              </div>
            </div>
          </motion.div>

          {/* Interactive Map Preview + Animated Relief Network */}
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="lg:col-span-6 space-y-3"
          >
            <div className="rounded-2xl border border-slate-700/70 bg-[#111F33] p-3 shadow-2xl">
              <div className="flex items-center justify-between px-1 pb-2 text-xs">
                <span className="font-semibold text-cyan-300 flex items-center gap-1.5">
                  <Compass className="h-3.5 w-3.5" /> Operation Blue Horizon — Live Flood Digital Map
                </span>
                <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-300 border border-amber-500/30">
                  5 Zones • 4 Depots • 8 Vehicles
                </span>
              </div>
              <OperationsMap
                regions={mapData.regions}
                warehouses={mapData.warehouses}
                routes={mapData.routes}
                vehicles={mapData.vehicles}
                showRequests={false}
                heightClass="h-[340px]"
              />
            </div>
          </motion.div>
        </div>
      </section>

      {/* Multi-Agent Network Showcase */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-cyan-400">Signature Innovation 01</div>
            <h2 className="text-2xl font-bold text-white mt-1">ReliefMind — 8 Collaborative Specialist Agents</h2>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              Instead of a generic chatbot, eight specialised agents exchange structured events, enforce safety boundaries,
              and escalate sensitive actions for human coordinator approval.
            </p>
          </div>
          <Link to="/agents" className="text-xs font-semibold text-cyan-300 hover:underline flex items-center gap-1">
            Open Agent Collaboration Center <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {agents.map((ag, idx) => {
            const Icon = ag.icon;
            return (
              <motion.div
                key={ag.name}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: idx * 0.04 }}
                className="rounded-xl border border-slate-800 bg-[#111F33] p-4 hover:border-cyan-500/40 transition"
              >
                <div className="flex items-center justify-between mb-2">
                  <Icon className={`h-5 w-5 ${ag.color}`} />
                  <span className="font-mono text-[10px] text-slate-500">AGENT-0{idx + 1}</span>
                </div>
                <div className="font-semibold text-sm text-white">{ag.name}</div>
                <div className="text-xs text-slate-400 mt-0.5">{ag.role}</div>
              </motion.div>
            );
          })}
        </div>

        {/* How It Works & Five Innovations */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4">
          <div className="rounded-xl border border-slate-800 bg-[#0D1728] p-5 space-y-2">
            <GitBranch className="h-5 w-5 text-violet-400" />
            <h3 className="font-semibold text-white">ReliefTwin Digital Twin</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Simulate rainfall spikes, road closures, stock depletion, or vehicle breakdowns with before/after metrics and a
              time-slider replay — clearly labeled as simulations.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#0D1728] p-5 space-y-2">
            <Scale className="h-5 w-5 text-teal-400" />
            <h3 className="font-semibold text-white">FairShare Equitable Allocation</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Explainable priority scoring balancing severity, affected people, wait time, accessibility, and underserved
              safeguards — with zero protected personal characteristics.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#0D1728] p-5 space-y-2">
            <QrCode className="h-5 w-5 text-cyan-400" />
            <h3 className="font-semibold text-white">Proof of Relief Traceability</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              End-to-end Supply ID tracking from Supplier to Delivery Confirmation with QR scanning, append-only events,
              and human-in-the-loop governance.
            </p>
          </div>
        </div>

        {/* Security & Human-in-the-Loop Guarantee */}
        <div className="rounded-xl border border-blue-500/30 bg-[#0D1728] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Lock className="h-5 w-5 text-blue-400 mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-white">Human-Supervised Autonomous Safety Guardrails</div>
              <p className="text-xs text-slate-400 mt-0.5">
                AI agents never auto-dispatch vehicles, reserve inventory without coordinator authorization, or label unverified roads safe.
              </p>
            </div>
          </div>
          <button
            onClick={launchDemo}
            className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-600 cursor-pointer"
          >
            Start Demo Walkthrough
          </button>
        </div>
      </section>
    </div>
  );
}
