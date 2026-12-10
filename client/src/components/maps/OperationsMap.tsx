import L from 'leaflet';
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer } from 'react-leaflet';

export interface MapRegion {
  id: string;
  zone_code: string;
  name: string;
  severity: string;
  population_affected: number;
  center_lat: number;
  center_lng: number;
  radius_km: number;
  flood_depth_m: number;
  underserved_flag: number;
}

export interface MapWarehouse {
  id: string;
  code: string;
  name: string;
  lat: number;
  lng: number;
  status: string;
  total_available?: number;
  shortage_categories?: number;
}

export interface MapRequest {
  id: string;
  request_code: string;
  requester_name: string;
  location_label: string;
  lat: number;
  lng: number;
  affected_people: number;
  urgency: string;
  status: string;
  priority_score: number;
}

export interface MapVehicle {
  id: string;
  vehicle_code: string;
  name: string;
  vehicle_type: string;
  status: string;
  driver_name?: string | null;
  lat?: number | null;
  lng?: number | null;
  location_source?: string | null;
  locationSourceLabel?: string;
}

export interface MapRoute {
  id: string;
  route_code: string;
  route_name: string;
  status: string;
  statusLabel?: string;
  distance_km: number;
  known_restrictions?: string | null;
  waypoints: [number, number][];
}

function makeDivIcon(color: string, label: string, shape: 'square' | 'circle' | 'diamond' = 'circle') {
  const radius = shape === 'square' ? '4px' : '9999px';
  const rotate = shape === 'diamond' ? 'transform: rotate(45deg);' : '';
  return L.divIcon({
    className: 'resqflow-map-marker',
    html: `<div style="display:flex;align-items:center;gap:4px;">
      <div style="width:14px;height:14px;background:${color};border:2px solid #F8FAFC;border-radius:${radius};box-shadow:0 0 10px ${color};${rotate}"></div>
      <span style="background:rgba(8,15,29,0.88);color:#F8FAFC;font-size:10px;font-weight:600;padding:1px 5px;border-radius:4px;border:1px solid rgba(148,163,184,0.35);white-space:nowrap;">${label}</span>
    </div>`,
    iconSize: [110, 20],
    iconAnchor: [7, 10],
  });
}

const SEVERITY_COLORS: Record<string, string> = {
  critical: '#EF4444',
  high: '#F59E0B',
  moderate: '#22D3EE',
  low: '#14B8A6',
};

const ROUTE_COLORS: Record<string, string> = {
  available_current_data: '#14B8A6',
  restricted: '#F59E0B',
  closed_verified_report: '#EF4444',
  unverified: '#8B5CF6',
  requires_manual_review: '#F59E0B',
};

