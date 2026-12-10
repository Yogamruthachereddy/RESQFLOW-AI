import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.js';
import { getDb, writeAuditLog } from '../db/database.js';
import { signAuthToken, type AuthUser, type UserRole } from '../middleware/auth.js';

export const APPROVED_DEMO_ROLES = [
  'emergency_admin',
  'relief_coordinator',
  'warehouse_manager',
  'driver',
  'ngo_supplier',
  'volunteer',
] as const;

export type ApprovedDemoRole = (typeof APPROVED_DEMO_ROLES)[number];

export const REAL_REGISTER_ROLES = ['public_requester', 'volunteer', 'ngo_supplier'] as const;

export const DEMO_ROLE_META: Record<
  ApprovedDemoRole,
  { label: string; description: string; sampleOrg: string }
> = {
  emergency_admin: {
    label: 'Emergency Administrator',
    description: 'Full operational oversight, incident escalation, human approvals & ReliefTwin simulations.',
    sampleOrg: 'Blue Horizon State Relief Authority',
  },
  relief_coordinator: {
    label: 'Relief Coordinator',
    description: 'Triage requests, review FairShare scores, approve stock reservations & dispatch vehicles.',
    sampleOrg: 'Blue Horizon State Relief Authority',
  },
  warehouse_manager: {
    label: 'Warehouse Manager',
    description: 'Manage depot inventory, register supply batches, monitor shortages & scan QR Proof of Relief.',
    sampleOrg: 'Central Basin Command Depot',
  },
  driver: {
    label: 'Driver',
    description: 'View assigned deliveries, update transit progress, report road closures & confirm deliveries.',
    sampleOrg: 'DeltaSwift Logistics Cooperative',
  },
  ngo_supplier: {
    label: 'NGO / Supplier',
    description: 'Share surplus supplies via SupplyBridge, respond to shortages & register incoming stock.',
    sampleOrg: 'MercyBridge Humanitarian NGO',
  },
  volunteer: {
    label: 'Volunteer',
    description: 'Manage availability, execute skill-authorized field tasks & report local camp needs.',
    sampleOrg: 'SevaShakti Volunteer Corps',
  },
};

function hashOtp(email: string, otp: string): string {
  return crypto
    .createHmac('sha256', env.jwtSecret)
    .update(`${email.toLowerCase()}:${otp}`)
    .digest('hex');
}

function getUserOrgIds(profileId: string): string[] {
  const db = getDb();
  const rows = db
    .prepare(`SELECT organisation_id FROM organisation_members WHERE profile_id = ?`)
    .all(profileId) as Array<{ organisation_id: string }>;
  return rows.map((r) => r.organisation_id);
}

function isSupabaseConfigured(): boolean {
  return (
    env.dbProvider === 'supabase' &&
    Boolean(env.supabaseUrl) &&
    !env.supabaseUrl.includes('your-project') &&
    Boolean(env.supabaseAnonKey)
  );
}

export function createUserSession(params: {
  profileId: string;
  email: string;
  fullName: string;
  role: UserRole;
  preferredLanguage: 'en' | 'te' | 'hi';
  isDemo: boolean;
  ttlHours?: number;
}) {
  const db = getDb();
  const sessionId = uuidv4();
  const ttlMs = (params.ttlHours ?? (params.isDemo ? 2 : 12)) * 3600 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();

  db.prepare(`
    INSERT INTO user_sessions (id, profile_id, role, is_demo, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(sessionId, params.profileId, params.role, params.isDemo ? 1 : 0, expiresAt);

  const user: AuthUser = {
    id: params.profileId,
    sessionId,
    email: params.email,
    fullName: params.fullName,
    role: params.role,
    preferredLanguage: params.preferredLanguage,
    organisationIds: getUserOrgIds(params.profileId),
    isDemo: params.isDemo,
    expiresAt,
  };

  const token = signAuthToken(user, `${params.ttlHours ?? (params.isDemo ? 2 : 12)}h`);
  return { token, user, session: { sessionId, expiresAt, isDemo: params.isDemo } };
}

export function revokeUserSession(sessionId: string, actorId: string, actorRole: string): void {
  const db = getDb();
  db.prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE id = ? AND revoked_at IS NULL`).run(
    sessionId
  );
  writeAuditLog({
    actorProfileId: actorId,
    actorRole,
    action: 'USER_LOGOUT_SESSION_REVOKED',
    entityType: 'user_session',
    entityId: sessionId,
  });
}

