-- RESQFLOW AI - Complete Supabase PostgreSQL Schema Migration
-- Includes all 34 relational tables, enums, UUID PKs, foreign keys, indexes, and integrity constraints.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Status & Role Enums
CREATE TYPE user_role AS ENUM (
  'emergency_admin', 'relief_coordinator', 'warehouse_manager',
  'driver', 'ngo_supplier', 'volunteer', 'public_requester'
);

CREATE TYPE org_type AS ENUM ('ngo', 'warehouse_operator', 'supplier', 'hospital', 'transport_provider', 'volunteer_group', 'government');
CREATE TYPE severity_level AS ENUM ('low', 'moderate', 'high', 'critical');
CREATE TYPE request_status AS ENUM ('pending', 'triaged', 'allocated', 'dispatched', 'partially_fulfilled', 'fulfilled', 'cancelled');
CREATE TYPE approval_status AS ENUM ('pending', 'approved', 'rejected', 'expired');
CREATE TYPE route_status AS ENUM (
  'available_current_data', 'restricted', 'closed_verified_report', 'unverified', 'requires_manual_review'
);
CREATE TYPE gps_source_type AS ENUM ('real_gps', 'simulated_demo', 'last_known');
CREATE TYPE delivery_status AS ENUM ('queued', 'assigned', 'in_transit', 'delayed', 'reroute_pending', 'arrived', 'delivered', 'cancelled');

-- 1. profiles (Passwordless: Email OTP for real users, isolated seeded profiles for Demo Mode)
CREATE TABLE profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'public_requester',
  phone TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'te', 'hi')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1b. user_sessions (Tracks active sessions for expiration & revocation)
CREATE TABLE user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role user_role NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1c. email_otps (Hashed single-use Email OTP challenges)
CREATE TABLE email_otps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('login', 'register')),
  pending_name TEXT,
  pending_role user_role,
  pending_language TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. organisations
CREATE TABLE organisations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  type org_type NOT NULL,
  contact_email TEXT NOT NULL,
  contact_phone TEXT,
  region TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. organisation_members
CREATE TABLE organisation_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  member_role TEXT NOT NULL DEFAULT 'member',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, profile_id)
);

-- 4. disaster_incidents
CREATE TABLE disaster_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  disaster_type TEXT NOT NULL CHECK (disaster_type IN ('flood', 'cyclone', 'earthquake', 'landslide', 'severe_storm', 'humanitarian_crisis')),
  severity severity_level NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('monitoring', 'active', 'contained', 'resolved')),
  region_name TEXT NOT NULL,
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  summary TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. affected_regions
CREATE TABLE affected_regions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES disaster_incidents(id) ON DELETE CASCADE,
  zone_code TEXT NOT NULL,
  name TEXT NOT NULL,
  severity severity_level NOT NULL,
  population_total INTEGER NOT NULL CHECK (population_total >= 0),
  population_affected INTEGER NOT NULL CHECK (population_affected >= 0),
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  radius_km DOUBLE PRECISION NOT NULL DEFAULT 5.0,
  accessibility_score DOUBLE PRECISION NOT NULL DEFAULT 0.6 CHECK (accessibility_score >= 0 AND accessibility_score <= 1),
  flood_depth_m DOUBLE PRECISION NOT NULL DEFAULT 0,
  prior_assistance_count INTEGER NOT NULL DEFAULT 0,
  underserved_flag BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. weather_observations
CREATE TABLE weather_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES disaster_incidents(id) ON DELETE CASCADE,
  region_id UUID REFERENCES affected_regions(id) ON DELETE SET NULL,
  rainfall_mm_hr DOUBLE PRECISION NOT NULL DEFAULT 0,
  wind_speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 0,
  temperature_c DOUBLE PRECISION NOT NULL DEFAULT 26,
  humidity_pct DOUBLE PRECISION NOT NULL DEFAULT 80,
  forecast_summary TEXT NOT NULL,
  source_name TEXT NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. disaster_alerts
