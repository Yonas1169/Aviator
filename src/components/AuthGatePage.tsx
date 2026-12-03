import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, Phone, ShieldCheck, User, Wallet, Zap } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types';
import { AviatorWordmark } from './PaymentLogos';

interface AuthGatePageProps {
  onAuthenticated: (token: string, user: UserProfile) => void;
  onToast: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

export const AuthGatePage: React.FC<AuthGatePageProps> = ({
  onAuthenticated,
  onToast,
}) => {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const endpoint = tab === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        tab === 'login'
          ? { phone, password }
          : { fullName, phone, password };

      const res = await apiFetch<{ token: string; user: UserProfile }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });

      onAuthenticated(res.token, res.user);
      onToast(
        tab === 'login'
          ? `Welcome back, ${res.user.username}!`
          : `Account ready! Your player username is ${res.user.username}`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Authentication failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-slate-900 flex flex-col justify-center px-4 py-6 sm:py-10 relative overflow-hidden">
      {/* Subtle architectural background accents */}
      <div
        className="pointer-events-none absolute -top-32 -right-32 w-[480px] h-[480px] rounded-full opacity-[0.06] blur-3xl"
        style={{ background: 'radial-gradient(circle, #0072CE 0%, transparent 70%)' }}
      />
      <div
        className="pointer-events-none absolute -bottom-40 -left-40 w-[520px] h-[520px] rounded-full opacity-[0.06] blur-3xl"
        style={{ background: 'radial-gradient(circle, #E50914 0%, transparent 70%)' }}
      />

      <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center relative z-10">
        {/* Mobile Compact Brand Header */}
        <div className="lg:hidden flex flex-col items-center text-center gap-1.5">
          <AviatorWordmark className="text-4xl" />
          <p className="text-xs font-medium text-slate-600">
            Provably Fair Live Crash Arena · Ethiopia
          </p>
        </div>

        {/* Left Column (Desktop Brand Overview & Trust Pillars) */}
        <div className="lg:col-span-6 order-2 lg:order-1 space-y-6">
          <div className="hidden lg:block space-y-4">
            <AviatorWordmark className="text-5xl block" />
            <h1
              className="font-display text-4xl font-extrabold text-slate-900 tracking-tight leading-[1.12]"
              style={{ textWrap: 'balance' }}
            >
              Take flight. Cash out at the peak.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-lg">
              Sign in with your phone number to enter the live Aviator arena, track real-time multiplier trends, and fund your ETB wallet seamlessly.
            </p>
          </div>

          {/* Product Highlights */}
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3">
            <div className="bg-white/90 border border-slate-200/90 rounded-xl p-3.5 flex items-start gap-3 shadow-2xs">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-900">Provably Fair Verification</div>
                <div className="text-xs text-slate-600 mt-0.5">
                  Every flight uses verifiable SHA-256 cryptographic commitments.
                </div>
              </div>
            </div>

            <div className="bg-white/90 border border-slate-200/90 rounded-xl p-3.5 flex items-start gap-3 shadow-2xs">
              <div className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
                <Zap className="w-4 h-4 text-[#E50914]" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-900">Dual Live Tickets</div>
                <div className="text-xs text-slate-600 mt-0.5">
                  Place simultaneous tickets with instant cash out and Auto Cash Out.
                </div>
              </div>
            </div>

            <div className="bg-white/90 border border-slate-200/90 rounded-xl p-3.5 flex items-start gap-3 shadow-2xs">
              <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4 text-[#0072CE]" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-900">Instant Ethiopian ETB Channels</div>
                <div className="text-xs text-slate-600 mt-0.5">
                  Fast deposits via official telebirr and Commercial Bank of Ethiopia.
                </div>
              </div>
            </div>
          </div>

          {/* Official Ethiopian Payment Logos */}
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-1">
            <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 shadow-2xs flex items-center gap-2.5">
              <img
                src="/assets/logos/telebirr.png"
                alt="telebirr"
                className="h-6 w-auto object-contain"
              />
              <span className="text-xs font-semibold text-slate-700">telebirr</span>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 shadow-2xs flex items-center gap-2.5">
              <img
                src="/assets/logos/cbe.png"
                alt="CBE Bank"
                className="h-6 w-auto object-contain"
              />
              <span className="text-xs font-semibold text-slate-700">CBE Bank</span>
            </div>
          </div>
        </div>

        {/* Right Column (Focused Auth Card) */}
        <div className="lg:col-span-6 order-1 lg:order-2">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 shadow-xl space-y-5">
            {/* Segmented Mode Switcher */}
            <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl border border-slate-200/80">
              <button
                type="button"
                onClick={() => setTab('login')}
                className={`min-h-[44px] py-2 text-xs font-bold rounded-lg cursor-pointer transition-all ${
                  tab === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setTab('register')}
                className={`min-h-[44px] py-2 text-xs font-bold rounded-lg cursor-pointer transition-all ${
                  tab === 'register'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </button>
            </div>

            <div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                {tab === 'login' ? 'Welcome back' : 'Create your account'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                {tab === 'login'
                  ? 'Enter your phone number and password to access your ETB wallet.'
                  : 'Register in seconds with your full name, phone number, and password.'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {tab === 'register' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-fullname" className="block text-xs font-semibold text-slate-700">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-fullname"
                      type="text"
                      required
                      minLength={2}
                      maxLength={60}
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Abebe Bikila"
                      className="w-full min-h-[46px] bg-white border border-slate-300 rounded-xl pl-10 pr-3.5 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E50914] focus:ring-2 focus:ring-[#E50914]/15"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-phone" className="block text-xs font-semibold text-slate-700">
                  Phone Number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-phone"
                    type="tel"
                    required
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0911 22 33 44"
                    className="w-full min-h-[46px] bg-white border border-slate-300 rounded-xl pl-10 pr-3.5 py-2.5 font-mono text-base sm:text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-[#E50914] focus:ring-2 focus:ring-[#E50914]/15"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tab === 'login' ? 'Enter your password' : 'Minimum 8 characters'}
                    className="w-full min-h-[46px] bg-white border border-slate-300 rounded-xl pl-10 pr-11 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E50914] focus:ring-2 focus:ring-[#E50914]/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {tab === 'register' && (
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Your unique player username is generated automatically by the site when you create your account.
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#E50914] hover:bg-[#C90812] active:scale-[0.99] disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-all shadow-sm"
              >
                <span>
                  {busy
                    ? 'Please wait...'
                    : tab === 'login'
                    ? 'Sign In to Aviator'
                    : 'Create Account'}
                </span>
                {!busy && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>

            <div className="pt-3 border-t border-slate-100 text-center text-xs text-slate-600">
              {tab === 'login' ? (
                <>
                  New to Aviator?{' '}
                  <button
                    type="button"
                    onClick={() => setTab('register')}
                    className="font-bold text-[#E50914] hover:underline cursor-pointer"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => setTab('login')}
                    className="font-bold text-[#E50914] hover:underline cursor-pointer"
                  >
                    Sign in instead
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
