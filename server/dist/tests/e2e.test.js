import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../app.js';
import { getDb, resetDbInstanceForTesting } from '../db/database.js';
import { seedOperationBlueHorizon } from '../db/seed.js';
let server;
let baseUrl = '';
async function api(path, options = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
        method: options.method ?? 'GET',
        headers: {
            'Content-Type': 'application/json',
            ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    let json = {};
    try {
        json = text ? JSON.parse(text) : {};
    }
    catch {
        json = { raw: text };
    }
    return { status: res.status, json, text };
}
describe('RESQFLOW AI End-to-End Verification (Passwordless OTP, Demo Mode, Security & All 20 Workflows)', () => {
    let adminToken = '';
    let coordToken = '';
    let driverToken = '';
    let realUserToken = '';
    let realRequestId = '';
    before(async () => {
        resetDbInstanceForTesting(':memory:');
        seedOperationBlueHorizon(true);
        const app = createApp({ skipAutoSeed: true });
        server = http.createServer(app);
        await new Promise((resolve) => {
            server.listen(0, '127.0.0.1', () => resolve());
        });
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
    });
    after(async () => {
        await new Promise((resolve) => server.close(() => resolve()));
    });
    it('1A. One-click Judge Demo Mode validates allowlisted 6 roles without passwords', async () => {
        const badRole = await api('/api/auth/demo-session', {
            method: 'POST',
            body: { role: 'super_admin_hack' },
        });
        assert.equal(badRole.status, 400);
        const approvedRoles = [
            'emergency_admin',
            'relief_coordinator',
            'warehouse_manager',
            'driver',
            'ngo_supplier',
            'volunteer',
        ];
        for (const role of approvedRoles) {
            const res = await api('/api/auth/demo-session', {
                method: 'POST',
                body: { role },
            });
            assert.equal(res.status, 201);
            const user = res.json.user;
            assert.equal(user.role, role);
            assert.equal(user.isDemo, true);
            if (role === 'emergency_admin')
                adminToken = String(res.json.token);
            if (role === 'relief_coordinator')
                coordToken = String(res.json.token);
            if (role === 'driver')
                driverToken = String(res.json.token);
        }
    });
    it('1B. Real-user passwordless Email OTP registration, login, invalid OTP & single-use checks', async () => {
        // Seeded demo accounts must NOT be usable via real-user OTP
        const demoBlocked = await api('/api/auth/otp/request', {
            method: 'POST',
            body: { email: 'demo-admin@bluehorizon.demo', mode: 'login' },
        });
        assert.equal(demoBlocked.status, 400);
        // Request OTP for new real user registration
        const reqOtp = await api('/api/auth/otp/request', {
            method: 'POST',
            body: {
                email: 'field.medic@hospital.org',
                mode: 'register',
                fullName: 'Dr. Aarav Sharma',
                role: 'public_requester',
                preferredLanguage: 'en',
            },
        });
        assert.equal(reqOtp.status, 200);
        const preview = reqOtp.json.devEmailPreview;
        assert.ok(preview?.code && /^\d{6}$/.test(preview.code));
        // Wrong OTP fails
        const badVerify = await api('/api/auth/otp/verify', {
            method: 'POST',
            body: { email: 'field.medic@hospital.org', otp: '000000' },
        });
        assert.equal(badVerify.status, 401);
        // Correct OTP succeeds
        const okVerify = await api('/api/auth/otp/verify', {
            method: 'POST',
            body: { email: 'field.medic@hospital.org', otp: preview.code },
        });
        assert.equal(okVerify.status, 200);
        realUserToken = String(okVerify.json.token);
        const realUser = okVerify.json.user;
        assert.equal(realUser.role, 'public_requester');
        assert.equal(realUser.isDemo, false);
        // Reusing consumed OTP fails
        const reuse = await api('/api/auth/otp/verify', {
            method: 'POST',
            body: { email: 'field.medic@hospital.org', otp: preview.code },
        });
        assert.equal(reuse.status, 401);
    });
    it('1C. Session revocation on logout & session expiration enforcement', async () => {
        const tempDemo = await api('/api/auth/demo-session', {
            method: 'POST',
            body: { role: 'volunteer' },
        });
        const tempToken = String(tempDemo.json.token);
        const sess = tempDemo.json.session;
        const meBefore = await api('/api/auth/me', { token: tempToken });
        assert.equal(meBefore.status, 200);
        const out = await api('/api/auth/logout', { method: 'POST', token: tempToken });
        assert.equal(out.status, 200);
        // Token must be rejected after logout
        const meAfter = await api('/api/auth/me', { token: tempToken });
        assert.equal(meAfter.status, 401);
        // Expired session in DB must be rejected
        const expiredDemo = await api('/api/auth/demo-session', {
            method: 'POST',
            body: { role: 'volunteer' },
        });
        const expToken = String(expiredDemo.json.token);
        const expSess = expiredDemo.json.session;
        assert.notEqual(expSess.sessionId, sess.sessionId);
        getDb()
            .prepare(`UPDATE user_sessions SET expires_at = ? WHERE id = ?`)
            .run(new Date(Date.now() - 60_000).toISOString(), expSess.sessionId);
        const meExpired = await api('/api/auth/me', { token: expToken });
        assert.equal(meExpired.status, 401);
    });
    it('2. Role-based access control prevents unauthorized approvals & dispatches', async () => {
        const unauth = await api('/api/agents/approvals/d0000000-0000-4000-8000-000000000001/decide', {
            method: 'POST',
            body: { decision: 'approved' },
        });
        assert.equal(unauth.status, 401);
        const pubForbidden = await api('/api/agents/approvals/d0000000-0000-4000-8000-000000000001/decide', {
            method: 'POST',
            token: realUserToken,
            body: { decision: 'approved' },
        });
        assert.equal(pubForbidden.status, 403);
        const drvForbidden = await api('/api/allocations/a0000000-0000-4000-8000-000000000001/reserve', {
            method: 'POST',
            token: driverToken,
        });
        assert.equal(drvForbidden.status, 403);
    });
    it('3. New disaster event triggers Workflow A & DisasterPulse', async () => {
        const res = await api('/api/disasters/alerts', {
            method: 'POST',
            token: adminToken,
            body: {
                regionId: '30000000-0000-4000-8000-000000000002',
                title: 'Test Embankment Gauge Spike',
                severity: 'critical',
                alertType: 'river_gauge',
                message: 'River gauge crossed 1.9m flood mark in Indra Nagar.',
            },
        });
        assert.equal(res.status, 201);
        const wf = res.json.workflow;
        assert.ok(wf.results.some((r) => r.agentId === 'disaster_pulse'));
    });
    it('4 & Demo Isolation: Real OTP user request is isolated from Demo sessions and Demo reset', async () => {
        const res = await api('/api/requests', {
            method: 'POST',
            token: realUserToken,
            body: {
                regionId: '30000000-0000-4000-8000-000000000002',
                requesterName: 'Real Production Hospital Ward',
                contactPhone: '+91-98480-99111',
                locationLabel: 'Sector 7 Clinic',
                affectedPeople: 340,
                urgency: 'critical',
                preferredLanguage: 'te',
                items: [{ category: 'drinking_water', requestedQty: 200 }],
            },
        });
        assert.equal(res.status, 201);
        assert.equal(res.json.isDemo, false);
        realRequestId = String(res.json.requestId);
        // Demo Admin CANNOT see real production request in list or read it by ID
        const demoList = await api('/api/requests', { token: adminToken });
        const listRows = demoList.json.requests;
        assert.equal(listRows.some((r) => r.id === realRequestId), false);
        const demoReadReal = await api(`/api/requests/${realRequestId}`, { token: adminToken });
        assert.equal(demoReadReal.status, 403);
    });
    it('5. Demand prediction distinguishes submitted requests vs AI-estimated demand', async () => {
        const res = await api('/api/analytics/shortage-radar');
        assert.equal(res.status, 200);
        const radar = res.json.radar;
        assert.equal(radar.length, 10);
        assert.ok('submittedDemandQty' in radar[0]);
        assert.ok('aiEstimatedDemandQty' in radar[0]);
        assert.ok('supplyDeficit' in radar[0]);
    });
    it('6 & 7. Inventory availability and StockWise shortage detection', async () => {
        const res = await api('/api/inventory');
        assert.equal(res.status, 200);
        const warehouses = res.json.warehouses;
        const lowStockAlerts = res.json.lowStockAlerts;
        assert.equal(warehouses.length, 4);
        assert.ok(lowStockAlerts.length >= 2);
    });
    it('8 & 9. Allocation recommendation & atomic inventory reservation preventing duplicate allocations', async () => {
        const cmp = await api('/api/allocations/fairshare-compare', { method: 'POST', body: {} });
        assert.equal(cmp.status, 200);
        const evals = cmp.json.evaluations;
        assert.ok(evals.length > 0);
        const reserveRes = await api('/api/allocations/a0000000-0000-4000-8000-000000000001/reserve', {
            method: 'POST',
            token: coordToken,
        });
        assert.equal(reserveRes.status, 200);
        assert.equal(reserveRes.json.reserved, true);
        assert.equal(reserveRes.json.reservedQty, 320);
        const dupRes = await api('/api/allocations/a0000000-0000-4000-8000-000000000001/reserve', {
            method: 'POST',
            token: coordToken,
        });
        assert.equal(dupRes.status, 400);
        assert.ok(String(dupRes.json.error).includes('duplicate reservation prevented'));
    });
    it('10. Vehicle assignment & Workflow C dispatch for approved order', async () => {
        const fleetBefore = await api('/api/fleet');
        const pendingOrders = fleetBefore.json.pendingOrders;
        assert.ok(pendingOrders.length >= 1);
        const dispatchRes = await api('/api/fleet/dispatch', {
            method: 'POST',
            token: coordToken,
            body: {
                orderId: pendingOrders[0].id,
                vehicleId: '60000000-0000-4000-8000-000000000003',
                routeId: '80000000-0000-4000-8000-000000000002',
            },
        });
        assert.equal(dispatchRes.status, 201);
        assert.ok(String(dispatchRes.json.deliveryCode).startsWith('DEL-BH-'));
    });
    it('11, 12, 13 & 14. Route evaluation, road disruption, revised recommendation & approval workflow', async () => {
        const evalRes = await api('/api/routes/80000000-0000-4000-8000-000000000005/evaluate', {
            method: 'POST',
            token: coordToken,
            body: { waterFordCapable: false },
        });
        assert.equal(evalRes.status, 200);
        const evaluation = evalRes.json.evaluation;
        assert.ok(evaluation.safetyDisclaimer.includes('does not guarantee'));
        const closureRes = await api('/api/routes/report-closure', {
            method: 'POST',
            token: driverToken,
            body: {
                routeId: '80000000-0000-4000-8000-000000000004',
                status: 'closed_verified_report',
                reason: 'Flash runoff submerged Highway 9 culvert.',
            },
        });
        assert.equal(closureRes.status, 200);
        assert.equal(closureRes.json.newStatus, 'closed_verified_report');
        const appRes = await api('/api/agents/approvals/d0000000-0000-4000-8000-000000000003/decide', {
            method: 'POST',
            token: adminToken,
            body: { decision: 'approved', reviewNotes: 'Approved 4x4 Highland bypass' },
        });
        assert.equal(appRes.status, 200);
        assert.equal(appRes.json.decision, 'approved');
    });
    it('15. Delivery confirmation updates inventory, request status, and Proof of Relief records', async () => {
        const confirmRes = await api('/api/fleet/deliveries/91000000-0000-4000-8000-000000000003/confirm-proof', {
            method: 'POST',
            token: driverToken,
            body: {
                recipientName: 'Nurse Kamala (Indra Nagar Maternal Ward)',
                notes: 'Verified QR delivery of 240 water jerrycans.',
            },
        });
        assert.equal(confirmRes.status, 200);
        assert.equal(confirmRes.json.confirmed, true);
        const scanRes = await api('/api/inventory/batches/scan/SUP-BH-1001');
        assert.equal(scanRes.status, 200);
        assert.ok('journey' in scanRes.json);
    });
    it('16. Audit history records all operational, OTP, and demo events', async () => {
        const res = await api('/api/analytics/audit-logs');
        assert.equal(res.status, 200);
        const logs = res.json.auditLogs;
        assert.ok(logs.some((l) => l.action === 'DEMO_SESSION_STARTED'));
        assert.ok(logs.some((l) => l.action === 'REAL_USER_OTP_LOGIN'));
        assert.ok(logs.some((l) => l.action === 'INVENTORY_RESERVED_ATOMIC'));
    });
    it('17 & 18. Offline request creation, synchronisation, and duplicate conflict detection', async () => {
        const payload = {
            items: [
                {
                    clientQueueId: 'offline-q-1',
                    type: 'relief_request',
                    createdAtOffline: new Date().toISOString(),
                    payload: {
                        regionId: '30000000-0000-4000-8000-000000000004',
                        requesterName: 'Offline Coastal Scout',
                        locationLabel: 'Marigold Pier 2',
                        affectedPeople: 110,
                        urgency: 'high',
                        category: 'food_packets',
                        requestedQty: 120,
                        preferredLanguage: 'en',
                    },
                },
            ],
        };
        const sync1 = await api('/api/sync/offline-queue', { method: 'POST', token: realUserToken, body: payload });
        assert.equal(sync1.status, 200);
        assert.equal(sync1.json.results[0].status, 'synced');
        const sync2 = await api('/api/sync/offline-queue', { method: 'POST', token: realUserToken, body: payload });
        assert.equal(sync2.status, 200);
        assert.equal(sync2.json.results[0].status, 'conflict');
    });
    it('19. Ask ReliefMind & API failure fallback recovery', async () => {
        const ask = await api('/api/agents/ask', {
            method: 'POST',
            body: { question: 'What is the most urgent supply shortage and which region remains underserved?' },
        });
        assert.equal(ask.status, 200);
        assert.equal(ask.json.provider, 'demo_rule_engine');
    });
    it('20. ReliefTwin simulation execution & Demo reset preserves real-user data', async () => {
        const sim = await api('/api/simulations/run', {
            method: 'POST',
            token: adminToken,
            body: { scenarioType: 'rainfall_increases', applyToLiveDemoState: true },
        });
        assert.equal(sim.status, 201);
        assert.equal(sim.json.isSimulation, true);
        const resetRes = await api('/api/simulations/reset', { method: 'POST', token: adminToken });
        assert.equal(resetRes.status, 200);
        assert.equal(resetRes.json.reset, true);
        // Real user session and real user production request MUST survive demo reset!
        const realMe = await api('/api/auth/me', { token: realUserToken });
        assert.equal(realMe.status, 200);
        const realReqCheck = await api(`/api/requests/${realRequestId}`, { token: realUserToken });
        assert.equal(realReqCheck.status, 200);
    });
});