CREATE TABLE disaster_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES disaster_incidents(id) ON DELETE CASCADE,
  region_id UUID REFERENCES affected_regions(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  severity severity_level NOT NULL,
  alert_type TEXT NOT NULL,
  message TEXT NOT NULL,
  source_name TEXT NOT NULL,
  confidence DOUBLE PRECISION NOT NULL DEFAULT 0.85,
  acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. relief_requests
CREATE TABLE relief_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_code TEXT UNIQUE NOT NULL,
  incident_id UUID NOT NULL REFERENCES disaster_incidents(id) ON DELETE CASCADE,
  region_id UUID NOT NULL REFERENCES affected_regions(id) ON DELETE RESTRICT,
  requester_profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  organisation_id UUID REFERENCES organisations(id) ON DELETE SET NULL,
  requester_name TEXT NOT NULL,
  contact_phone_masked TEXT,
  contact_email_masked TEXT,
  location_label TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  affected_people INTEGER NOT NULL CHECK (affected_people > 0),
  urgency severity_level NOT NULL,
  status request_status NOT NULL DEFAULT 'pending',
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'te', 'hi')),
  notes TEXT,
  priority_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  priority_explanation TEXT,
  is_offline_draft BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. relief_request_items
CREATE TABLE relief_request_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES relief_requests(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  item_name TEXT NOT NULL,
  unit TEXT NOT NULL,
  requested_qty INTEGER NOT NULL CHECK (requested_qty > 0),
  allocated_qty INTEGER NOT NULL DEFAULT 0 CHECK (allocated_qty >= 0),
  fulfilled_qty INTEGER NOT NULL DEFAULT 0 CHECK (fulfilled_qty >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. warehouses
CREATE TABLE warehouses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  region_name TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  capacity_units INTEGER NOT NULL CHECK (capacity_units > 0),
  status TEXT NOT NULL DEFAULT 'operational' CHECK (status IN ('operational', 'low_stock', 'flood_impacted', 'offline')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. inventory
CREATE TABLE inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  item_name TEXT NOT NULL,
  unit TEXT NOT NULL,
  available_qty INTEGER NOT NULL DEFAULT 0 CHECK (available_qty >= 0),
  reserved_qty INTEGER NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0),
  dispatched_qty INTEGER NOT NULL DEFAULT 0 CHECK (dispatched_qty >= 0),
  reorder_threshold INTEGER NOT NULL DEFAULT 100 CHECK (reorder_threshold >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (warehouse_id, category)
);

-- 12. inventory_batches
CREATE TABLE inventory_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supply_id TEXT UNIQUE NOT NULL,
  inventory_id UUID NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  supplier_name TEXT NOT NULL,
  category TEXT NOT NULL,
  quantity_initial INTEGER NOT NULL CHECK (quantity_initial > 0),
  quantity_remaining INTEGER NOT NULL CHECK (quantity_remaining >= 0),
  expiry_date DATE,
  qr_payload TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'warehouse' CHECK (stage IN ('supplier', 'warehouse', 'allocated', 'dispatched', 'distribution_centre', 'delivered')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. suppliers
CREATE TABLE suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  categories TEXT NOT NULL,
  lead_time_hours INTEGER NOT NULL DEFAULT 6,
  reliability_score DOUBLE PRECISION NOT NULL DEFAULT 0.92,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. supply_offers
CREATE TABLE supply_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL,
  target_warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'offered' CHECK (status IN ('offered', 'accepted', 'in_transit', 'received', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. supply_orders
CREATE TABLE supply_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code TEXT UNIQUE NOT NULL,
  request_id UUID NOT NULL REFERENCES relief_requests(id) ON DELETE CASCADE,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  organisation_id UUID REFERENCES organisations(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval', 'approved', 'picking', 'dispatched', 'delivered', 'cancelled')),
  approved_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. supply_allocations
CREATE TABLE supply_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES supply_orders(id) ON DELETE CASCADE,
  request_id UUID NOT NULL REFERENCES relief_requests(id) ON DELETE CASCADE,
  request_item_id UUID NOT NULL REFERENCES relief_request_items(id) ON DELETE CASCADE,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  inventory_id UUID NOT NULL REFERENCES inventory(id) ON DELETE RESTRICT,
  batch_id UUID REFERENCES inventory_batches(id) ON DELETE SET NULL,
  recommended_qty INTEGER NOT NULL CHECK (recommended_qty > 0),
  approved_qty INTEGER NOT NULL DEFAULT 0 CHECK (approved_qty >= 0),
  fairshare_score DOUBLE PRECISION NOT NULL,
  explanation TEXT NOT NULL,
  status approval_status NOT NULL DEFAULT 'pending',
  reviewed_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (request_item_id, warehouse_id, status)
);

-- 17. vehicles
CREATE TABLE vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('truck', '4x4_utility', 'rescue_boat', 'refrigerated_van', 'cargo_van')),
  capacity_units INTEGER NOT NULL CHECK (capacity_units > 0),
  organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'assigned', 'in_transit', 'maintenance', 'unavailable')),
  fuel_pct INTEGER NOT NULL DEFAULT 90 CHECK (fuel_pct >= 0 AND fuel_pct <= 100),
  water_ford_capable BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. drivers
CREATE TABLE drivers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  license_number TEXT UNIQUE NOT NULL,
  assigned_vehicle_id UUID REFERENCES vehicles(id) ON DELETE SET NULL,
  availability_status TEXT NOT NULL DEFAULT 'on_duty' CHECK (availability_status IN ('on_duty', 'off_duty', 'on_route')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 19. vehicle_locations
CREATE TABLE vehicle_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 0,
  heading_deg DOUBLE PRECISION NOT NULL DEFAULT 0,
  location_source gps_source_type NOT NULL DEFAULT 'simulated_demo',
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 20. delivery_routes
CREATE TABLE delivery_routes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_code TEXT UNIQUE NOT NULL,
  origin_warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  destination_region_id UUID NOT NULL REFERENCES affected_regions(id) ON DELETE RESTRICT,
  route_name TEXT NOT NULL,
  distance_km DOUBLE PRECISION NOT NULL CHECK (distance_km > 0),
  estimated_duration_min INTEGER,
  waypoints_json JSONB NOT NULL,
  road_source TEXT NOT NULL,
  status route_status NOT NULL DEFAULT 'available_current_data',
  known_restrictions TEXT,
  weather_warning TEXT,
  unverified_sections TEXT,
  confidence DOUBLE PRECISION NOT NULL DEFAULT 0.78,
  last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. deliveries
CREATE TABLE deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_code TEXT UNIQUE NOT NULL,
  order_id UUID NOT NULL REFERENCES supply_orders(id) ON DELETE CASCADE,
  vehicle_id UUID REFERENCES vehicles(id) ON DELETE SET NULL,
  driver_id UUID REFERENCES drivers(id) ON DELETE SET NULL,
  route_id UUID REFERENCES delivery_routes(id) ON DELETE SET NULL,
  status delivery_status NOT NULL DEFAULT 'queued',
  eta_minutes INTEGER,
  dispatched_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  proof_qr_code TEXT,
  proof_recipient_name TEXT,
  proof_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 22. delivery_events (append-only)
CREATE TABLE delivery_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id UUID NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES inventory_batches(id) ON DELETE SET NULL,
  stage TEXT NOT NULL,
  description TEXT NOT NULL,
  actor_profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 23. ai_agents
CREATE TABLE ai_agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  codename TEXT UNIQUE NOT NULL,
  specialty TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'analyzing', 'awaiting_approval', 'completed', 'warning', 'error')),
  current_task TEXT,
  last_execution_at TIMESTAMPTZ,
  last_output_summary TEXT,
  confidence DOUBLE PRECISION NOT NULL DEFAULT 0.9,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 24. agent_tasks
CREATE TABLE agent_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID NOT NULL,
  event_id UUID NOT NULL,
  agent_id TEXT NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  input_references JSONB NOT NULL DEFAULT '[]'::jsonb,
  output_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  reasoning_summary TEXT NOT NULL,
  confidence DOUBLE PRECISION NOT NULL DEFAULT 0.85,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('queued', 'running', 'completed', 'awaiting_approval', 'failed', 'retrying')),
  retry_count INTEGER NOT NULL DEFAULT 0,
  error_state TEXT,
  approval_required BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 25. agent_events
