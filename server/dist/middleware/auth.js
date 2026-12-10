import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getDb } from '../db/database.js';
export function signAuthToken(user, expiresIn = '12h') {
    return jwt.sign(user, env.jwtSecret, { expiresIn });
}
export function verifyAuthToken(token) {
    try {
        const decoded = jwt.verify(token, env.jwtSecret);
        if (!decoded?.sessionId || !decoded?.id)
            return null;
        // Validate against active non-revoked, non-expired session in DB
        const db = getDb();
        const sess = db
            .prepare(`
        SELECT s.id, s.role, s.is_demo, s.expires_at, s.revoked_at, p.is_active
        FROM user_sessions s
        JOIN profiles p ON p.id = s.profile_id
        WHERE s.id = ? AND s.profile_id = ?
      `)
            .get(decoded.sessionId, decoded.id);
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
    }
    catch {
        return null;
    }
}
export function requireAuth(req, res, next) {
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
export function optionalAuth(req, _res, next) {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (token) {
        const user = verifyAuthToken(token);
        if (user)
            req.user = user;
    }
    next();
}
export function requireRoles(...allowed) {
    return (req, res, next) => {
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
export function maskContactValue(value) {
    if (!value)
        return null;
    if (value.includes('@')) {
        const [local, domain] = value.split('@');
        return `${local.slice(0, 2)}***@${domain}`;
    }
    if (value.length >= 6) {
        return `${value.slice(0, 3)}****${value.slice(-2)}`;
    }
    return '***';
}
