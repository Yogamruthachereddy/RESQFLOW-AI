# RESQFLOW AI

**Resilient Emergency Supply & Quick-response Flow Intelligence**

> *"When Every Second Counts, Intelligence Moves Relief."*
> *"Don't just monitor disasters. Coordinate the response."*

RESQFLOW AI is an autonomous, human-supervised, multi-agent disaster response and intelligent humanitarian supply chain coordination platform. Built for floods, cyclones, earthquakes, landslides, and large-scale emergencies, it connects relief organisations, warehouses, suppliers, drivers, volunteers, and affected communities through collaborative AI.

---

## Core Innovations

1. **RELIEFMIND — Collaborative Multi-Agent Intelligence**
   - Central event-driven orchestrator coordinating 8 specialized agents (`DisasterPulse`, `NeedSignal`, `StockWise`, `RouteShield`, `FleetSync`, `FairShare`, `ConnectAI`, `ImpactIQ`) with retry handling, conflict validation, structured inter-agent messages, execution history, and mandatory human approvals for sensitive operations.
   - Interactive **Ask ReliefMind** assistant grounded in live database records.
2. **RELIEFTWIN — Interactive Disaster Digital Twin**
   - Real-time geospatial representation of affected zones, severity, warehouses, demand hotspots, fleet vehicles, and verified road closures.
   - 7 scenario triggers + Before/After comparison metrics + interactive **Time Slider** replay (explicitly labeled as simulation output).
3. **FAIRSHARE — Equitable Relief Distribution Engine**
   - Multi-criteria explainable priority scoring across severity, affected people, supply criticality, wait time, accessibility challenges, and underserved safeguards (zero protected personal attributes).
4. **ROUTESHIELD — Adaptive Delivery Intelligence**
   - OpenStreetMap + Leaflet corridor evaluation with explicit safety statuses (`Available according to current data`, `Restricted`, `Closed according to verified report`, `Unverified`, `Requires manual review`). Never declares unverified roads safe.
5. **PROOF OF RELIEF — End-to-End Accountability**
   - Supply ID batch traceability (`SUPPLIER → WAREHOUSE → ALLOCATION → DISPATCH → DISTRIBUTION CENTRE → DELIVERY CONFIRMATION`) with QR code generation, scanning, append-only audit logs, and digital delivery receipts.
6. **Additional Modules**
   - **Lifeline Priority Queue**, **SupplyBridge** (cross-org surplus sharing), **OfflineFirst** PWA mode with sync queue & conflict detection, **LanguageBridge** (English, Telugu `తెలుగు`, Hindi `हिन्दी`), **VolunteerConnect** (skill-authorized task assignment), and **SmartShortage Radar**.

---

## Project Structure

```text
├── .env.example                 # Environment & provider configuration
├── package.json                 # Workspace scripts (dev, build, seed, test)
├── supabase/migrations/         # PostgreSQL 34-table schema, RLS & atomic RPCs
│   ├── 001_schema.sql
│   └── 002_rls_and_rpcs.sql
├── server/                      # Node.js + Express + TypeScript + WebSocket + SQLite
│   └── src/
│       ├── agents/              # ReliefMind orchestrator + 8 specialist agents + Ask ReliefMind
│       ├── config/              # Environment loader
│       ├── db/                  # 34-table relational schema, ACID transactions, Blue Horizon seed
│       ├── integrations/        # Weather, Routing, GPS, LLM, and Multilingual adapters
│       ├── middleware/          # JWT auth, 7-role RBAC, rate limiting, data minimization
│       ├── realtime/            # WebSocket live event hub
│       ├── routes/              # Modular REST APIs
│       ├── services/            # Atomic inventory reservations, Proof of Relief, ReliefTwin
│       └── tests/               # 20-scenario end-to-end automated verification suite
└── client/                      # React 19 + Vite + Tailwind CSS + Leaflet + Recharts + PWA
    ├── public/                  # manifest.webmanifest & OfflineFirst sw.js
    └── src/
        ├── components/          # AppShell, OperationsMap, JudgeControlBar, StatusBadge
        ├── context/             # Auth, LanguageBridge, OfflineFirst, WebSocket
        └── pages/               # Landing + 10 Command Center modules + Login
```

---

## Quick Start (Local Hackathon Setup)

### Prerequisites
- Node.js `>= 22` (tested on Node `26.15.0` with built-in `node:sqlite`)
- `pnpm` (`>= 10`)

### 1. Install Dependencies
```bash
pnpm install
```

### 2. Run Automated Tests (All 20 Scenarios)
```bash
pnpm test
```

### 3. Build Backend & Frontend
```bash
pnpm build
```

### 4. Start Full-Stack Application
```bash
pnpm dev
```
- **Frontend Command Center**: `http://localhost:5173`
- **Backend REST API**: `http://localhost:4000/api/health`
- **WebSocket Stream**: `ws://localhost:4000/ws`

---

## Passwordless Authentication & Judge Demo Mode

RESQFLOW AI uses **zero passwords**:

1. **Real Users — Continue with Email OTP** (`/login`):
   - Supports Sign In and Registration via 6-digit single-use Email OTP codes (`POST /api/auth/otp/request` & `POST /api/auth/otp/verify`), backed by Supabase Auth when configured or local HMAC-SHA256 OTP challenges in dev mode.
2. **Hackathon Judges — One-Click Demo Mode** (`/login` or sidebar):
   - Creates a temporary, revocable, backend-validated demo session (`POST /api/auth/demo-session`) strictly restricted to an approved 6-role allowlist (`emergency_admin`, `relief_coordinator`, `warehouse_manager`, `driver`, `ngo_supplier`, `volunteer`).
   - Demo sessions operate in an isolated demo workspace (`is_demo = 1`) and cannot view or modify real-user production data.

---

## Key REST API Endpoints

- `GET /api/auth/demo-roles` | `POST /api/auth/demo-session`
- `POST /api/auth/otp/request` | `POST /api/auth/otp/verify` | `POST /api/auth/logout` | `GET /api/auth/me`
- `GET /api/dashboard/overview` | `GET /api/dashboard/map-state`
- `GET /api/disasters` | `POST /api/disasters/refresh-weather` | `POST /api/disasters/alerts`
- `GET /api/requests` | `POST /api/requests`
- `GET /api/inventory` | `POST /api/inventory/batches` | `GET /api/inventory/batches/scan/:supplyId`
- `POST /api/allocations/fairshare-compare` | `POST /api/allocations/:id/reserve`
- `GET /api/fleet` | `POST /api/fleet/dispatch` | `POST /api/fleet/deliveries/:id/confirm-proof`
- `GET /api/routes` | `POST /api/routes/report-closure`
- `GET /api/agents` | `POST /api/agents/approvals/:id/decide` | `POST /api/agents/ask`
- `GET /api/simulations` | `POST /api/simulations/run` | `POST /api/simulations/reset`
- `GET /api/analytics/impact` | `GET /api/analytics/shortage-radar` | `GET /api/analytics/export-csv`
- `POST /api/sync/offline-queue`

---

## Supabase & Production Deployment

1. Provision a Supabase project and apply `supabase/migrations/001_schema.sql` and `supabase/migrations/002_rls_and_rpcs.sql`.
2. Copy `.env.example` to `.env` and set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `OPENAI_API_KEY` or `GEMINI_API_KEY`, `WEATHER_PROVIDER=open-meteo`, `ROUTING_PROVIDER=osrm`.
3. Build with `pnpm build` and run `pnpm start` behind TLS reverse proxy, serving `client/dist`.
