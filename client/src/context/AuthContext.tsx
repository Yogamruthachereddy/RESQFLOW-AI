import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken } from '../lib/api';

export type UserRole =
  | 'emergency_admin'
  | 'relief_coordinator'
  | 'warehouse_manager'
  | 'driver'
  | 'ngo_supplier'
  | 'volunteer'
  | 'public_requester';

export type ApprovedDemoRole =
  | 'emergency_admin'
  | 'relief_coordinator'
  | 'warehouse_manager'
  | 'driver'
  | 'ngo_supplier'
  | 'volunteer';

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

export interface DemoRoleMeta {
  role: ApprovedDemoRole;
  label: string;
  description: string;
  sampleOrg: string;
}

export interface OtpRequestResult {
  sent: boolean;
  email: string;
  provider: string;
  expiresInSeconds: number;
  devEmailPreview?: {
    code: string;
    notice: string;
  };
}

interface AuthContextValue {
  user: AuthUser | null;
  demoRoles: DemoRoleMeta[];
  loading: boolean;
  requestOtp: (payload: {
    email: string;
    mode: 'login' | 'register';
    fullName?: string;
    role?: 'public_requester' | 'volunteer' | 'ngo_supplier';
    preferredLanguage?: 'en' | 'te' | 'hi';
  }) => Promise<OtpRequestResult>;
  verifyOtp: (email: string, otp: string) => Promise<void>;
  enterDemoMode: (role: ApprovedDemoRole) => Promise<void>;
  logout: () => Promise<void>;
  hasRole: (...roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const ROLE_LABELS: Record<UserRole, string> = {
  emergency_admin: 'Emergency Administrator',
  relief_coordinator: 'Relief Coordinator',
  warehouse_manager: 'Warehouse Manager',
  driver: 'Driver',
  ngo_supplier: 'NGO / Supplier',
  volunteer: 'Volunteer',
  public_requester: 'Public Requester',
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [demoRoles, setDemoRoles] = useState<DemoRoleMeta[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const res = await apiFetch<{ roles: DemoRoleMeta[] }>('/api/auth/demo-roles', { skipAuth: true });
        if (active) setDemoRoles(res.roles);
      } catch {
        // ignore offline fetch
      }

      const token = getStoredToken();
      if (token) {
        try {
          const me = await apiFetch<{ user: AuthUser }>('/api/auth/me');
          if (active) setUser(me.user);
        } catch {
          setStoredToken(null);
        }
      }
      if (active) setLoading(false);
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  async function requestOtp(payload: {
    email: string;
    mode: 'login' | 'register';
    fullName?: string;
    role?: 'public_requester' | 'volunteer' | 'ngo_supplier';
    preferredLanguage?: 'en' | 'te' | 'hi';
  }) {
    return apiFetch<OtpRequestResult>('/api/auth/otp/request', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify(payload),
    });
  }

  async function verifyOtp(email: string, otp: string) {
    const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/otp/verify', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ email, otp }),
    });
    setStoredToken(res.token);
    setUser(res.user);
  }

  async function enterDemoMode(role: ApprovedDemoRole) {
    const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/demo-session', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ role }),
    });
    setStoredToken(res.token);
    setUser(res.user);
  }

  async function logout() {
    try {
      if (getStoredToken()) {
        await apiFetch('/api/auth/logout', { method: 'POST' });
      }
    } catch {
      // ignore if token already expired
    } finally {
      setStoredToken(null);
      setUser(null);
    }
  }

  function hasRole(...roles: UserRole[]) {
    return Boolean(user && roles.includes(user.role));
  }

  return (
    <AuthContext.Provider
      value={{ user, demoRoles, loading, requestOtp, verifyOtp, enterDemoMode, logout, hasRole }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
