import { CheckCircle2, KeyRound, Mail, Play, RefreshCw, ShieldCheck, UserPlus } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { type ApprovedDemoRole, useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { requestOtp, verifyOtp, enterDemoMode, demoRoles } = useAuth();
  const navigate = useNavigate();

  // Real-User Passwordless Email OTP state
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [otpStep, setOtpStep] = useState<'enter_email' | 'verify_code'>('enter_email');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [regRole, setRegRole] = useState<'public_requester' | 'volunteer' | 'ngo_supplier'>('public_requester');
  const [lang, setLang] = useState<'en' | 'te' | 'hi'>('en');
  const [otpCode, setOtpCode] = useState('');
  const [devPreviewCode, setDevPreviewCode] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [otpSuccessMsg, setOtpSuccessMsg] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpLoading, setOtpLoading] = useState(false);

  // Judge One-Click Demo Mode state
  const [selectedDemoRole, setSelectedDemoRole] = useState<ApprovedDemoRole>('emergency_admin');
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  async function handleRequestOtp(e?: React.FormEvent) {
    e?.preventDefault();
    setOtpError(null);
    setOtpSuccessMsg(null);
    setOtpLoading(true);
    try {
      const res = await requestOtp({
        email,
        mode,
        fullName: mode === 'register' ? fullName : undefined,
        role: mode === 'register' ? regRole : undefined,
        preferredLanguage: lang,
      });
      setOtpStep('verify_code');
      setResendCooldown(20);
      setDevPreviewCode(res.devEmailPreview?.code ?? null);
      setOtpSuccessMsg(`A 6-digit verification code has been sent to ${res.email}.`);
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Could not send verification code');
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setOtpError(null);
    setOtpLoading(true);
    try {
      await verifyOtp(email, otpCode);
      setOtpSuccessMsg('Verified! Launching Operations Command Center...');
      navigate('/command');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleEnterDemoMode() {
    setDemoError(null);
    setDemoLoading(true);
    try {
      await enterDemoMode(selectedDemoRole);
      navigate('/command');
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Could not start demo session');
    } finally {
      setDemoLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#080F1D] text-[#F8FAFC] flex items-center justify-center p-4">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Passwordless Email OTP Card */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-[#111F33] p-6 shadow-2xl space-y-5">
          <div className="flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-[#2563EB] to-[#22D3EE]">
                <ShieldCheck className="h-5 w-5 text-white" />
              </div>
              <div>
                <div className="font-bold text-sm text-white">RESQFLOW AI</div>
                <div className="text-[11px] text-cyan-400">Passwordless Access Portal</div>
              </div>
            </Link>
            <div className="flex rounded-lg border border-slate-700 bg-[#080F1D] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setOtpStep('enter_email');
                  setOtpError(null);
                  setOtpSuccessMsg(null);
                }}
                className={`rounded-md px-3 py-1 cursor-pointer ${mode === 'login' ? 'bg-[#2563EB] text-white' : 'text-slate-400'}`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setOtpStep('enter_email');
                  setOtpError(null);
                  setOtpSuccessMsg(null);
                }}
                className={`rounded-md px-3 py-1 cursor-pointer ${mode === 'register' ? 'bg-[#2563EB] text-white' : 'text-slate-400'}`}
              >
                Register
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-blue-500/25 bg-[#0D1728] px-3.5 py-2.5 text-xs text-slate-300 flex items-center gap-2.5">
            <Mail className="h-4 w-4 text-cyan-400 shrink-0" />
            <span>
              <strong className="text-white">Continue with Email OTP</strong> — Passwordless one-time verification code for verified real users.
            </span>
          </div>

          {otpStep === 'enter_email' ? (
            <form onSubmit={handleRequestOtp} className="space-y-3.5">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Full Name *</label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs text-slate-300 mb-1">Registered Email Address *</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="responder@organisation.org"
                  className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>

              {mode === 'register' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Account Role</label>
                    <select
                      value={regRole}
                      onChange={(e) => setRegRole(e.target.value as typeof regRole)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-sm text-white"
                    >
                      <option value="public_requester">Public Requester</option>
                      <option value="volunteer">Volunteer</option>
                      <option value="ngo_supplier">NGO / Supplier</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Language</label>
                    <select
                      value={lang}
                      onChange={(e) => setLang(e.target.value as typeof lang)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-sm text-white"
                    >
                      <option value="en">English</option>
                      <option value="te">తెలుగు (Telugu)</option>
                      <option value="hi">हिन्दी (Hindi)</option>
                    </select>
                  </div>
                </div>
              )}

              {otpError && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                  {otpError}
                </div>
              )}

              <button
                disabled={otpLoading}
                type="submit"
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] py-2.5 text-sm font-semibold text-white hover:bg-blue-600 cursor-pointer disabled:opacity-50"
              >
                {mode === 'login' ? <Mail className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                {otpLoading ? 'Sending Verification Code...' : 'Continue with Email OTP'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-3.5">
              {otpSuccessMsg && (
                <div className="rounded-lg border border-teal-500/40 bg-teal-500/10 p-2.5 text-xs text-teal-200 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{otpSuccessMsg}</span>
                </div>
              )}

              {devPreviewCode && (
                <div className="rounded-lg border border-cyan-500/35 bg-cyan-500/10 p-2.5 text-xs text-cyan-200">
                  Local Dev Email Preview (no external SMTP configured): Verification Code{' '}
                  <span className="font-mono font-bold text-white tracking-widest">{devPreviewCode}</span>
                </div>
              )}

              <div>
                <label className="block text-xs text-slate-300 mb-1">6-Digit Email Verification Code</label>
                <input
                  required
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit code"
                  className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2.5 text-center font-mono text-lg tracking-[0.4em] text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>

              {otpError && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                  {otpError}
                </div>
              )}

              <button
                disabled={otpLoading || otpCode.length !== 6}
                type="submit"
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-teal-600 py-2.5 text-sm font-semibold text-white hover:bg-teal-500 cursor-pointer disabled:opacity-50"
              >
                <KeyRound className="h-4 w-4" />
                {otpLoading ? 'Verifying Code...' : 'Verify OTP & Sign In'}
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setOtpStep('enter_email');
                    setOtpCode('');
                    setOtpError(null);
                  }}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  Change Email
                </button>
                <button
                  type="button"
                  disabled={resendCooldown > 0 || otpLoading}
                  onClick={() => handleRequestOtp()}
                  className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 disabled:text-slate-500 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Verification Code'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* One-Click Judge Demo Access */}
        <div className="lg:col-span-6 rounded-2xl border border-cyan-500/35 bg-[#0D1728] p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
                Hackathon Judge Evaluation Access
              </div>
              <h2 className="text-lg font-bold text-white mt-0.5">One-Click Demo Mode (No Password / No OTP)</h2>
              <p className="text-xs text-slate-400 mt-1">
                Select any operational role below to launch a temporary, isolated backend-authenticated demo session for
                Operation Blue Horizon. Demo sessions cannot view or modify real production user data.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {demoRoles.map((dr) => {
                const selected = selectedDemoRole === dr.role;
                return (
                  <button
                    key={dr.role}
                    type="button"
                    onClick={() => setSelectedDemoRole(dr.role)}
                    className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                      selected
                        ? 'border-cyan-400 bg-[#2563EB]/20 shadow-md shadow-cyan-500/10'
                        : 'border-slate-800 bg-[#111F33] hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-white">{dr.label}</span>
                      {selected && <CheckCircle2 className="h-3.5 w-3.5 text-cyan-300 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{dr.description}</p>
                  </button>
                );
              })}
            </div>

            {demoError && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                {demoError}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleEnterDemoMode}
            disabled={demoLoading}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#22D3EE] py-3 text-sm font-bold text-white shadow-lg shadow-cyan-500/20 hover:opacity-95 cursor-pointer disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {demoLoading ? 'Creating Temporary Demo Session...' : 'Enter Demo Mode'}
          </button>
        </div>
      </div>
    </div>
  );
}