CREATE TABLE agent_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID NOT NULL,
  event_type TEXT NOT NULL,
  source_agent_id TEXT REFERENCES ai_agents(id) ON DELETE SET NULL,
  payload_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 26. agent_messages
CREATE TABLE agent_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID NOT NULL,
  from_agent_id TEXT NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  to_agent_id TEXT NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  message_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 27. agent_approvals
CREATE TABLE agent_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID NOT NULL,
  task_id UUID NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL CHECK (action_type IN ('inventory_allocation', 'vehicle_dispatch', 'route_reroute', 'replenishment_order', 'incident_escalation')),
  target_entity_type TEXT NOT NULL,
  target_entity_id TEXT NOT NULL,
  title TEXT NOT NULL,
  explanation TEXT NOT NULL,
  recommended_payload JSONB NOT NULL,
  status approval_status NOT NULL DEFAULT 'pending',
  reviewed_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  review_notes TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 28. notifications
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_role user_role,
  recipient_profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  channel TEXT NOT NULL DEFAULT 'in_app',
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'te', 'hi')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  severity severity_level NOT NULL DEFAULT 'moderate',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 29. volunteers
CREATE TABLE volunteers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  organisation_id UUID REFERENCES organisations(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  skills TEXT NOT NULL,
  certification_level TEXT NOT NULL DEFAULT 'basic_relief',
  availability_status TEXT NOT NULL DEFAULT 'available' CHECK (availability_status IN ('available', 'assigned', 'unavailable')),
  region_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 30. volunteer_tasks
CREATE TABLE volunteer_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  volunteer_id UUID REFERENCES volunteers(id) ON DELETE SET NULL,
  region_id UUID NOT NULL REFERENCES affected_regions(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  required_skill TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'assigned', 'in_progress', 'completed')),
  approved_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  completion_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 31. distribution_records
