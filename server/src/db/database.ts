import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.js';
import { createSchema } from './schema.js';

let dbInstance: DatabaseSync | null = null;

export function getDb(customPath?: string): DatabaseSync {
  if (dbInstance) return dbInstance;
  const targetPath = customPath ?? env.sqliteDbPath;
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }
  const db = new DatabaseSync(targetPath);
  createSchema(db);
  dbInstance = db;
  return db;
}

export function resetDbInstanceForTesting(newPath = ':memory:'): DatabaseSync {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors during test reset
    }
    dbInstance = null;
  }
  return getDb(newPath);
}

export function runInTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback failure
    }
    throw err;
  }
}

export function writeAuditLog(params: {
  actorProfileId?: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown>;
}): string {
  const db = getDb();
  const id = uuidv4();
  db.prepare(
    `INSERT INTO audit_logs (id, actor_profile_id, actor_role, action, entity_type, entity_id, details)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.actorProfileId ?? null,
    params.actorRole,
    params.action,
    params.entityType,
    params.entityId,
    JSON.stringify(params.details ?? {})
  );
  return id;
}
