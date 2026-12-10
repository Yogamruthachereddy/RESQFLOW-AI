import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDb, writeAuditLog } from '../db/database.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';

export const organisationsRouter = Router();

organisationsRouter.get('/', (_req, res) => {
  const db = getDb();
  const organisations = db.prepare(`SELECT * FROM organisations ORDER BY type ASC, name ASC`).all();
  const suppliers = db.prepare(`SELECT * FROM suppliers ORDER BY reliability_score DESC`).all();
  const offers = db
    .prepare(`
      SELECT so.*, o.name AS organisation_name, w.code AS target_warehouse_code
      FROM supply_offers so
      JOIN organisations o ON o.id = so.organisation_id
      LEFT JOIN warehouses w ON w.id = so.target_warehouse_id
      ORDER BY so.created_at DESC
    `)
    .all();

  const volunteers = db
    .prepare(`
      SELECT v.*, o.name AS organisation_name
      FROM volunteers v
      LEFT JOIN organisations o ON o.id = v.organisation_id
      ORDER BY v.full_name ASC
    `)
    .all();

  const volunteerTasks = db
    .prepare(`
      SELECT vt.*, ar.name AS region_name, ar.zone_code, v.full_name AS assigned_volunteer_name
      FROM volunteer_tasks vt
      JOIN affected_regions ar ON ar.id = vt.region_id
      LEFT JOIN volunteers v ON v.id = vt.volunteer_id
      ORDER BY vt.created_at DESC
    `)
    .all();

  res.json({ organisations, suppliers, offers, volunteers, volunteerTasks });
});

organisationsRouter.post('/offers', requireAuth, requireRoles('emergency_admin', 'relief_coordinator', 'ngo_supplier'), (req, res) => {
  const schema = z.object({
    category: z.string().min(2),
    itemName: z.string().min(2),
    quantity: z.number().int().min(1),
    unit: z.string().min(1),
    targetWarehouseId: z.string().uuid().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid supply offer', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const supplier = db.prepare(`SELECT id, organisation_id FROM suppliers LIMIT 1`).get() as
    | { id: string; organisation_id: string }
    | undefined;
  if (!supplier) {
    res.status(404).json({ error: 'No supplier profile available' });
    return;
  }

  const offerId = uuidv4();
  db.prepare(`
    INSERT INTO supply_offers (id, supplier_id, organisation_id, category, item_name, quantity, unit, target_warehouse_id, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'offered')
  `).run(
    offerId,
    supplier.id,
    req.user!.organisationIds[0] ?? supplier.organisation_id,
    parsed.data.category,
    parsed.data.itemName,
    parsed.data.quantity,
    parsed.data.unit,
    parsed.data.targetWarehouseId ?? null
  );

  writeAuditLog({
    actorProfileId: req.user!.id,
    actorRole: req.user!.role,
    action: 'SUPPLYBRIDGE_OFFER_CREATED',
    entityType: 'supply_offer',
    entityId: offerId,
    details: parsed.data,
  });

  res.status(201).json({ offerId });
});

organisationsRouter.post('/volunteers', requireAuth, (req, res) => {
  const schema = z.object({
    fullName: z.string().min(2),
    skills: z.string().min(2),
    certificationLevel: z.string().default('basic_relief'),
    regionName: z.string().min(2),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid volunteer registration', details: parsed.error.flatten() });
    return;
  }
  const db = getDb();
  const id = uuidv4();
  db.prepare(`
    INSERT INTO volunteers (id, profile_id, organisation_id, full_name, skills, certification_level, availability_status, region_name)
    VALUES (?, ?, ?, ?, ?, ?, 'available', ?)
  `).run(
    id,
    req.user!.id,
    req.user!.organisationIds[0] ?? null,
    parsed.data.fullName,
    parsed.data.skills,
    parsed.data.certificationLevel,
    parsed.data.regionName
  );
  res.status(201).json({ volunteerId: id });
});

organisationsRouter.post('/volunteer-tasks/:id/assign', requireAuth, requireRoles('emergency_admin', 'relief_coordinator'), (req, res) => {
  const volunteerId = z.string().uuid().safeParse(req.body?.volunteerId);
  if (!volunteerId.success) {
    res.status(400).json({ error: 'Valid volunteerId required' });
    return;
  }
  const db = getDb();
  const task = db.prepare(`SELECT * FROM volunteer_tasks WHERE id = ?`).get(String(req.params.id)) as
    | { id: string; required_skill: string; title: string }
    | undefined;
  const vol = db.prepare(`SELECT * FROM volunteers WHERE id = ?`).get(volunteerId.data) as
    | { id: string; skills: string; full_name: string }
    | undefined;

  if (!task || !vol) {
    res.status(404).json({ error: 'Task or volunteer not found' });
    return;
  }

  // Enforce training/skill suitability check
  const volSkills = vol.skills.toLowerCase();
  if (!volSkills.includes(task.required_skill.toLowerCase()) && !volSkills.includes('multilingual') && !volSkills.includes('all')) {
    res.status(400).json({
      error: `Volunteer ${vol.full_name} lacks required certified skill (${task.required_skill}) for safe task assignment.`,
    });
    return;
  }

  db.prepare(`UPDATE volunteer_tasks SET volunteer_id = ?, status = 'assigned', approved_by = ?, updated_at = datetime('now') WHERE id = ?`).run(
    vol.id,
    req.user!.id,
    task.id
  );
  db.prepare(`UPDATE volunteers SET availability_status = 'assigned', updated_at = datetime('now') WHERE id = ?`).run(vol.id);

  writeAuditLog({
    actorProfileId: req.user!.id,
    actorRole: req.user!.role,
    action: 'VOLUNTEER_TASK_ASSIGNED',
    entityType: 'volunteer_task',
    entityId: task.id,
    details: { volunteerId: vol.id, volunteerName: vol.full_name, requiredSkill: task.required_skill },
  });

  res.json({ assigned: true, taskId: task.id, volunteerName: vol.full_name });
});

organisationsRouter.post('/volunteer-tasks/:id/complete', requireAuth, requireRoles('emergency_admin', 'relief_coordinator', 'volunteer'), (req, res) => {
  const db = getDb();
  const notes = typeof req.body?.completionNotes === 'string' ? req.body.completionNotes : 'Field task verified complete.';
  const task = db.prepare(`SELECT * FROM volunteer_tasks WHERE id = ?`).get(String(req.params.id)) as
    | { id: string; volunteer_id: string | null }
    | undefined;
  if (!task) {
    res.status(404).json({ error: 'Volunteer task not found' });
    return;
  }

  db.prepare(`UPDATE volunteer_tasks SET status = 'completed', completion_notes = ?, updated_at = datetime('now') WHERE id = ?`).run(
    notes,
    task.id
  );
  if (task.volunteer_id) {
    db.prepare(`UPDATE volunteers SET availability_status = 'available', updated_at = datetime('now') WHERE id = ?`).run(task.volunteer_id);
  }

  res.json({ completed: true, taskId: task.id });
});
