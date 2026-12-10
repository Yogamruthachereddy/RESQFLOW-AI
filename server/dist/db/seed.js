import { v4 as uuidv4 } from 'uuid';
import { getDb } from './database.js';
export const DEMO_USERS = [
    {
        id: '00000000-0000-4000-8000-000000000101',
        email: 'demo-admin@bluehorizon.demo',
        fullName: 'Dr. Kavya Rao (Emergency Admin)',
        role: 'emergency_admin',
        phone: '+91-98480-11001',
        lang: 'en',
    },
    {
        id: '00000000-0000-4000-8000-000000000102',
        email: 'demo-coordinator@bluehorizon.demo',
        fullName: 'Arjun Mehta (Relief Coordinator)',
        role: 'relief_coordinator',
        phone: '+91-98480-11002',
        lang: 'hi',
    },
    {
        id: '00000000-0000-4000-8000-000000000103',
        email: 'demo-warehouse@bluehorizon.demo',
        fullName: 'Srinivas Reddy (Warehouse Manager)',
        role: 'warehouse_manager',
        phone: '+91-98480-11003',
        lang: 'te',
    },
    {
        id: '00000000-0000-4000-8000-000000000104',
        email: 'demo-driver@bluehorizon.demo',
        fullName: 'Ramesh Babu (Fleet Driver)',
        role: 'driver',
        phone: '+91-98480-11004',
        lang: 'te',
    },
    {
        id: '00000000-0000-4000-8000-000000000105',
        email: 'demo-supplier@bluehorizon.demo',
        fullName: 'Meera Nair (NGO / Supplier Lead)',
        role: 'ngo_supplier',
        phone: '+91-98480-11005',
        lang: 'en',
    },
    {
        id: '00000000-0000-4000-8000-000000000106',
        email: 'demo-volunteer@bluehorizon.demo',
        fullName: 'Ananya Verma (Field Volunteer)',
        role: 'volunteer',
        phone: '+91-98480-11006',
        lang: 'hi',
    },
    {
        id: '00000000-0000-4000-8000-000000000107',
        email: 'demo-citizen@bluehorizon.demo',
        fullName: 'Lakshmi Devi (Demo Requester)',
        role: 'public_requester',
        phone: '+91-98480-11007',
        lang: 'te',
    },
];
export const SUPPLY_CATEGORIES = [
    { category: 'drinking_water', itemName: 'Drinking Water (10L Jerrycan)', unit: 'jerrycans', basePer100People: 45 },
    { category: 'food_packets', itemName: 'Food Packets (Ready-to-Eat)', unit: 'packets', basePer100People: 60 },
    { category: 'first_aid_kits', itemName: 'First-Aid Kits', unit: 'kits', basePer100People: 8 },
    { category: 'essential_medicines', itemName: 'Essential Medicines (ORS & Rx)', unit: 'packs', basePer100People: 15 },
    { category: 'hygiene_kits', itemName: 'Hygiene Kits', unit: 'kits', basePer100People: 20 },
    { category: 'blankets', itemName: 'Thermal Blankets', unit: 'pieces', basePer100People: 30 },
    { category: 'shelter_kits', itemName: 'Emergency Shelter Kits', unit: 'kits', basePer100People: 10 },
    { category: 'baby_care', itemName: 'Baby Care Supplies', unit: 'packs', basePer100People: 6 },
    { category: 'power_banks', itemName: 'Solar Power Banks', unit: 'units', basePer100People: 5 },
    { category: 'water_purification', itemName: 'Water Purification Tablets', unit: 'boxes', basePer100People: 12 },
];
function hoursAgo(h) {
    return new Date(Date.now() - h * 3600 * 1000).toISOString();
}
function daysFromNow(d) {
    return new Date(Date.now() + d * 86400 * 1000).toISOString().slice(0, 10);
}
export function seedOperationBlueHorizon(forceReset = false) {
    const db = getDb();
    const existing = db.prepare(`SELECT COUNT(*) AS cnt FROM disaster_incidents`).get();
    if (existing.cnt > 0 && !forceReset) {
        return { seeded: false };
    }
    if (forceReset) {
        db.exec(`PRAGMA foreign_keys = OFF;`);
        const demoTables = [
            'simulation_events', 'simulations', 'distribution_records',
            'volunteer_tasks', 'volunteers', 'notifications', 'agent_approvals',
            'agent_messages', 'agent_events', 'agent_tasks', 'ai_agents',
            'delivery_events', 'deliveries', 'delivery_routes', 'vehicle_locations',
            'drivers', 'vehicles', 'supply_allocations', 'supply_orders',
            'supply_offers', 'suppliers', 'inventory_batches', 'inventory',
            'warehouses', 'disaster_alerts',
            'weather_observations', 'affected_regions', 'disaster_incidents',
            'organisation_members', 'organisations',
        ];
        for (const t of demoTables) {
            db.exec(`DELETE FROM ${t};`);
        }
        // Preserve real non-demo relief_requests (is_demo = 0) and real non-demo profiles (is_demo = 0)
        db.exec(`DELETE FROM relief_request_items WHERE request_id IN (SELECT id FROM relief_requests WHERE is_demo = 1);`);
        db.exec(`DELETE FROM relief_requests WHERE is_demo = 1;`);
        db.exec(`DELETE FROM user_sessions WHERE is_demo = 1;`);
        db.exec(`DELETE FROM profiles WHERE is_demo = 1;`);
        db.exec(`PRAGMA foreign_keys = ON;`);
    }
    db.exec('BEGIN IMMEDIATE');
    try {
        // 1. Passwordless Demo Profiles (is_demo = 1)
        const insertProfile = db.prepare(`
      INSERT OR REPLACE INTO profiles (id, email, full_name, role, phone, preferred_language, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `);
        for (const u of DEMO_USERS) {
            insertProfile.run(u.id, u.email, u.fullName, u.role, u.phone, u.lang);
        }
        // 2. Organisations (6 interconnected partners)
        const orgs = [
            { id: '10000000-0000-4000-8000-000000000001', name: 'Blue Horizon State Relief Authority', type: 'government', email: 'ops@bluehorizon.gov', phone: '+91-8812-220100', region: 'Central Basin', lat: 16.992, lng: 81.785 },
            { id: '10000000-0000-4000-8000-000000000002', name: 'MercyBridge Humanitarian NGO', type: 'ngo', email: 'relief@mercybridge.org', phone: '+91-8812-220200', region: 'Indra Nagar', lat: 17.025, lng: 81.812 },
            { id: '10000000-0000-4000-8000-000000000003', name: 'Godavari MedSupply & Pharma', type: 'supplier', email: 'dispatch@godavarimed.com', phone: '+91-8812-220300', region: 'North Ridge', lat: 17.095, lng: 81.745 },
            { id: '10000000-0000-4000-8000-000000000004', name: 'Coastal Care General Hospital', type: 'hospital', email: 'er@coastalcare.org', phone: '+91-8812-220400', region: 'Kaveri Delta', lat: 16.942, lng: 81.895 },
            { id: '10000000-0000-4000-8000-000000000005', name: 'DeltaSwift Logistics Cooperative', type: 'transport_provider', email: 'fleet@deltaswift.in', phone: '+91-8812-220500', region: 'Central Basin', lat: 16.981, lng: 81.760 },
            { id: '10000000-0000-4000-8000-000000000006', name: 'SevaShakti Volunteer Corps', type: 'volunteer_group', email: 'volunteers@sevashakti.org', phone: '+91-8812-220600', region: 'Surya Valley', lat: 17.048, lng: 81.690 },
        ];
        const insertOrg = db.prepare(`INSERT INTO organisations (id, name, type, contact_email, contact_phone, region, lat, lng) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
        for (const o of orgs)
            insertOrg.run(o.id, o.name, o.type, o.email, o.phone, o.region, o.lat, o.lng);
        // Organisation members
        const insertMember = db.prepare(`INSERT INTO organisation_members (id, organisation_id, profile_id, member_role) VALUES (?, ?, ?, ?)`);
        insertMember.run(uuidv4(), orgs[0].id, DEMO_USERS[0].id, 'director');
        insertMember.run(uuidv4(), orgs[0].id, DEMO_USERS[1].id, 'coordinator');
        insertMember.run(uuidv4(), orgs[0].id, DEMO_USERS[2].id, 'warehouse_lead');
        insertMember.run(uuidv4(), orgs[4].id, DEMO_USERS[3].id, 'driver');
        insertMember.run(uuidv4(), orgs[1].id, DEMO_USERS[4].id, 'supplier_lead');
        insertMember.run(uuidv4(), orgs[5].id, DEMO_USERS[5].id, 'field_volunteer');
        // 3. Disaster Incident: OPERATION BLUE HORIZON
        const incidentId = '20000000-0000-4000-8000-000000000001';
        db.prepare(`
      INSERT INTO disaster_incidents (id, code, title, disaster_type, severity, status, region_name, center_lat, center_lng, summary, started_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(incidentId, 'INC-BH-2026', 'Operation Blue Horizon – Coastal Basin Flood Emergency', 'flood', 'critical', 'active', 'Lower Godavari-Coastal Basin (Fictional Demo Region)', 16.995, 81.795, 'Sustained monsoonal cloudbursts (>72 mm/hr) caused river embankments to overflow across 5 operational zones. Primary bridge NH-216 is closed by verified engineering report, straining medical and drinking water deliveries.', hoursAgo(14));
        // 4. 5 Affected Zones
        const zones = [
            { id: '30000000-0000-4000-8000-000000000001', code: 'Z1-KAV', name: 'Kaveri Delta Lowlands', sev: 'critical', popTotal: 42000, popAff: 14500, lat: 16.935, lng: 81.885, radius: 5.5, access: 0.35, depth: 2.1, prior: 1, underserved: 0 },
            { id: '30000000-0000-4000-8000-000000000002', code: 'Z2-IND', name: 'Indra Nagar Riverbank', sev: 'critical', popTotal: 31000, popAff: 11200, lat: 17.028, lng: 81.838, radius: 4.8, access: 0.42, depth: 1.8, prior: 0, underserved: 1 },
            { id: '30000000-0000-4000-8000-000000000003', code: 'Z3-SUR', name: 'Surya Valley Causeway', sev: 'high', popTotal: 26500, popAff: 7400, lat: 17.055, lng: 81.698, radius: 4.5, access: 0.55, depth: 1.2, prior: 2, underserved: 0 },
            { id: '30000000-0000-4000-8000-000000000004', code: 'Z4-MAR', name: 'Marigold Coastal Belt', sev: 'high', popTotal: 19800, popAff: 5900, lat: 16.898, lng: 81.792, radius: 4.2, access: 0.48, depth: 1.0, prior: 0, underserved: 1 },
            { id: '30000000-0000-4000-8000-000000000005', code: 'Z5-VIK', name: 'Vikram Highland Relief Camp', sev: 'moderate', popTotal: 22000, popAff: 3200, lat: 17.105, lng: 81.775, radius: 3.8, access: 0.85, depth: 0.4, prior: 3, underserved: 0 },
        ];
        const insertZone = db.prepare(`
      INSERT INTO affected_regions (id, incident_id, zone_code, name, severity, population_total, population_affected, center_lat, center_lng, radius_km, accessibility_score, flood_depth_m, prior_assistance_count, underserved_flag)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        for (const z of zones) {
            insertZone.run(z.id, incidentId, z.code, z.name, z.sev, z.popTotal, z.popAff, z.lat, z.lng, z.radius, z.access, z.depth, z.prior, z.underserved);
        }
        // 5. 5 Weather Observations (1 per zone) & Alerts
        const insertWeather = db.prepare(`
      INSERT INTO weather_observations (id, incident_id, region_id, rainfall_mm_hr, wind_speed_kmh, temperature_c, humidity_pct, forecast_summary, source_name, is_simulated, observed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
        const weatherData = [
            { regionId: zones[0].id, rain: 74.2, wind: 62, temp: 24.8, hum: 96, forecast: 'Simulated: Severe waterlogging persists; tidal lock slows drainage for 8h.', mins: 12 },
            { regionId: zones[1].id, rain: 68.5, wind: 54, temp: 25.1, hum: 94, forecast: 'Simulated: Riverbank gauge 1.4m above danger mark; moderate squalls continuing.', mins: 18 },
            { regionId: zones[2].id, rain: 51.0, wind: 46, temp: 25.6, hum: 91, forecast: 'Simulated: Heavy intermittent rain; causeway runoff requires 4x4 clearance.', mins: 22 },
            { regionId: zones[3].id, rain: 58.4, wind: 66, temp: 26.0, hum: 93, forecast: 'Simulated: Coastal gusts 66 km/h; secondary roads experiencing pooling.', mins: 15 },
            { regionId: zones[4].id, rain: 28.0, wind: 31, temp: 26.5, hum: 84, forecast: 'Simulated: Highland drainage stable; clear staging window for helicopter/truck convoys.', mins: 10 },
        ];
        for (const w of weatherData) {
            insertWeather.run(uuidv4(), incidentId, w.regionId, w.rain, w.wind, w.temp, w.hum, w.forecast, 'Operation Blue Horizon Simulated Weather Telemetry', new Date(Date.now() - w.mins * 60000).toISOString());
        }
        const insertAlert = db.prepare(`
      INSERT INTO disaster_alerts (id, incident_id, region_id, title, severity, alert_type, message, source_name, confidence, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        insertAlert.run(uuidv4(), incidentId, zones[0].id, 'Kaveri Delta Flash Surge Warning', 'critical', 'flood_surge', 'Rainfall exceeded 74 mm/hr in Kaveri Delta Lowlands. Ground clinics report urgent ORS & antibiotic depletion.', 'DisasterPulse Demo Feed', 0.91, hoursAgo(2));
        insertAlert.run(uuidv4(), incidentId, zones[1].id, 'Indra Nagar Underserved Corridor Alert', 'critical', 'isolation_risk', 'Indra Nagar Riverbank has received zero prior dispatches and faces rising embankment breach risk.', 'DisasterPulse + FairShare', 0.89, hoursAgo(1.5));
        insertAlert.run(uuidv4(), incidentId, zones[2].id, 'NH-216 Bridge Structural Closure', 'high', 'road_closure', 'Verified engineering patrol closed NH-216 River Bridge due to scour damage. Reroute review required.', 'District Engineering Report', 0.95, hoursAgo(1));
        // 6. 4 Warehouses
        const warehouses = [
            { id: '40000000-0000-4000-8000-000000000001', code: 'WH-CENTRAL', name: 'Central Basin Command Depot', orgId: orgs[0].id, region: 'Central Basin', lat: 16.992, lng: 81.775, cap: 50000, status: 'operational' },
            { id: '40000000-0000-4000-8000-000000000002', code: 'WH-NORTH', name: 'North Ridge Logistics Hub', orgId: orgs[2].id, region: 'North Ridge', lat: 17.088, lng: 81.748, cap: 35000, status: 'low_stock' },
            { id: '40000000-0000-4000-8000-000000000003', code: 'WH-EAST', name: 'Eastport Relief Warehouse', orgId: orgs[1].id, region: 'Eastport', lat: 16.968, lng: 81.855, cap: 30000, status: 'low_stock' },
            { id: '40000000-0000-4000-8000-000000000004', code: 'WH-HIGHLAND', name: 'Highland Medical & Shelter Depot', orgId: orgs[3].id, region: 'Vikram Highland', lat: 17.102, lng: 81.788, cap: 28000, status: 'operational' },
        ];
        const insertWh = db.prepare(`INSERT INTO warehouses (id, code, name, organisation_id, region_name, lat, lng, capacity_units, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        for (const wh of warehouses)
            insertWh.run(wh.id, wh.code, wh.name, wh.orgId, wh.region, wh.lat, wh.lng, wh.cap, wh.status);
        // 7. Inventory across all 4 warehouses & 10 supply categories (with deliberate shortages!)
        const stockMatrix = {
            // [available, reserved, dispatched, threshold]
            [warehouses[0].id]: {
                drinking_water: [3200, 600, 900, 800],
                food_packets: [4500, 800, 1200, 1000],
                first_aid_kits: [640, 100, 150, 200],
                essential_medicines: [480, 120, 210, 300],
                hygiene_kits: [1400, 200, 350, 300],
                blankets: [1800, 300, 400, 400],
                shelter_kits: [520, 80, 140, 150],
                baby_care: [310, 40, 80, 120],
                power_banks: [290, 50, 60, 100],
                water_purification: [950, 150, 220, 250],
            },
            [warehouses[1].id]: {
                drinking_water: [2100, 300, 400, 600],
                food_packets: [2600, 400, 500, 700],
                first_aid_kits: [190, 40, 90, 200],
                essential_medicines: [65, 35, 180, 250], // SHORTAGE: critical medicine shortage at North Ridge!
                hygiene_kits: [850, 100, 150, 250],
                blankets: [1100, 150, 200, 300],
                shelter_kits: [390, 60, 80, 120],
                baby_care: [90, 20, 40, 120], // SHORTAGE
                power_banks: [140, 20, 40, 100],
                water_purification: [620, 80, 100, 200],
            },
            [warehouses[2].id]: {
                drinking_water: [320, 240, 750, 700], // SHORTAGE: low drinking water at Eastport!
                food_packets: [1450, 300, 600, 600],
                first_aid_kits: [260, 50, 100, 150],
                essential_medicines: [210, 60, 90, 200],
                hygiene_kits: [540, 100, 180, 200],
                blankets: [140, 80, 320, 350], // SHORTAGE: low blankets!
                shelter_kits: [210, 40, 90, 120],
                baby_care: [150, 30, 50, 100],
                power_banks: [85, 25, 40, 100], // SHORTAGE
                water_purification: [410, 60, 120, 200],
            },
            [warehouses[3].id]: {
                drinking_water: [2800, 200, 300, 600],
                food_packets: [2900, 250, 400, 700],
                first_aid_kits: [780, 80, 110, 180],
                essential_medicines: [1150, 140, 190, 250],
                hygiene_kits: [1250, 100, 120, 250],
                blankets: [1650, 150, 200, 350],
                shelter_kits: [680, 70, 90, 150],
                baby_care: [420, 40, 60, 100],
                power_banks: [340, 30, 50, 100],
                water_purification: [1100, 100, 150, 250],
            },
        };
        const insertInv = db.prepare(`
      INSERT INTO inventory (id, warehouse_id, category, item_name, unit, available_qty, reserved_qty, dispatched_qty, reorder_threshold)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        const insertBatch = db.prepare(`
      INSERT INTO inventory_batches (id, supply_id, inventory_id, warehouse_id, supplier_name, category, quantity_initial, quantity_remaining, expiry_date, qr_payload, stage)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        const inventoryMap = {};
        const batchMap = {};
        let batchSeq = 1001;
        for (const wh of warehouses) {
            inventoryMap[wh.id] = {};
            for (const cat of SUPPLY_CATEGORIES) {
                const [avail, resv, disp, thresh] = stockMatrix[wh.id][cat.category];
                const invId = uuidv4();
                inventoryMap[wh.id][cat.category] = invId;
                insertInv.run(invId, wh.id, cat.category, cat.itemName, cat.unit, avail, resv, disp, thresh);
                const batchId = uuidv4();
                const supplyId = `SUP-BH-${batchSeq++}`;
                const isExpiringSoon = cat.category === 'essential_medicines' && wh.code === 'WH-NORTH';
                const expiry = ['essential_medicines', 'food_packets', 'baby_care', 'water_purification'].includes(cat.category)
                    ? daysFromNow(isExpiringSoon ? 11 : 120)
                    : null;
                const qrPayload = JSON.stringify({ supplyId, warehouse: wh.code, category: cat.category, qty: avail, batchId });
                insertBatch.run(batchId, supplyId, invId, wh.id, 'Godavari MedSupply & Relief Co-op', cat.category, avail + resv, avail, expiry, qrPayload, 'warehouse');
                batchMap[`${wh.code}:${cat.category}`] = batchId;
            }
        }
        // 8. 3 Suppliers & SupplyBridge Offers
        const suppliers = [
            { id: '50000000-0000-4000-8000-000000000001', orgId: orgs[2].id, name: 'Godavari MedSupply & Pharma', cats: 'essential_medicines,first_aid_kits,baby_care', lead: 4, rel: 0.96 },
            { id: '50000000-0000-4000-8000-000000000002', orgId: orgs[1].id, name: 'MercyBridge Humanitarian Stock', cats: 'drinking_water,food_packets,hygiene_kits,water_purification', lead: 5, rel: 0.93 },
            { id: '50000000-0000-4000-8000-000000000003', orgId: orgs[5].id, name: 'Andhra Shelter & Solar Consortium', cats: 'shelter_kits,blankets,power_banks', lead: 7, rel: 0.89 },
        ];
        const insertSupplier = db.prepare(`INSERT INTO suppliers (id, organisation_id, name, categories, lead_time_hours, reliability_score) VALUES (?, ?, ?, ?, ?, ?)`);
        for (const s of suppliers)
            insertSupplier.run(s.id, s.orgId, s.name, s.cats, s.lead, s.rel);
        const insertOffer = db.prepare(`
      INSERT INTO supply_offers (id, supplier_id, organisation_id, category, item_name, quantity, unit, target_warehouse_id, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        insertOffer.run(uuidv4(), suppliers[0].id, orgs[2].id, 'essential_medicines', 'Essential Medicines (ORS & Rx)', 600, 'packs', warehouses[1].id, 'offered');
        insertOffer.run(uuidv4(), suppliers[1].id, orgs[1].id, 'drinking_water', 'Drinking Water (10L Jerrycan)', 1500, 'jerrycans', warehouses[2].id, 'accepted');
        insertOffer.run(uuidv4(), suppliers[2].id, orgs[5].id, 'blankets', 'Thermal Blankets', 800, 'pieces', warehouses[2].id, 'offered');
        // 9. 8 Vehicles + 8 Drivers + Locations (explicitly distinguishing real_gps, simulated_demo, last_known)
        const vehicles = [
            { id: '60000000-0000-4000-8000-000000000001', code: 'VEH-TRK-01', name: 'Heavy Relief Truck Alpha', type: 'truck', cap: 2000, orgId: orgs[4].id, status: 'in_transit', fuel: 84, ford: 0, lat: 16.972, lng: 81.815, speed: 32, src: 'simulated_demo', driver: 'Ramesh Babu', lic: 'AP-05-TRK-8821' },
            { id: '60000000-0000-4000-8000-000000000002', code: 'VEH-4X4-02', name: 'All-Terrain Rescue 4x4 Bravo', type: '4x4_utility', cap: 800, orgId: orgs[0].id, status: 'in_transit', fuel: 76, ford: 1, lat: 17.012, lng: 81.792, speed: 28, src: 'real_gps', driver: 'Kiran Kumar', lic: 'AP-05-4X4-3310' },
            { id: '60000000-0000-4000-8000-000000000003', code: 'VEH-MED-03', name: 'Cold-Chain Medical Van Charlie', type: 'refrigerated_van', cap: 900, orgId: orgs[2].id, status: 'available', fuel: 92, ford: 0, lat: 17.088, lng: 81.748, speed: 0, src: 'simulated_demo', driver: 'Prakash Rao', lic: 'AP-05-MED-4412' },
            { id: '60000000-0000-4000-8000-000000000004', code: 'VEH-BOT-04', name: 'Amphibious Flood Boat Delta', type: 'rescue_boat', cap: 600, orgId: orgs[0].id, status: 'in_transit', fuel: 68, ford: 1, lat: 16.949, lng: 81.868, speed: 18, src: 'last_known', driver: 'Venkat Swami', lic: 'AP-MAR-BOT-912' },
            { id: '60000000-0000-4000-8000-000000000005', code: 'VEH-TRK-05', name: 'Highland Supply Carrier Echo', type: 'truck', cap: 2400, orgId: orgs[4].id, status: 'available', fuel: 95, ford: 1, lat: 17.102, lng: 81.788, speed: 0, src: 'real_gps', driver: 'Suresh Yadav', lic: 'AP-05-TRK-5520' },
            { id: '60000000-0000-4000-8000-000000000006', code: 'VEH-VAN-06', name: 'Rapid Cargo Van Foxtrot', type: 'cargo_van', cap: 1100, orgId: orgs[1].id, status: 'assigned', fuel: 81, ford: 0, lat: 16.992, lng: 81.775, speed: 0, src: 'simulated_demo', driver: 'Imran Ali', lic: 'AP-05-VAN-7721' },
            { id: '60000000-0000-4000-8000-000000000007', code: 'VEH-4X4-07', name: 'Coastal 4x4 Responder Golf', type: '4x4_utility', cap: 850, orgId: orgs[4].id, status: 'available', fuel: 88, ford: 1, lat: 16.968, lng: 81.855, speed: 0, src: 'last_known', driver: 'Mahesh Varma', lic: 'AP-05-4X4-6614' },
            { id: '60000000-0000-4000-8000-000000000008', code: 'VEH-TRK-08', name: 'Regional Reserve Carrier Hotel', type: 'truck', cap: 2200, orgId: orgs[4].id, status: 'maintenance', fuel: 42, ford: 0, lat: 16.981, lng: 81.760, speed: 0, src: 'last_known', driver: 'Nagesh Goud', lic: 'AP-05-TRK-1190' },
        ];
        const insertVeh = db.prepare(`
      INSERT INTO vehicles (id, vehicle_code, name, vehicle_type, capacity_units, organisation_id, status, fuel_pct, water_ford_capable)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        const insertDrv = db.prepare(`
      INSERT INTO drivers (id, profile_id, full_name, phone, license_number, assigned_vehicle_id, availability_status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
        const insertLoc = db.prepare(`
      INSERT INTO vehicle_locations (id, vehicle_id, lat, lng, speed_kmh, heading_deg, location_source, recorded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
        const driverIds = [];
        vehicles.forEach((v, idx) => {
            insertVeh.run(v.id, v.code, v.name, v.type, v.cap, v.orgId, v.status, v.fuel, v.ford);
            const drvId = `61000000-0000-4000-8000-00000000000${idx + 1}`;
            driverIds.push(drvId);
            insertDrv.run(drvId, idx === 0 ? DEMO_USERS[3].id : null, v.driver, `+91-98480-2200${idx + 1}`, v.lic, v.id, v.status === 'in_transit' ? 'on_route' : v.status === 'maintenance' ? 'off_duty' : 'on_duty');
            insertLoc.run(uuidv4(), v.id, v.lat, v.lng, v.speed, 90, v.src, v.src === 'last_known' ? hoursAgo(2.2) : new Date().toISOString());
        });
        // 10. 12 Relief Requests across the 5 zones & 10 categories
        const requests = [
            {
                id: '70000000-0000-4000-8000-000000000001', code: 'REQ-BH-101', regionId: zones[0].id,
                requester: 'Coastal Care Field Clinic (Dr. Prasad)', phone: '+91-98480****11', email: 'er***@coastalcare.org',
                loc: 'Kaveri Delta PHC Ward 3', lat: 16.938, lng: 81.891, people: 1200, urgency: 'critical', status: 'pending', lang: 'te',
                notes: 'Flooded ground clinic urgently needs insulin/ORS packs and sterile first-aid kits.',
                score: 94.8, exp: 'Priority 94.8: Critical medical shortage for 1,200 people in Critical Zone Z1-KAV with 2.1m flood depth & 0.35 accessibility.', hrs: 3.5,
                items: [{ cat: 'essential_medicines', name: 'Essential Medicines (ORS & Rx)', unit: 'packs', qty: 320 }, { cat: 'first_aid_kits', name: 'First-Aid Kits', unit: 'kits', qty: 140 }],
            },
            {
                id: '70000000-0000-4000-8000-000000000002', code: 'REQ-BH-102', regionId: zones[1].id,
                requester: 'Indra Nagar Community Shelter', phone: '+91-98480****12', email: 're***@mercybridge.org',
                loc: 'Indra Nagar High School Camp', lat: 17.031, lng: 81.842, people: 1850, urgency: 'critical', status: 'pending', lang: 'te',
                notes: 'Zero relief received so far; drinking water contaminated across all handpumps.',
                score: 96.2, exp: 'Priority 96.2: Highest equity boost (+18) because Indra Nagar is repeatedly underserved (0 prior dispatches) with 1,850 affected.', hrs: 4.2,
                items: [{ cat: 'drinking_water', name: 'Drinking Water (10L Jerrycan)', unit: 'jerrycans', qty: 900 }, { cat: 'water_purification', name: 'Water Purification Tablets', unit: 'boxes', qty: 240 }],
            },
            {
                id: '70000000-0000-4000-8000-000000000003', code: 'REQ-BH-103', regionId: zones[0].id,
                requester: 'Kaveri Fishermen Cooperative', phone: '+91-98480****13', email: 'ka***@coop.in',
                loc: 'Kaveri Jetty Shelter', lat: 16.926, lng: 81.878, people: 950, urgency: 'critical', status: 'allocated', lang: 'te',
                notes: 'Families stranded on elevated embankment without dry rations or infant formula.',
                score: 88.4, exp: 'Priority 88.4: Critical flood zone, 950 people including infants, 5h wait time.', hrs: 5.0,
                items: [{ cat: 'food_packets', name: 'Food Packets (Ready-to-Eat)', unit: 'packets', qty: 750 }, { cat: 'baby_care', name: 'Baby Care Supplies', unit: 'packs', qty: 85 }],
            },
            {
                id: '70000000-0000-4000-8000-000000000004', code: 'REQ-BH-104', regionId: zones[3].id,
                requester: 'Marigold Women Self-Help Group', phone: '+91-98480****14', email: 'ma***@shg.org',
                loc: 'Marigold Panchayat Hall', lat: 16.895, lng: 81.796, people: 720, urgency: 'high', status: 'pending', lang: 'hi',
                notes: 'Underserved coastal hamlet cut off by surface pooling; urgent need for shelter & hygiene kits.',
                score: 85.6, exp: 'Priority 85.6: Underserved zone Z4-MAR (0 prior deliveries), high coastal wind exposure.', hrs: 3.1,
                items: [{ cat: 'shelter_kits', name: 'Emergency Shelter Kits', unit: 'kits', qty: 140 }, { cat: 'hygiene_kits', name: 'Hygiene Kits', unit: 'kits', qty: 220 }],
            },
            {
                id: '70000000-0000-4000-8000-000000000005', code: 'REQ-BH-105', regionId: zones[2].id,
                requester: 'Surya Valley Relief Post', phone: '+91-98480****15', email: 'su***@sevashakti.org',
                loc: 'Surya Causeway Sector B', lat: 17.058, lng: 81.701, people: 640, urgency: 'high', status: 'dispatched', lang: 'en',
                notes: 'Power outage >18 hours; solar power banks & thermal blankets needed for elderly residents.',
                score: 79.1, exp: 'Priority 79.1: High urgency power & warmth need; vehicle VEH-TRK-01 currently in transit.', hrs: 6.0,
                items: [{ cat: 'blankets', name: 'Thermal Blankets', unit: 'pieces', qty: 320 }, { cat: 'power_banks', name: 'Solar Power Banks', unit: 'units', qty: 80 }],
            },
            {
                id: '70000000-0000-4000-8000-000000000006', code: 'REQ-BH-106', regionId: zones[1].id,
                requester: 'Indra Nagar Maternal Ward', phone: '+91-98480****16', email: 'ma***@clinic.in',
                loc: 'Indra Nagar East Camp', lat: 17.022, lng: 81.832, people: 410, urgency: 'critical', status: 'dispatched', lang: 'te',
                notes: 'Newborns and post-natal mothers require clean water, baby care, and ORS.',
                score: 91.5, exp: 'Priority 91.5: Critical maternal & infant medical vulnerability in underserved zone Z2-IND.', hrs: 4.8,
                items: [{ cat: 'baby_care', name: 'Baby Care Supplies', unit: 'packs', qty: 95 }, { cat: 'drinking_water', name: 'Drinking Water (10L Jerrycan)', unit: 'jerrycans', qty: 240 }],
            },
            {
                id: '70000000-0000-4000-8000-000000000007', code: 'REQ-BH-107', regionId: zones[2].id,
                requester: 'Surya Primary School Camp', phone: '+91-98480****17', email: 'sc***@surya.edu',
                loc: 'Surya Block 4', lat: 17.049, lng: 81.692, people: 520, urgency: 'high', status: 'triaged', lang: 'en',
                notes: 'Food rations running low after 24 hours of shelter intake.',
                score: 74.3, exp: 'Priority 74.3: 520 evacuees; moderate accessibility via North Ridge.', hrs: 2.6,
                items: [{ cat: 'food_packets', name: 'Food Packets (Ready-to-Eat)', unit: 'packets', qty: 480 }],
            },
            {
                id: '70000000-0000-4000-8000-000000000008', code: 'REQ-BH-108', regionId: zones[3].id,
                requester: 'Marigold Fisherman Colony', phone: '+91-98480****18', email: 'mf***@coast.in',
                loc: 'Marigold Harbor Point', lat: 16.890, lng: 81.784, people: 480, urgency: 'high', status: 'dispatched', lang: 'te',
                notes: 'Drinking water & blankets urgently required after roof damage.',
                score: 82.0, exp: 'Priority 82.0: Dispatched via Amphibious Boat VEH-BOT-04.', hrs: 5.5,
                items: [{ cat: 'drinking_water', name: 'Drinking Water (10L Jerrycan)', unit: 'jerrycans', qty: 300 }, { cat: 'blankets', name: 'Thermal Blankets', unit: 'pieces', qty: 200 }],
            },
            {
                id: '70000000-0000-4000-8000-000000000009', code: 'REQ-BH-109', regionId: zones[4].id,
                requester: 'Vikram Highland Transit Camp', phone: '+91-98480****19', email: 'vh***@camp.gov',
                loc: 'Vikram Stadium Grounds', lat: 17.106, lng: 81.778, people: 850, urgency: 'moderate', status: 'fulfilled', lang: 'hi',
                notes: 'Staging camp evacuees supplied with initial food & hygiene kits.',
                score: 61.2, exp: 'Priority 61.2: Moderate zone with high accessibility (0.85); fulfilled early to stabilize intake.', hrs: 9.0,
                items: [{ cat: 'food_packets', name: 'Food Packets (Ready-to-Eat)', unit: 'packets', qty: 600 }, { cat: 'hygiene_kits', name: 'Hygiene Kits', unit: 'kits', qty: 200 }],
            },
            {
                id: '70000000-0000-4000-8000-000000000010', code: 'REQ-BH-110', regionId: zones[0].id,
                requester: 'Lakshmi Devi (Kaveri East Ward)', phone: '+91-98480****07', email: 'ci***@resqflow.ai',
                loc: 'Kaveri East Lane 9', lat: 16.941, lng: 81.897, people: 180, urgency: 'critical', status: 'pending', lang: 'te',
                notes: '45 families on rooftops need water purification tablets, food packets, and power banks.',
                score: 84.9, exp: 'Priority 84.9: Critical flood depth (2.1m) in Z1-KAV; compact 4x4/boat load eligible.', hrs: 1.8,
                items: [{ cat: 'water_purification', name: 'Water Purification Tablets', unit: 'boxes', qty: 60 }, { cat: 'food_packets', name: 'Food Packets (Ready-to-Eat)', unit: 'packets', qty: 180 }, { cat: 'power_banks', name: 'Solar Power Banks', unit: 'units', qty: 35 }],
            },
            {
                id: '70000000-0000-4000-8000-000000000011', code: 'REQ-BH-111', regionId: zones[4].id,
                requester: 'Highland Community Kitchen', phone: '+91-98480****21', email: 'hc***@sevashakti.org',
                loc: 'Vikram Civic Center', lat: 17.101, lng: 81.771, people: 340, urgency: 'low', status: 'fulfilled', lang: 'en',
                notes: 'Backup shelter tarps and water canisters received.',
                score: 48.5, exp: 'Priority 48.5: Low urgency staging replenishment; completed.', hrs: 11.0,
                items: [{ cat: 'shelter_kits', name: 'Emergency Shelter Kits', unit: 'kits', qty: 60 }],
            },
            {
                id: '70000000-0000-4000-8000-000000000012', code: 'REQ-BH-112', regionId: zones[1].id,
                requester: 'Indra Nagar Youth Volunteers', phone: '+91-98480****22', email: 'iy***@sevashakti.org',
                loc: 'Indra Nagar North Bund', lat: 17.035, lng: 81.845, people: 580, urgency: 'high', status: 'pending', lang: 'hi',
                notes: 'First-aid supplies and thermal blankets needed for night embankment patrol and evacuees.',
                score: 86.7, exp: 'Priority 86.7: Boosted for underserved Z2-IND riverbank corridor.', hrs: 2.2,
                items: [{ cat: 'first_aid_kits', name: 'First-Aid Kits', unit: 'kits', qty: 90 }, { cat: 'blankets', name: 'Thermal Blankets', unit: 'pieces', qty: 260 }],
            },
        ];
        const insertReq = db.prepare(`
      INSERT INTO relief_requests (id, request_code, incident_id, region_id, requester_profile_id, organisation_id, requester_name, contact_phone_masked, contact_email_masked, location_label, lat, lng, affected_people, urgency, status, preferred_language, notes, priority_score, priority_explanation, is_demo, submitted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
        const insertReqItem = db.prepare(`
      INSERT INTO relief_request_items (id, request_id, category, item_name, unit, requested_qty, allocated_qty, fulfilled_qty)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
        const reqItemIds = {};
        for (const r of requests) {
            const profileId = r.code === 'REQ-BH-110' ? DEMO_USERS[6].id : DEMO_USERS[1].id;
            insertReq.run(r.id, r.code, incidentId, r.regionId, profileId, orgs[1].id, r.requester, r.phone, r.email, r.loc, r.lat, r.lng, r.people, r.urgency, r.status, r.lang, r.notes, r.score, r.exp, hoursAgo(r.hrs));
            reqItemIds[r.code] = [];
            for (const it of r.items) {
                const itemId = uuidv4();
                reqItemIds[r.code].push(itemId);
                const allocQty = r.status === 'allocated' || r.status === 'dispatched' || r.status === 'fulfilled' ? it.qty : 0;
                const fulfQty = r.status === 'fulfilled' ? it.qty : 0;
                insertReqItem.run(itemId, r.id, it.cat, it.name, it.unit, it.qty, allocQty, fulfQty);
            }
        }
        // 11. Delivery Routes (including 3 reported restrictions!)
        const routes = [
            {
                id: '80000000-0000-4000-8000-000000000001', code: 'RTE-WH1-Z1-PRI', whId: warehouses[0].id, regId: zones[0].id,
                name: 'Central Depot → NH-216 Bridge → Kaveri Delta (Primary)', dist: 18.4, dur: null,
                pts: [[16.992, 81.775], [16.968, 81.825], [16.935, 81.885]],
                src: 'District Engineering Patrol + OpenStreetMap (Demo)', status: 'closed_verified_report',
                restr: 'CLOSED: NH-216 River Bridge pier scour reported by engineering team.', warn: 'Flash surge >74 mm/hr in Kaveri basin.', unverified: null, conf: 0.95, minsAgo: 35,
            },
            {
                id: '80000000-0000-4000-8000-000000000002', code: 'RTE-WH4-Z1-ALT', whId: warehouses[3].id, regId: zones[0].id,
                name: 'Highland Depot → East Canal Ridge → Kaveri Delta (Bypass)', dist: 27.6, dur: 54,
                pts: [[17.102, 81.788], [17.040, 81.870], [16.935, 81.885]],
                src: 'OpenStreetMap Network + Weather Overlay (Demo)', status: 'restricted',
                restr: 'Weight limit 10T; 4x4 or single-axle vehicles advised.', warn: 'Crosswinds 62 km/h on canal ridge.', unverified: '2.1 km unsealed shoulder near East Lock', conf: 0.78, minsAgo: 25,
            },
            {
                id: '80000000-0000-4000-8000-000000000003', code: 'RTE-WH1-Z2-EMB', whId: warehouses[0].id, regId: zones[1].id,
                name: 'Central Depot → River Embankment Rd → Indra Nagar', dist: 12.8, dur: 31,
                pts: [[16.992, 81.775], [17.015, 81.805], [17.028, 81.838]],
                src: 'OpenStreetMap + Field Patrol (Demo)', status: 'restricted',
                restr: 'Water pooling 0.3m at KM-7; high-clearance vehicles recommended.', warn: 'Rain 68.5 mm/hr; embankment vigilance active.', unverified: null, conf: 0.81, minsAgo: 20,
            },
            {
                id: '80000000-0000-4000-8000-000000000004', code: 'RTE-WH2-Z3-NTH', whId: warehouses[1].id, regId: zones[2].id,
                name: 'North Ridge Hub → Highway 9 → Surya Valley', dist: 9.4, dur: 18,
                pts: [[17.088, 81.748], [17.072, 81.720], [17.055, 81.698]],
                src: 'OpenStreetMap Network + Verified Corridor (Demo)', status: 'available_current_data',
                restr: null, warn: 'Moderate rain 51 mm/hr; reduced visibility.', unverified: null, conf: 0.89, minsAgo: 15,
            },
            {
                id: '80000000-0000-4000-8000-000000000005', code: 'RTE-WH3-Z4-CST', whId: warehouses[2].id, regId: zones[3].id,
                name: 'Eastport → Coastal Causeway → Marigold Belt', dist: 15.2, dur: 38,
                pts: [[16.968, 81.855], [16.925, 81.825], [16.898, 81.792]],
                src: 'Stale Coastal Telemetry + Boat Corridor', status: 'requires_manual_review',
                restr: 'Causeway culvert overflow unconfirmed by patrol in last 2h.', warn: 'Gusts 66 km/h along coastline.', unverified: 'KM-9 to KM-12 coastal culvert unverified', conf: 0.56, minsAgo: 140,
            },
            {
                id: '80000000-0000-4000-8000-000000000006', code: 'RTE-WH4-Z5-HGH', whId: warehouses[3].id, regId: zones[4].id,
                name: 'Highland Depot → Ridge Arterial → Vikram Camp', dist: 4.1, dur: 9,
                pts: [[17.102, 81.788], [17.105, 81.775]],
                src: 'OpenStreetMap + Local Police Escort (Demo)', status: 'available_current_data',
                restr: null, warn: null, unverified: null, conf: 0.94, minsAgo: 10,
            },
        ];
        const insertRoute = db.prepare(`
      INSERT INTO delivery_routes (id, route_code, origin_warehouse_id, destination_region_id, route_name, distance_km, estimated_duration_min, waypoints_json, road_source, status, known_restrictions, weather_warning, unverified_sections, confidence, last_verified_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        for (const rt of routes) {
            insertRoute.run(rt.id, rt.code, rt.whId, rt.regId, rt.name, rt.dist, rt.dur, JSON.stringify(rt.pts), rt.src, rt.status, rt.restr, rt.warn, rt.unverified, rt.conf, new Date(Date.now() - rt.minsAgo * 60000).toISOString());
        }
        // 12. 6 Supply Orders + 6 Deliveries + Supply Allocations + Delivery Events + Distribution Records
        const orders = [
            { id: '90000000-0000-4000-8000-000000000001', code: 'ORD-BH-201', reqId: requests[2].id, whId: warehouses[0].id, status: 'approved', delStatus: 'reroute_pending', vehId: vehicles[5].id, drvId: driverIds[5], routeId: routes[0].id, eta: null, batchKey: 'WH-CENTRAL:food_packets', cat: 'food_packets', qty: 750 },
            { id: '90000000-0000-4000-8000-000000000002', code: 'ORD-BH-202', reqId: requests[4].id, whId: warehouses[1].id, status: 'dispatched', delStatus: 'in_transit', vehId: vehicles[0].id, drvId: driverIds[0], routeId: routes[3].id, eta: 22, batchKey: 'WH-NORTH:blankets', cat: 'blankets', qty: 320 },
            { id: '90000000-0000-4000-8000-000000000003', code: 'ORD-BH-203', reqId: requests[5].id, whId: warehouses[0].id, status: 'dispatched', delStatus: 'in_transit', vehId: vehicles[1].id, drvId: driverIds[1], routeId: routes[2].id, eta: 19, batchKey: 'WH-CENTRAL:drinking_water', cat: 'drinking_water', qty: 240 },
            { id: '90000000-0000-4000-8000-000000000004', code: 'ORD-BH-204', reqId: requests[7].id, whId: warehouses[2].id, status: 'dispatched', delStatus: 'delayed', vehId: vehicles[3].id, drvId: driverIds[3], routeId: routes[4].id, eta: 44, batchKey: 'WH-EAST:drinking_water', cat: 'drinking_water', qty: 300 },
            { id: '90000000-0000-4000-8000-000000000005', code: 'ORD-BH-205', reqId: requests[8].id, whId: warehouses[3].id, status: 'delivered', delStatus: 'delivered', vehId: vehicles[4].id, drvId: driverIds[4], routeId: routes[5].id, eta: 0, batchKey: 'WH-HIGHLAND:food_packets', cat: 'food_packets', qty: 600 },
            { id: '90000000-0000-4000-8000-000000000006', code: 'ORD-BH-206', reqId: requests[10].id, whId: warehouses[3].id, status: 'delivered', delStatus: 'delivered', vehId: vehicles[4].id, drvId: driverIds[4], routeId: routes[5].id, eta: 0, batchKey: 'WH-HIGHLAND:shelter_kits', cat: 'shelter_kits', qty: 60 },
        ];
        const insertOrder = db.prepare(`
      INSERT INTO supply_orders (id, order_code, request_id, warehouse_id, organisation_id, status, approved_by, approved_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
        const insertDel = db.prepare(`
      INSERT INTO deliveries (id, delivery_code, order_id, vehicle_id, driver_id, route_id, status, eta_minutes, dispatched_at, delivered_at, proof_qr_code, proof_recipient_name, proof_notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        const insertDelEvent = db.prepare(`
      INSERT INTO delivery_events (id, delivery_id, batch_id, stage, description, actor_profile_id, lat, lng, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        const insertAlloc = db.prepare(`
      INSERT INTO supply_allocations (id, order_id, request_id, request_item_id, warehouse_id, inventory_id, batch_id, recommended_qty, approved_qty, fairshare_score, explanation, status, reviewed_by, reviewed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        const insertDist = db.prepare(`
      INSERT INTO distribution_records (id, delivery_id, batch_id, region_id, category, quantity_delivered, receipt_code, verified_by_name, verified_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        const deliveryIds = [];
        orders.forEach((o, i) => {
            insertOrder.run(o.id, o.code, o.reqId, o.whId, orgs[0].id, o.status, DEMO_USERS[0].id, hoursAgo(3 - i * 0.2));
            const delId = `91000000-0000-4000-8000-00000000000${i + 1}`;
            deliveryIds.push(delId);
            const isDelivered = o.delStatus === 'delivered';
            insertDel.run(delId, `DEL-BH-30${i + 1}`, o.id, o.vehId, o.drvId, o.routeId, o.delStatus, o.eta, o.delStatus === 'reroute_pending' ? null : hoursAgo(2.5), isDelivered ? hoursAgo(1.2) : null, isDelivered ? `POR-BH-${301 + i}` : null, isDelivered ? 'Camp Commander Vikram' : null, isDelivered ? 'QR verified on arrival; full quantity intact.' : null);
            const batchId = batchMap[o.batchKey];
            insertDelEvent.run(uuidv4(), delId, batchId, 'allocation', `Order ${o.code} allocated from warehouse stock.`, DEMO_USERS[0].id, 16.992, 81.775, hoursAgo(3));
            if (o.delStatus !== 'reroute_pending') {
                insertDelEvent.run(uuidv4(), delId, batchId, 'dispatch', `Vehicle dispatched with Supply Batch QR check.`, DEMO_USERS[2].id, 17.01, 81.79, hoursAgo(2.4));
            }
            else {
                insertDelEvent.run(uuidv4(), delId, batchId, 'route_alert', `RouteShield flagged NH-216 Bridge closure; reroute pending coordinator approval.`, null, 16.968, 81.825, hoursAgo(0.9));
            }
            if (isDelivered) {
                insertDelEvent.run(uuidv4(), delId, batchId, 'delivery_confirmation', `Proof of Relief confirmed via QR scan.`, DEMO_USERS[3].id, 17.105, 81.775, hoursAgo(1.2));
                const reqObj = requests.find((r) => r.id === o.reqId);
                insertDist.run(uuidv4(), delId, batchId, reqObj.regionId, o.cat, o.qty, `RCPT-BH-30${i + 1}`, 'Camp Commander Vikram', hoursAgo(1.2));
            }
            const reqObj = requests.find((r) => r.id === o.reqId);
            const reqItemId = reqItemIds[reqObj.code][0];
            insertAlloc.run(uuidv4(), o.id, o.reqId, reqItemId, o.whId, inventoryMap[o.whId][o.cat], batchId, o.qty, o.qty, reqObj.score, reqObj.exp, 'approved', DEMO_USERS[0].id, hoursAgo(3));
        });
        // Pending allocations awaiting Coordinator / Admin approval (for REQ-BH-101 and REQ-BH-102!)
        const pendingAlloc1Id = 'a0000000-0000-4000-8000-000000000001';
        const pendingAlloc2Id = 'a0000000-0000-4000-8000-000000000002';
        insertAlloc.run(pendingAlloc1Id, null, requests[0].id, reqItemIds['REQ-BH-101'][0], warehouses[3].id, inventoryMap[warehouses[3].id]['essential_medicines'], batchMap['WH-HIGHLAND:essential_medicines'], 320, 0, 94.8, 'FairShare + StockWise: North Ridge Hub only has 65 packs (shortage). Rerouted allocation from Highland Medical Depot (1,150 packs available) for 1,200 affected residents in Critical Kaveri Delta.', 'pending', null, null);
        insertAlloc.run(pendingAlloc2Id, null, requests[1].id, reqItemIds['REQ-BH-102'][0], warehouses[0].id, inventoryMap[warehouses[0].id]['drinking_water'], batchMap['WH-CENTRAL:drinking_water'], 900, 0, 96.2, 'FairShare + StockWise: Underserved Zone Z2-IND (0 prior dispatches) allocated 900 jerrycans from Central Basin Command Depot (3,200 available) via Embankment Rd.', 'pending', null, null);
        // 13. 8 AI Agents + Initial Workflow History + Pending Human Approvals
        const agents = [
            { id: 'disaster_pulse', name: 'DisasterPulse', codename: 'AGENT-01', spec: 'Weather & Disaster Intelligence', status: 'completed', task: 'Monitoring 5 basin flood gauges & weather squalls', out: 'Kaveri Delta & Indra Nagar at Critical flood severity (74.2 mm/hr simulated rainfall).', conf: 0.92 },
            { id: 'need_signal', name: 'NeedSignal', codename: 'AGENT-02', spec: 'Predictive Demand Forecasting', status: 'completed', task: 'Comparing submitted requests vs AI-estimated population demand', out: 'Detected 38% medical & water demand surge across Kaveri Delta and Indra Nagar.', conf: 0.88 },
            { id: 'stock_wise', name: 'StockWise', codename: 'AGENT-03', spec: 'Transaction-Safe Inventory Intelligence', status: 'warning', task: 'Scanning 4 warehouses for shortages & batch expiries', out: 'Shortage detected at WH-NORTH (Essential Medicines: 65 packs, expiring in 11d) & WH-EAST (Water: 320).', conf: 0.95 },
            { id: 'route_shield', name: 'RouteShield', codename: 'AGENT-04', spec: 'Dynamic Route & Closure Intelligence', status: 'awaiting_approval', task: 'Evaluating NH-216 bridge closure impact on DEL-BH-301', out: 'NH-216 closed by verified report. Proposed Highland Bypass (27.6 km, Restricted) for review.', conf: 0.89 },
            { id: 'fleet_sync', name: 'FleetSync', codename: 'AGENT-05', spec: 'Vehicle & Telemetry Coordination', status: 'completed', task: 'Matching 4x4/truck capacity & distinguishing telemetry sources', out: 'Recommended VEH-4X4-07 (850 cap, water-ford capable) & VEH-TRK-05 (2,400 cap) for pending dispatches.', conf: 0.91 },
            { id: 'fair_share', name: 'FairShare', codename: 'AGENT-06', spec: 'Equitable Resource Allocation', status: 'awaiting_approval', task: 'Scoring 12 requests with equity safeguard for underserved zones', out: 'Prioritized Indra Nagar (96.2) & Kaveri PHC (94.8); awaiting coordinator approval to reserve stock.', conf: 0.93 },
            { id: 'connect_ai', name: 'ConnectAI', codename: 'AGENT-07', spec: 'Multilingual Communication & Alerts', status: 'completed', task: 'Broadcasting EN / TE / HI alerts to coordinators & camps', out: 'Dispatched 3 multilingual shortage & approval alerts in English, Telugu, and Hindi.', conf: 0.94 },
            { id: 'impact_iq', name: 'ImpactIQ', codename: 'AGENT-08', spec: 'Recovery & Accountability Analytics', status: 'completed', task: 'Tracking Proof of Relief & underserved coverage ratio', out: '2 deliveries verified with QR Proof of Relief; 2 underserved zones flagged for immediate equity dispatch.', conf: 0.90 },
        ];
        const insertAgent = db.prepare(`
      INSERT INTO ai_agents (id, name, codename, specialty, status, current_task, last_execution_at, last_output_summary, confidence)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        for (const a of agents) {
            insertAgent.run(a.id, a.name, a.codename, a.spec, a.status, a.task, hoursAgo(0.3), a.out, a.conf);
        }
        const initWfId = 'b0000000-0000-4000-8000-000000000001';
        const initEvtId = 'b1000000-0000-4000-8000-000000000001';
        db.prepare(`INSERT INTO agent_events (id, workflow_id, event_type, source_agent_id, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(initEvtId, initWfId, 'OPERATION_BLUE_HORIZON_BOOT', 'disaster_pulse', JSON.stringify({ incidentCode: 'INC-BH-2026', affectedZones: 5, criticalAlerts: 2 }), hoursAgo(0.5));
        const insertTask = db.prepare(`
      INSERT INTO agent_tasks (id, workflow_id, event_id, agent_id, input_references, output_json, reasoning_summary, confidence, status, approval_required, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        const taskIds = {};
        agents.forEach((a, idx) => {
            const tid = `c0000000-0000-4000-8000-00000000000${idx + 1}`;
            taskIds[a.id] = tid;
            const needsApp = a.id === 'fair_share' || a.id === 'route_shield' ? 1 : 0;
            insertTask.run(tid, initWfId, initEvtId, a.id, JSON.stringify(['INC-BH-2026', 'Z1-KAV', 'Z2-IND']), JSON.stringify({ summary: a.out }), a.out, a.conf, needsApp ? 'awaiting_approval' : 'completed', needsApp, hoursAgo(0.45 - idx * 0.04));
        });
        const insertMsg = db.prepare(`
      INSERT INTO agent_messages (id, workflow_id, from_agent_id, to_agent_id, message_type, summary, payload_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
        insertMsg.run(uuidv4(), initWfId, 'disaster_pulse', 'need_signal', 'SEVERITY_ESCALATION', 'Rainfall 74.2 mm/hr in Kaveri Delta; recalculate medical and water demand.', '{}', hoursAgo(0.45));
        insertMsg.run(uuidv4(), initWfId, 'need_signal', 'stock_wise', 'DEMAND_SURGE', 'Need 320 Essential Medicine packs & 900 Water jerrycans across Z1-KAV & Z2-IND.', '{}', hoursAgo(0.42));
        insertMsg.run(uuidv4(), initWfId, 'stock_wise', 'fair_share', 'ALTERNATIVE_DEPOT', 'WH-NORTH short on medicines (65 packs); WH-HIGHLAND has 1,150 packs available.', '{}', hoursAgo(0.39));
        insertMsg.run(uuidv4(), initWfId, 'route_shield', 'fleet_sync', 'CORRIDOR_CLOSED', 'NH-216 Bridge closed by verified report. DEL-BH-301 requires reroute via Highland Bypass + 4x4.', '{}', hoursAgo(0.35));
        insertMsg.run(uuidv4(), initWfId, 'fair_share', 'connect_ai', 'APPROVAL_REQUESTED', 'Prepared 2 equitable allocation proposals for coordinator approval.', '{}', hoursAgo(0.32));
        // Pending Approvals (3 realistic items ready for judges/coordinators to review!)
        const insertApproval = db.prepare(`
      INSERT INTO agent_approvals (id, workflow_id, task_id, agent_id, action_type, target_entity_type, target_entity_id, title, explanation, recommended_payload, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `);
        insertApproval.run('d0000000-0000-4000-8000-000000000001', initWfId, taskIds['fair_share'], 'fair_share', 'inventory_allocation', 'supply_allocation', pendingAlloc1Id, 'Approve Medical Allocation for REQ-BH-101 (Kaveri Delta PHC)', 'StockWise detected WH-NORTH shortage (65 packs). FairShare recommends reserving 320 packs of Essential Medicines from WH-HIGHLAND (1,150 available) for 1,200 affected people (Priority 94.8).', JSON.stringify({ allocationId: pendingAlloc1Id, requestId: requests[0].id, requestItemId: reqItemIds['REQ-BH-101'][0], warehouseId: warehouses[3].id, inventoryId: inventoryMap[warehouses[3].id]['essential_medicines'], qty: 320 }), hoursAgo(0.3));
        insertApproval.run('d0000000-0000-4000-8000-000000000002', initWfId, taskIds['fair_share'], 'fair_share', 'inventory_allocation', 'supply_allocation', pendingAlloc2Id, 'Approve Underserved Water Allocation for REQ-BH-102 (Indra Nagar)', 'Indra Nagar has 0 prior deliveries and 1,850 affected residents. FairShare recommends reserving 900 jerrycans of Drinking Water from WH-CENTRAL (3,200 available).', JSON.stringify({ allocationId: pendingAlloc2Id, requestId: requests[1].id, requestItemId: reqItemIds['REQ-BH-102'][0], warehouseId: warehouses[0].id, inventoryId: inventoryMap[warehouses[0].id]['drinking_water'], qty: 900 }), hoursAgo(0.28));
        insertApproval.run('d0000000-0000-4000-8000-000000000003', initWfId, taskIds['route_shield'], 'route_shield', 'route_reroute', 'delivery', deliveryIds[0], 'Approve RouteShield Bypass for DEL-BH-301 (NH-216 Closed)', 'Primary route RTE-WH1-Z1-PRI is closed by verified bridge report. RouteShield + FleetSync recommend switching DEL-BH-301 to Highland Bypass (RTE-WH4-Z1-ALT, 27.6 km, Restricted) with 4x4 Vehicle VEH-4X4-07.', JSON.stringify({ deliveryId: deliveryIds[0], newRouteId: routes[1].id, newVehicleId: vehicles[6].id, newDriverId: driverIds[6], etaMinutes: 54 }), hoursAgo(0.25));
        // 14. Multilingual Notifications
        const insertNotif = db.prepare(`
      INSERT INTO notifications (id, recipient_role, channel, language, title, message, severity, created_at)
      VALUES (?, ?, 'in_app', ?, ?, ?, ?, ?)
    `);
        insertNotif.run(uuidv4(), 'emergency_admin', 'en', 'Approval Required: REQ-BH-101 Medical Dispatch', 'Highland Medical Depot ready to reserve 320 Essential Medicine packs for Kaveri Delta PHC.', 'critical', hoursAgo(0.3));
        insertNotif.run(uuidv4(), 'public_requester', 'te', 'సహాయ అభ్యర్థన నవీకరణ (REQ-BH-102)', 'ఇంద్ర నగర్ తాగునీటి అభ్యర్థన (900 క్యాన్లు) ప్రాధాన్యత 96.2 తో ఆమోదం కోసం సిద్ధంగా ఉంది.', 'critical', hoursAgo(0.25));
        insertNotif.run(uuidv4(), 'relief_coordinator', 'hi', 'मार्ग परिवर्तन समीक्षा (DEL-BH-301)', 'NH-216 पुल बंद होने के कारण हाइलैंड बाईपास वैकल्पिक मार्ग अनुमोदन के लिए प्रतीक्षारत है।', 'high', hoursAgo(0.2));
        // 15. Volunteers & Tasks
        const vols = [
            { id: 'e0000000-0000-4000-8000-000000000001', profileId: DEMO_USERS[5].id, orgId: orgs[5].id, name: 'Ananya Verma', skills: 'medical_triage,multilingual_coord,qr_verification', cert: 'medical_first_responder', avail: 'available', reg: 'Surya Valley' },
            { id: 'e0000000-0000-4000-8000-000000000002', profileId: null, orgId: orgs[5].id, name: 'Karthikeya Sharma', skills: 'boat_ops,water_distribution,last_mile_logistics', cert: 'swift_water_certified', avail: 'assigned', reg: 'Kaveri Delta' },
            { id: 'e0000000-0000-4000-8000-000000000003', profileId: null, orgId: orgs[1].id, name: 'Fatima Begum', skills: 'shelter_setup,baby_care,community_liaison', cert: 'shelter_lead', avail: 'available', reg: 'Indra Nagar' },
        ];
        const insertVol = db.prepare(`INSERT INTO volunteers (id, profile_id, organisation_id, full_name, skills, certification_level, availability_status, region_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
        for (const v of vols)
            insertVol.run(v.id, v.profileId, v.orgId, v.name, v.skills, v.cert, v.avail, v.reg);
        const insertVolTask = db.prepare(`
      INSERT INTO volunteer_tasks (id, volunteer_id, region_id, title, description, required_skill, status, approved_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
        insertVolTask.run(uuidv4(), vols[0].id, zones[1].id, 'Indra Nagar Camp QR Intake & Triage', 'Verify incoming water batch QR codes and assist Telugu/Hindi camp briefings.', 'qr_verification', 'assigned', DEMO_USERS[1].id);
        insertVolTask.run(uuidv4(), null, zones[3].id, 'Marigold Coastal Shelter Tarpaulin Assembly', 'Coordinate safe setup of 40 emergency family shelter kits with certified shelter leads.', 'shelter_setup', 'open', DEMO_USERS[1].id);
        // 16. Initial Audit Log
        db.prepare(`INSERT INTO audit_logs (id, actor_profile_id, actor_role, action, entity_type, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(uuidv4(), DEMO_USERS[0].id, 'emergency_admin', 'DEMO_DATASET_SEEDED', 'disaster_incident', incidentId, JSON.stringify({ code: 'INC-BH-2026', name: 'Operation Blue Horizon' }), hoursAgo(0.5));
        db.exec('COMMIT');
        return { seeded: true };
    }
    catch (err) {
        try {
            db.exec('ROLLBACK');
        }
        catch {
            // ignore rollback error
        }
        throw err;
    }
}
