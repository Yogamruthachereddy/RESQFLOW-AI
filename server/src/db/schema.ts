import { DatabaseSync } from 'node:sqlite';

export function createSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    -- 1. profiles (Passwordless: no passwords stored)
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'public_requester' CHECK (role IN (
        'emergency_admin', 'relief_coordinator', 'warehouse_manager',
        'driver', 'ngo_supplier', 'volunteer', 'public_requester'
      )),
      phone TEXT,
      preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'te', 'hi')),
      is_demo INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 1b. user_sessions (tracks session expiration & logout revocation)
    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 1c. email_otps (hashed single-use OTP verification codes)
    CREATE TABLE IF NOT EXISTS email_otps (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('login', 'register')),
      pending_name TEXT,
      pending_role TEXT,
      pending_language TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 2. organisations
    CREATE TABLE IF NOT EXISTS organisations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('ngo', 'warehouse_operator', 'supplier', 'hospital', 'transport_provider', 'volunteer_group', 'government')),
      contact_email TEXT NOT NULL,
      contact_phone TEXT,
      region TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      verified INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 3. organisation_members
    CREATE TABLE IF NOT EXISTS organisation_members (
      id TEXT PRIMARY KEY,
      organisation_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      member_role TEXT NOT NULL DEFAULT 'member',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (organisation_id, profile_id)
    );

    -- 4. disaster_incidents
    CREATE TABLE IF NOT EXISTS disaster_incidents (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      disaster_type TEXT NOT NULL CHECK (disaster_type IN ('flood', 'cyclone', 'earthquake', 'landslide', 'severe_storm', 'humanitarian_crisis')),
      severity TEXT NOT NULL CHECK (severity IN ('low', 'moderate', 'high', 'critical')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('monitoring', 'active', 'contained', 'resolved')),
      region_name TEXT NOT NULL,
      center_lat REAL NOT NULL,
      center_lng REAL NOT NULL,
      summary TEXT NOT NULL,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 5. affected_regions
    CREATE TABLE IF NOT EXISTS affected_regions (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL REFERENCES disaster_incidents(id) ON DELETE CASCADE,
      zone_code TEXT NOT NULL,
      name TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('low', 'moderate', 'high', 'critical')),
      population_total INTEGER NOT NULL CHECK (population_total >= 0),
      population_affected INTEGER NOT NULL CHECK (population_affected >= 0),
      center_lat REAL NOT NULL,
      center_lng REAL NOT NULL,
      radius_km REAL NOT NULL DEFAULT 5.0,
      accessibility_score REAL NOT NULL DEFAULT 0.6 CHECK (accessibility_score >= 0 AND accessibility_score <= 1),
      flood_depth_m REAL NOT NULL DEFAULT 0,
      prior_assistance_count INTEGER NOT NULL DEFAULT 0,
      underserved_flag INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 6. weather_observations
    CREATE TABLE IF NOT EXISTS weather_observations (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL REFERENCES disaster_incidents(id) ON DELETE CASCADE,
      region_id TEXT REFERENCES affected_regions(id) ON DELETE SET NULL,
      rainfall_mm_hr REAL NOT NULL DEFAULT 0,
      wind_speed_kmh REAL NOT NULL DEFAULT 0,
      temperature_c REAL NOT NULL DEFAULT 26,
      humidity_pct REAL NOT NULL DEFAULT 80,
      forecast_summary TEXT NOT NULL,
      source_name TEXT NOT NULL,
      is_simulated INTEGER NOT NULL DEFAULT 1,
      observed_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 7. disaster_alerts
    CREATE TABLE IF NOT EXISTS disaster_alerts (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL REFERENCES disaster_incidents(id) ON DELETE CASCADE,
      region_id TEXT REFERENCES affected_regions(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('low', 'moderate', 'high', 'critical')),
      alert_type TEXT NOT NULL,
      message TEXT NOT NULL,
      source_name TEXT NOT NULL,
      confidence REAL NOT NULL DEFAULT 0.85,
      acknowledged INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 8. relief_requests
    CREATE TABLE IF NOT EXISTS relief_requests (
      id TEXT PRIMARY KEY,
      request_code TEXT UNIQUE NOT NULL,
      incident_id TEXT NOT NULL REFERENCES disaster_incidents(id) ON DELETE CASCADE,
      region_id TEXT NOT NULL REFERENCES affected_regions(id) ON DELETE RESTRICT,
      requester_profile_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      organisation_id TEXT REFERENCES organisations(id) ON DELETE SET NULL,
      requester_name TEXT NOT NULL,
      contact_phone_masked TEXT,
      contact_email_masked TEXT,
      location_label TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      affected_people INTEGER NOT NULL CHECK (affected_people > 0),
      urgency TEXT NOT NULL CHECK (urgency IN ('low', 'moderate', 'high', 'critical')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'triaged', 'allocated', 'dispatched', 'partially_fulfilled', 'fulfilled', 'cancelled')),
      preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'te', 'hi')),
      notes TEXT,
      priority_score REAL NOT NULL DEFAULT 0,
      priority_explanation TEXT,
      is_offline_draft INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 9. relief_request_items
    CREATE TABLE IF NOT EXISTS relief_request_items (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL REFERENCES relief_requests(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      item_name TEXT NOT NULL,
      unit TEXT NOT NULL,
      requested_qty INTEGER NOT NULL CHECK (requested_qty > 0),
      allocated_qty INTEGER NOT NULL DEFAULT 0 CHECK (allocated_qty >= 0),
      fulfilled_qty INTEGER NOT NULL DEFAULT 0 CHECK (fulfilled_qty >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 10. warehouses
    CREATE TABLE IF NOT EXISTS warehouses (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      organisation_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
      region_name TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      capacity_units INTEGER NOT NULL CHECK (capacity_units > 0),
      status TEXT NOT NULL DEFAULT 'operational' CHECK (status IN ('operational', 'low_stock', 'flood_impacted', 'offline')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 11. inventory
    CREATE TABLE IF NOT EXISTS inventory (
      id TEXT PRIMARY KEY,
      warehouse_id TEXT NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      item_name TEXT NOT NULL,
      unit TEXT NOT NULL,
      available_qty INTEGER NOT NULL DEFAULT 0 CHECK (available_qty >= 0),
      reserved_qty INTEGER NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0),
      dispatched_qty INTEGER NOT NULL DEFAULT 0 CHECK (dispatched_qty >= 0),
      reorder_threshold INTEGER NOT NULL DEFAULT 100 CHECK (reorder_threshold >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (warehouse_id, category)
    );

    -- 12. inventory_batches
    CREATE TABLE IF NOT EXISTS inventory_batches (
      id TEXT PRIMARY KEY,
      supply_id TEXT UNIQUE NOT NULL,
      inventory_id TEXT NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
      warehouse_id TEXT NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
      supplier_name TEXT NOT NULL,
      category TEXT NOT NULL,
      quantity_initial INTEGER NOT NULL CHECK (quantity_initial > 0),
      quantity_remaining INTEGER NOT NULL CHECK (quantity_remaining >= 0),
      expiry_date TEXT,
      qr_payload TEXT NOT NULL,
      stage TEXT NOT NULL DEFAULT 'warehouse' CHECK (stage IN ('supplier', 'warehouse', 'allocated', 'dispatched', 'distribution_centre', 'delivered')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 13. suppliers
    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      organisation_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
      name TEXT NOT NULL,
      categories TEXT NOT NULL,
      lead_time_hours INTEGER NOT NULL DEFAULT 6,
      reliability_score REAL NOT NULL DEFAULT 0.92,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 14. supply_offers
    CREATE TABLE IF NOT EXISTS supply_offers (
      id TEXT PRIMARY KEY,
      supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
      organisation_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      item_name TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit TEXT NOT NULL,
      target_warehouse_id TEXT REFERENCES warehouses(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'offered' CHECK (status IN ('offered', 'accepted', 'in_transit', 'received', 'declined')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 15. supply_orders
    CREATE TABLE IF NOT EXISTS supply_orders (
      id TEXT PRIMARY KEY,
      order_code TEXT UNIQUE NOT NULL,
      request_id TEXT NOT NULL REFERENCES relief_requests(id) ON DELETE CASCADE,
      warehouse_id TEXT NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
      organisation_id TEXT REFERENCES organisations(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval', 'approved', 'picking', 'dispatched', 'delivered', 'cancelled')),
      approved_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      approved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 16. supply_allocations
    CREATE TABLE IF NOT EXISTS supply_allocations (
      id TEXT PRIMARY KEY,
      order_id TEXT REFERENCES supply_orders(id) ON DELETE CASCADE,
      request_id TEXT NOT NULL REFERENCES relief_requests(id) ON DELETE CASCADE,
      request_item_id TEXT NOT NULL REFERENCES relief_request_items(id) ON DELETE CASCADE,
      warehouse_id TEXT NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
      inventory_id TEXT NOT NULL REFERENCES inventory(id) ON DELETE RESTRICT,
      batch_id TEXT REFERENCES inventory_batches(id) ON DELETE SET NULL,
      recommended_qty INTEGER NOT NULL CHECK (recommended_qty > 0),
      approved_qty INTEGER NOT NULL DEFAULT 0 CHECK (approved_qty >= 0),
      fairshare_score REAL NOT NULL,
      explanation TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
      reviewed_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_pending_alloc
      ON supply_allocations(request_item_id, warehouse_id) WHERE status IN ('pending', 'approved');

    -- 17. vehicles
    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      vehicle_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('truck', '4x4_utility', 'rescue_boat', 'refrigerated_van', 'cargo_van')),
      capacity_units INTEGER NOT NULL CHECK (capacity_units > 0),
      organisation_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
      status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'assigned', 'in_transit', 'maintenance', 'unavailable')),
      fuel_pct INTEGER NOT NULL DEFAULT 90 CHECK (fuel_pct >= 0 AND fuel_pct <= 100),
      water_ford_capable INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 18. drivers
    CREATE TABLE IF NOT EXISTS drivers (
      id TEXT PRIMARY KEY,
      profile_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      license_number TEXT UNIQUE NOT NULL,
      assigned_vehicle_id TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
      availability_status TEXT NOT NULL DEFAULT 'on_duty' CHECK (availability_status IN ('on_duty', 'off_duty', 'on_route')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 19. vehicle_locations
    CREATE TABLE IF NOT EXISTS vehicle_locations (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      speed_kmh REAL NOT NULL DEFAULT 0,
      heading_deg REAL NOT NULL DEFAULT 0,
      location_source TEXT NOT NULL DEFAULT 'simulated_demo' CHECK (location_source IN ('real_gps', 'simulated_demo', 'last_known')),
      recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 20. delivery_routes
    CREATE TABLE IF NOT EXISTS delivery_routes (
      id TEXT PRIMARY KEY,
      route_code TEXT UNIQUE NOT NULL,
      origin_warehouse_id TEXT NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
      destination_region_id TEXT NOT NULL REFERENCES affected_regions(id) ON DELETE RESTRICT,
      route_name TEXT NOT NULL,
      distance_km REAL NOT NULL CHECK (distance_km > 0),
      estimated_duration_min INTEGER,
      waypoints_json TEXT NOT NULL,
      road_source TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'available_current_data' CHECK (status IN (
        'available_current_data', 'restricted', 'closed_verified_report', 'unverified', 'requires_manual_review'
      )),
      known_restrictions TEXT,
      weather_warning TEXT,
      unverified_sections TEXT,
      confidence REAL NOT NULL DEFAULT 0.78,
      last_verified_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 21. deliveries
    CREATE TABLE IF NOT EXISTS deliveries (
      id TEXT PRIMARY KEY,
      delivery_code TEXT UNIQUE NOT NULL,
      order_id TEXT NOT NULL REFERENCES supply_orders(id) ON DELETE CASCADE,
      vehicle_id TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
      driver_id TEXT REFERENCES drivers(id) ON DELETE SET NULL,
      route_id TEXT REFERENCES delivery_routes(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'assigned', 'in_transit', 'delayed', 'reroute_pending', 'arrived', 'delivered', 'cancelled')),
      eta_minutes INTEGER,
      dispatched_at TEXT,
      delivered_at TEXT,
      proof_qr_code TEXT,
      proof_recipient_name TEXT,
      proof_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 22. delivery_events
    CREATE TABLE IF NOT EXISTS delivery_events (
      id TEXT PRIMARY KEY,
      delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
      batch_id TEXT REFERENCES inventory_batches(id) ON DELETE SET NULL,
      stage TEXT NOT NULL,
      description TEXT NOT NULL,
      actor_profile_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      lat REAL,
      lng REAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 23. ai_agents
    CREATE TABLE IF NOT EXISTS ai_agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      codename TEXT UNIQUE NOT NULL,
      specialty TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'analyzing', 'awaiting_approval', 'completed', 'warning', 'error')),
      current_task TEXT,
      last_execution_at TEXT,
      last_output_summary TEXT,
      confidence REAL NOT NULL DEFAULT 0.9,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 24. agent_tasks
    CREATE TABLE IF NOT EXISTS agent_tasks (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      agent_id TEXT NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
      input_references TEXT NOT NULL DEFAULT '[]',
      output_json TEXT NOT NULL DEFAULT '{}',
      reasoning_summary TEXT NOT NULL,
      confidence REAL NOT NULL DEFAULT 0.85,
      status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('queued', 'running', 'completed', 'awaiting_approval', 'failed', 'retrying')),
      retry_count INTEGER NOT NULL DEFAULT 0,
      error_state TEXT,
      approval_required INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 25. agent_events
    CREATE TABLE IF NOT EXISTS agent_events (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      source_agent_id TEXT REFERENCES ai_agents(id) ON DELETE SET NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 26. agent_messages
    CREATE TABLE IF NOT EXISTS agent_messages (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      from_agent_id TEXT NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
      to_agent_id TEXT NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
      message_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 27. agent_approvals
    CREATE TABLE IF NOT EXISTS agent_approvals (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      task_id TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
      agent_id TEXT NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
      action_type TEXT NOT NULL CHECK (action_type IN ('inventory_allocation', 'vehicle_dispatch', 'route_reroute', 'replenishment_order', 'incident_escalation')),
      target_entity_type TEXT NOT NULL,
      target_entity_id TEXT NOT NULL,
      title TEXT NOT NULL,
      explanation TEXT NOT NULL,
      recommended_payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
      reviewed_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      review_notes TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 28. notifications
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      recipient_role TEXT,
      recipient_profile_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
      channel TEXT NOT NULL DEFAULT 'in_app',
      language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'te', 'hi')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'moderate' CHECK (severity IN ('low', 'moderate', 'high', 'critical')),
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 29. volunteers
    CREATE TABLE IF NOT EXISTS volunteers (
      id TEXT PRIMARY KEY,
      profile_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      organisation_id TEXT REFERENCES organisations(id) ON DELETE SET NULL,
      full_name TEXT NOT NULL,
      skills TEXT NOT NULL,
      certification_level TEXT NOT NULL DEFAULT 'basic_relief',
      availability_status TEXT NOT NULL DEFAULT 'available' CHECK (availability_status IN ('available', 'assigned', 'unavailable')),
      region_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 30. volunteer_tasks
    CREATE TABLE IF NOT EXISTS volunteer_tasks (
      id TEXT PRIMARY KEY,
      volunteer_id TEXT REFERENCES volunteers(id) ON DELETE SET NULL,
      region_id TEXT NOT NULL REFERENCES affected_regions(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      required_skill TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'assigned', 'in_progress', 'completed')),
      approved_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      completion_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 31. distribution_records
    CREATE TABLE IF NOT EXISTS distribution_records (
      id TEXT PRIMARY KEY,
      delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
      batch_id TEXT NOT NULL REFERENCES inventory_batches(id) ON DELETE CASCADE,
      region_id TEXT NOT NULL REFERENCES affected_regions(id) ON DELETE RESTRICT,
      category TEXT NOT NULL,
      quantity_delivered INTEGER NOT NULL CHECK (quantity_delivered > 0),
      receipt_code TEXT UNIQUE NOT NULL,
      verified_by_name TEXT NOT NULL,
      verified_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 32. simulations
    CREATE TABLE IF NOT EXISTS simulations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      scenario_type TEXT NOT NULL,
      is_simulation INTEGER NOT NULL DEFAULT 1,
      baseline_metrics TEXT NOT NULL,
      projected_metrics TEXT NOT NULL,
      created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 33. simulation_events
    CREATE TABLE IF NOT EXISTS simulation_events (
      id TEXT PRIMARY KEY,
      simulation_id TEXT NOT NULL REFERENCES simulations(id) ON DELETE CASCADE,
      step_order INTEGER NOT NULL,
      agent_id TEXT REFERENCES ai_agents(id) ON DELETE SET NULL,
      event_title TEXT NOT NULL,
      event_detail TEXT NOT NULL,
      metrics_snapshot TEXT NOT NULL,
      simulated_timestamp TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 34. audit_logs
    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_profile_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_relief_requests_region ON relief_requests(region_id, status);
    CREATE INDEX IF NOT EXISTS idx_inventory_warehouse ON inventory(warehouse_id, category);
    CREATE INDEX IF NOT EXISTS idx_deliveries_status ON deliveries(status);
    CREATE INDEX IF NOT EXISTS idx_agent_tasks_workflow ON agent_tasks(workflow_id, agent_id);
    CREATE INDEX IF NOT EXISTS idx_agent_approvals_status ON agent_approvals(status);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
    CREATE INDEX IF NOT EXISTS idx_vehicle_locations_vehicle ON vehicle_locations(vehicle_id, recorded_at DESC);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_profile ON user_sessions(profile_id, revoked_at);
    CREATE INDEX IF NOT EXISTS idx_email_otps_email ON email_otps(email, created_at DESC);
  `);

  // Idempotent migration if upgrading from older password-based local SQLite file
  const profileCols = db.prepare(`PRAGMA table_info(profiles)`).all() as Array<{ name: string }>;
  const hasPasswordHash = profileCols.some((c) => c.name === 'password_hash');
  const hasProfileIsDemo = profileCols.some((c) => c.name === 'is_demo');

  if (hasPasswordHash || !hasProfileIsDemo) {
    db.exec(`
      PRAGMA foreign_keys = OFF;
      PRAGMA legacy_alter_table = ON;
      ALTER TABLE profiles RENAME TO profiles_legacy;
      CREATE TABLE profiles (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        full_name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'public_requester' CHECK (role IN (
          'emergency_admin', 'relief_coordinator', 'warehouse_manager',
          'driver', 'ngo_supplier', 'volunteer', 'public_requester'
        )),
        phone TEXT,
        preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'te', 'hi')),
        is_demo INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO profiles (id, email, full_name, role, phone, preferred_language, is_demo, is_active, created_at, updated_at)
      SELECT id, email, full_name, role, phone, preferred_language,
             CASE WHEN email LIKE '%@resqflow.ai' THEN 1 ELSE 0 END,
             is_active, created_at, updated_at
      FROM profiles_legacy;
      DROP TABLE profiles_legacy;
      PRAGMA legacy_alter_table = OFF;
      PRAGMA foreign_keys = ON;
    `);
  }

  const reqCols = db.prepare(`PRAGMA table_info(relief_requests)`).all() as Array<{ name: string }>;
  if (!reqCols.some((c) => c.name === 'is_demo')) {
    db.exec(`ALTER TABLE relief_requests ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 1;`);
  }
}