CREATE TABLE distribution_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id UUID NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES inventory_batches(id) ON DELETE CASCADE,
  region_id UUID NOT NULL REFERENCES affected_regions(id) ON DELETE RESTRICT,
  category TEXT NOT NULL,
  quantity_delivered INTEGER NOT NULL CHECK (quantity_delivered > 0),
  receipt_code TEXT UNIQUE NOT NULL,
  verified_by_name TEXT NOT NULL,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 32. simulations
CREATE TABLE simulations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  scenario_type TEXT NOT NULL,
  is_simulation BOOLEAN NOT NULL DEFAULT TRUE,
  baseline_metrics JSONB NOT NULL,
  projected_metrics JSONB NOT NULL,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 33. simulation_events
CREATE TABLE simulation_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  simulation_id UUID NOT NULL REFERENCES simulations(id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL,
  agent_id TEXT REFERENCES ai_agents(id) ON DELETE SET NULL,
  event_title TEXT NOT NULL,
  event_detail TEXT NOT NULL,
  metrics_snapshot JSONB NOT NULL,
  simulated_timestamp TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 34. audit_logs (append-only)
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Performance Indexes
CREATE INDEX idx_relief_requests_region ON relief_requests(region_id, status);
CREATE INDEX idx_inventory_warehouse ON inventory(warehouse_id, category);
CREATE INDEX idx_deliveries_status ON deliveries(status);
CREATE INDEX idx_agent_tasks_workflow ON agent_tasks(workflow_id, agent_id);
CREATE INDEX idx_agent_approvals_status ON agent_approvals(status);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_vehicle_locations_vehicle ON vehicle_locations(vehicle_id, recorded_at DESC);
