import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getDb } from '../db/database.js';

export type UserRole =
  | 'emergency_admin'
  | 'relief_coordinator'
  | 'warehouse_manager'
  | 'driver'
  | 'ngo_supplier'
  | 'volunteer'
  | 'public_requester';

export interface AuthUser {
  id: string;
  sessionId: string;
  email: string;
  fullName: string;
  role: UserRole;
  preferredLanguage: 'en' | 'te' | 'hi';
  organisationIds: string[];
  isDemo: boolean;
  expiresAt: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signAuthToken(user: AuthUser, expiresIn: SignOptions['expiresIn'] = '12h'): string {
  return jwt.sign(user, env.jwtSecret, { expiresIn });
}

export function verifyAuthToken(token: string): AuthUser | null {
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as AuthUser;
    if (!decoded?.sessionId || !decoded?.id) return null;

    // Validate against active non-revoked, non-expired session in DB
    const db = getDb();
    const sess = db
      .prepare(`
        SELECT s.id, s.role, s.is_demo, s.expires_at, s.revoked_at, p.is_active
        FROM user_sessions s
        JOIN profiles p ON p.id = s.profile_id
        WHERE s.id = ? AND s.profile_id = ?
      `)
      .get(decoded.sessionId, decoded.id) as
      | {
          id: string;
          role: UserRole;
          is_demo: number;
          expires_at: string;
          revoked_at: string | null;
          is_active: number;
        }
      | undefined;

    if (!sess || sess.revoked_at || sess.is_active !== 1) {
      return null;
    }
    if (new Date(sess.expires_at).getTime() <= Date.now()) {
      return null;
    }

    return {
      ...decoded,
      role: sess.role,
      isDemo: Boolean(sess.is_demo),
      expiresAt: sess.expires_at,
    };
  } catch {
    return null;
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const user = verifyAuthToken(token);
  if (!user) {
    res.status(401).json({ error: 'Session invalid, expired, or logged out' });
    return;
  }
  req.user = user;
  next();
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  if (token) {
    const user = verifyAuthToken(token);
    if (user) req.user = user;
  }
  next();
}

export function requireRoles(...allowed: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowed.includes(req.user.role)) {
      res.status(403).json({
        error: 'Insufficient role permissions for this operation',
        requiredRoles: allowed,
        currentRole: req.user.role,
      });
      return;
    }
    next();
  };
}

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please slow down.' },
});

export const authRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please wait.' },
});

export function maskContactValue(value?: string | null): string | null {
  if (!value) return null;
  if (value.includes('@')) {
    const [local, domain] = value.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
  }
  if (value.length >= 6) {
    return `${value.slice(0, 3)}****${value.slice(-2)}`;
  }
  return '***';
}