export function OperationsMap({
  regions = [],
  warehouses = [],
  requests = [],
  vehicles = [],
  routes = [],
  heightClass = 'h-[420px]',
  showRequests = true,
  showVehicles = true,
  showRoutes = true,
}: {
  regions?: MapRegion[];
  warehouses?: MapWarehouse[];
  requests?: MapRequest[];
  vehicles?: MapVehicle[];
  routes?: MapRoute[];
  heightClass?: string;
  showRequests?: boolean;
  showVehicles?: boolean;
  showRoutes?: boolean;
}) {
  return (
    <div className={`relative w-full overflow-hidden rounded-xl border border-slate-700/60 bg-[#091324] ${heightClass}`}>
      <MapContainer center={[16.995, 81.795]} zoom={11} scrollWheelZoom={true} className="h-full w-full z-0">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        />

        {/* Affected Flood Zones */}
        {regions.map((reg) => {
          const color = SEVERITY_COLORS[reg.severity] ?? '#22D3EE';
          return (
            <Circle
              key={reg.id}
              center={[reg.center_lat, reg.center_lng]}
              radius={reg.radius_km * 700}
              pathOptions={{
                color,
                fillColor: color,
                fillOpacity: reg.severity === 'critical' ? 0.24 : 0.14,
                weight: reg.underserved_flag ? 2.5 : 1.5,
                dashArray: reg.underserved_flag ? '6 4' : undefined,
              }}
            >
              <Popup>
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-slate-100">
                    {reg.zone_code}: {reg.name}
                  </div>
                  <div>Severity: <span className="uppercase font-semibold">{reg.severity}</span></div>
                  <div>Affected Population: {reg.population_affected.toLocaleString()}</div>
                  <div>Flood Depth: {reg.flood_depth_m}m</div>
                  {reg.underserved_flag === 1 && (
                    <div className="text-amber-300 font-semibold">Flagged: Underserved Zone</div>
                  )}
                </div>
              </Popup>
            </Circle>
          );
        })}

        {/* Delivery Routes */}
        {showRoutes &&
          routes.map((rt) => {
            const color = ROUTE_COLORS[rt.status] ?? '#8B5CF6';
            return (
              <Polyline
                key={rt.id}
                positions={rt.waypoints}
                pathOptions={{
                  color,
                  weight: rt.status === 'closed_verified_report' ? 4 : 3,
                  dashArray: rt.status === 'closed_verified_report' ? '8 6' : rt.status === 'requires_manual_review' ? '4 6' : undefined,
                  opacity: 0.88,
                }}
              >
                <Popup>
                  <div className="space-y-1 text-xs max-w-[230px]">
                    <div className="font-bold text-cyan-300">{rt.route_code}</div>
                    <div className="font-medium">{rt.route_name}</div>
                    <div>Status: <span className="font-semibold">{rt.statusLabel ?? rt.status}</span></div>
                    <div>Distance: {rt.distance_km} km</div>
                    {rt.known_restrictions && <div className="text-amber-300">{rt.known_restrictions}</div>}
                    <div className="text-[10px] text-slate-400">Advisory only — not a physical safety guarantee.</div>
                  </div>
                </Popup>
              </Polyline>
            );
          })}

        {/* Warehouses */}
        {warehouses.map((wh) => (
          <Marker
            key={wh.id}
            position={[wh.lat, wh.lng]}
            icon={makeDivIcon(wh.shortage_categories && wh.shortage_categories > 0 ? '#F59E0B' : '#2563EB', wh.code, 'square')}
          >
            <Popup>
              <div className="space-y-1 text-xs">
                <div className="font-bold text-blue-300">{wh.code} — {wh.name}</div>
                <div>Status: {wh.status}</div>
                {wh.total_available !== undefined && <div>Available Units: {wh.total_available.toLocaleString()}</div>}
                {wh.shortage_categories !== undefined && wh.shortage_categories > 0 && (
                  <div className="text-amber-300">{wh.shortage_categories} category shortage alert(s)</div>
                )}
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Relief Request Hotspots */}
        {showRequests &&
          requests
            .filter((r) => r.status !== 'fulfilled')
            .map((req) => (
              <Marker
                key={req.id}
                position={[req.lat, req.lng]}
                icon={makeDivIcon(SEVERITY_COLORS[req.urgency] ?? '#EF4444', req.request_code, 'diamond')}
              >
                <Popup>
                  <div className="space-y-1 text-xs">
                    <div className="font-bold text-red-300">{req.request_code} ({req.urgency.toUpperCase()})</div>
                    <div>{req.requester_name}</div>
                    <div>Location: {req.location_label}</div>
                    <div>Affected: {req.affected_people} people</div>
                    <div>FairShare Score: {req.priority_score}</div>
                  </div>
                </Popup>
              </Marker>
            ))}

        {/* Fleet Vehicles */}
        {showVehicles &&
          vehicles
            .filter((v) => typeof v.lat === 'number' && typeof v.lng === 'number')
            .map((v) => (
              <Marker
                key={v.id}
                position={[v.lat!, v.lng!]}
                icon={makeDivIcon(v.status === 'unavailable' || v.status === 'maintenance' ? '#64748B' : '#22D3EE', v.vehicle_code, 'circle')}
              >
                <Popup>
                  <div className="space-y-1 text-xs">
                    <div className="font-bold text-cyan-300">{v.vehicle_code} — {v.name}</div>
                    <div>Status: {v.status}</div>
                    <div>Driver: {v.driver_name ?? 'Unassigned'}</div>
                    <div>Telemetry: <span className="font-semibold text-amber-200">{v.locationSourceLabel ?? v.location_source}</span></div>
                  </div>
                </Popup>
              </Marker>
            ))}
      </MapContainer>

      {/* Map Legend Overlay */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap gap-2 rounded-lg border border-slate-700/80 bg-[#080F1D]/90 px-3 py-1.5 text-[11px] text-slate-200 backdrop-blur">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Critical Zone / Closed Road</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-blue-500" /> Warehouse</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-cyan-400" /> Fleet Vehicle</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-teal-400" /> Available Corridor</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Restricted / Low Stock</span>
      </div>
    </div>
  );
}
