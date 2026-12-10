import { Router } from 'express';
import { z } from 'zod';
import { authRateLimiter, requireAuth } from '../middleware/auth.js';
import { APPROVED_DEMO_ROLES, createDemoSessionForRole, DEMO_ROLE_META, REAL_REGISTER_ROLES, requestEmailOtp, revokeUserSession, verifyEmailOtp, } from '../services/otpAuthService.js';
export const authRouter = Router();
// Public metadata listing ONLY the 6 approved judge demo roles (zero passwords or private user info)
authRouter.get('/demo-roles', (_req, res) => {
    res.json({
        roles: APPROVED_DEMO_ROLES.map((role) => ({
            role,
            ...DEMO_ROLE_META[role],
        })),
    });
});
// One-click Judge Demo Session creation (validated strictly against APPROVED_DEMO_ROLES allowlist)
authRouter.post('/demo-session', authRateLimiter, (req, res) => {
    const schema = z.object({
        role: z.enum(APPROVED_DEMO_ROLES),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            error: 'Invalid demo role. Only approved demo roles are permitted.',
            allowedRoles: APPROVED_DEMO_ROLES,
        });
        return;
    }
    try {
        const sessionData = createDemoSessionForRole(parsed.data.role);
        res.status(201).json(sessionData);
    }
    catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to start demo session' });
    }
});
// Passwordless Email OTP — Request verification code
authRouter.post('/otp/request', authRateLimiter, async (req, res) => {
    const schema = z.object({
        email: z.string().email(),
        mode: z.enum(['login', 'register']).default('login'),
        fullName: z.string().min(2).max(100).optional(),
        role: z.enum(REAL_REGISTER_ROLES).optional(),
        preferredLanguage: z.enum(['en', 'te', 'hi']).default('en'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Valid email and request parameters required', details: parsed.error.flatten() });
        return;
    }
    try {
        const result = await requestEmailOtp(parsed.data);
        res.json(result);
    }
    catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to send OTP' });
    }
});
// Passwordless Email OTP — Verify code and issue authenticated session
authRouter.post('/otp/verify', authRateLimiter, async (req, res) => {
    const schema = z.object({
        email: z.string().email(),
        otp: z.string().regex(/^\d{6}$/, 'Verification code must be 6 digits'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Valid email and 6-digit verification code required', details: parsed.error.flatten() });
        return;
    }
    try {
        const sessionData = await verifyEmailOtp(parsed.data);
        res.json(sessionData);
    }
    catch (err) {
        res.status(401).json({ error: err instanceof Error ? err.message : 'Verification failed' });
    }
});
// Revoke active session cleanly on logout
authRouter.post('/logout', requireAuth, (req, res) => {
    revokeUserSession(req.user.sessionId, req.user.id, req.user.role);
    res.json({ loggedOut: true });
});
authRouter.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
});