export function createDemoSessionForRole(role: ApprovedDemoRole) {
  if (!APPROVED_DEMO_ROLES.includes(role)) {
    throw new Error('Role is not in the approved demo role allowlist');
  }

  const db = getDb();
  const profile = db
    .prepare(`SELECT * FROM profiles WHERE role = ? AND is_demo = 1 AND is_active = 1 LIMIT 1`)
    .get(role) as
    | {
        id: string;
        email: string;
        full_name: string;
        role: UserRole;
        preferred_language: 'en' | 'te' | 'hi';
      }
    | undefined;

  if (!profile) {
    throw new Error(`Seeded demo account for role "${role}" not found`);
  }

  const sessionData = createUserSession({
    profileId: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    role: profile.role,
    preferredLanguage: profile.preferred_language,
    isDemo: true,
    ttlHours: 2,
  });

  writeAuditLog({
    actorProfileId: profile.id,
    actorRole: profile.role,
    action: 'DEMO_SESSION_STARTED',
    entityType: 'user_session',
    entityId: sessionData.session.sessionId,
    details: { isDemo: true, expiresAt: sessionData.session.expiresAt },
  });

  return sessionData;
}

export async function requestEmailOtp(params: {
  email: string;
  mode: 'login' | 'register';
  fullName?: string;
  role?: 'public_requester' | 'volunteer' | 'ngo_supplier';
  preferredLanguage?: 'en' | 'te' | 'hi';
}) {
  const db = getDb();
  const normalizedEmail = params.email.trim().toLowerCase();

  const existing = db
    .prepare(`SELECT id, is_demo, is_active FROM profiles WHERE email = ?`)
    .get(normalizedEmail) as { id: string; is_demo: number; is_active: number } | undefined;

  if (existing?.is_demo === 1) {
    throw new Error('Demo accounts cannot authenticate via Email OTP. Use Enter Demo Mode instead.');
  }
  if (params.mode === 'login' && !existing) {
    throw new Error('No registered account found for this email. Switch to Register with Email OTP.');
  }
  if (params.mode === 'register' && existing) {
    throw new Error('An account with this email already exists. Use Sign In with Email OTP.');
  }
  if (existing && existing.is_active !== 1) {
    throw new Error('Account is inactive.');
  }

  if (isSupabaseConfigured()) {
    const res = await fetch(`${env.supabaseUrl}/auth/v1/otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.supabaseAnonKey,
      },
      body: JSON.stringify({
        email: normalizedEmail,
        create_user: params.mode === 'register',
      }),
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Supabase Auth OTP failed: ${errBody}`);
    }
    return {
      sent: true,
      email: normalizedEmail,
      provider: 'supabase_auth',
      expiresInSeconds: 600,
    };
  }

  // Invalidate any prior unconsumed OTPs for this email
  db.prepare(`UPDATE email_otps SET consumed_at = datetime('now') WHERE email = ? AND consumed_at IS NULL`).run(
    normalizedEmail
  );

  const otpCode = String(crypto.randomInt(100000, 1000000));
  const otpHash = hashOtp(normalizedEmail, otpCode);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const safeRole = params.role && REAL_REGISTER_ROLES.includes(params.role) ? params.role : 'public_requester';

  db.prepare(`
    INSERT INTO email_otps (id, email, otp_hash, purpose, pending_name, pending_role, pending_language, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    uuidv4(),
    normalizedEmail,
    otpHash,
    params.mode,
    params.mode === 'register' ? (params.fullName?.trim() || normalizedEmail.split('@')[0]) : null,
    params.mode === 'register' ? safeRole : null,
    params.preferredLanguage ?? 'en',
    expiresAt
  );

  writeAuditLog({
    actorRole: 'anonymous',
    action: 'EMAIL_OTP_REQUESTED',
    entityType: 'email_otp',
    entityId: normalizedEmail,
    details: { mode: params.mode, provider: 'local_otp' },
  });

  // Return local evaluation preview ONLY in non-production when no external mail server is configured
  const showDevPreview = env.nodeEnv !== 'production' && env.notificationProvider === 'demo';
  if (showDevPreview) {
    console.log(`[RESQFLOW Email OTP] To: ${normalizedEmail} | Code: ${otpCode} (valid 10m)`);
  }

  return {
    sent: true,
    email: normalizedEmail,
    provider: 'local_otp',
    expiresInSeconds: 600,
    ...(showDevPreview
      ? {
          devEmailPreview: {
            code: otpCode,
            notice: 'Local dev email inbox preview (no SMTP server configured).',
          },
        }
      : {}),
  };
}

export async function verifyEmailOtp(params: { email: string; otp: string }) {
  const db = getDb();
  const normalizedEmail = params.email.trim().toLowerCase();
  const code = params.otp.trim();

  if (isSupabaseConfigured()) {
    const res = await fetch(`${env.supabaseUrl}/auth/v1/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.supabaseAnonKey,
      },
      body: JSON.stringify({
        email: normalizedEmail,
        token: code,
        type: 'email',
      }),
    });
    if (!res.ok) {
      throw new Error('Invalid or expired verification code');
    }
  } else {
    const challenge = db
      .prepare(`
        SELECT * FROM email_otps
        WHERE email = ? AND consumed_at IS NULL
        ORDER BY created_at DESC
        LIMIT 1
      `)
      .get(normalizedEmail) as
      | {
          id: string;
          otp_hash: string;
          purpose: 'login' | 'register';
          pending_name: string | null;
          pending_role: UserRole | null;
          pending_language: 'en' | 'te' | 'hi' | null;
          attempts: number;
          max_attempts: number;
          expires_at: string;
        }
      | undefined;

    if (!challenge) {
      throw new Error('No active verification code found. Please request a new code.');
    }
    if (new Date(challenge.expires_at).getTime() <= Date.now()) {
      throw new Error('Verification code has expired. Please request a new code.');
    }
    if (challenge.attempts >= challenge.max_attempts) {
      throw new Error('Too many invalid verification attempts. Please request a new code.');
    }

    const expectedBuf = Buffer.from(challenge.otp_hash, 'hex');
    const actualBuf = Buffer.from(hashOtp(normalizedEmail, code), 'hex');
    const matches = expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!matches) {
      db.prepare(`UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?`).run(challenge.id);
      throw new Error('Invalid verification code.');
    }

    db.prepare(`UPDATE email_otps SET consumed_at = datetime('now') WHERE id = ?`).run(challenge.id);

    // Provision real user profile on first OTP registration
    const existing = db.prepare(`SELECT id FROM profiles WHERE email = ?`).get(normalizedEmail) as { id: string } | undefined;
    if (!existing && challenge.purpose === 'register') {
      const safeRole: UserRole =
        challenge.pending_role && REAL_REGISTER_ROLES.includes(challenge.pending_role as (typeof REAL_REGISTER_ROLES)[number])
          ? challenge.pending_role
          : 'public_requester';

      db.prepare(`
        INSERT INTO profiles (id, email, full_name, role, preferred_language, is_demo)
        VALUES (?, ?, ?, ?, ?, 0)
      `).run(
        uuidv4(),
        normalizedEmail,
        challenge.pending_name ?? normalizedEmail.split('@')[0],
        safeRole,
        challenge.pending_language ?? 'en'
      );
    }
  }

  const profile = db
    .prepare(`SELECT * FROM profiles WHERE email = ? AND is_demo = 0 AND is_active = 1`)
    .get(normalizedEmail) as
    | {
        id: string;
        email: string;
        full_name: string;
        role: UserRole;
        preferred_language: 'en' | 'te' | 'hi';
      }
    | undefined;

  if (!profile) {
    throw new Error('Verified email does not match an active real-user profile.');
  }

  const sessionData = createUserSession({
    profileId: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    role: profile.role,
    preferredLanguage: profile.preferred_language,
    isDemo: false,
    ttlHours: 12,
  });

  writeAuditLog({
    actorProfileId: profile.id,
    actorRole: profile.role,
    action: 'REAL_USER_OTP_LOGIN',
    entityType: 'user_session',
    entityId: sessionData.session.sessionId,
    details: { isDemo: false, expiresAt: sessionData.session.expiresAt },
  });

  return sessionData;
}
