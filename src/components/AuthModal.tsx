import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Phone, User, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types';
import { AviatorWordmark } from './PaymentLogos';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, user: UserProfile) => void;
  onToast: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  onClose,
  onAuthenticated,
  onToast,
}) => {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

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
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Authentication failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <AviatorWordmark className="text-2xl" />
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            aria-label="Close sign in dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl border border-slate-200/80">
          <button
            type="button"
            onClick={() => setTab('login')}
            className={`min-h-[40px] py-2 text-xs font-bold rounded-lg cursor-pointer transition-all ${
              tab === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setTab('register')}
            className={`min-h-[40px] py-2 text-xs font-bold rounded-lg cursor-pointer transition-all ${
              tab === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {tab === 'register' && (
            <div className="space-y-1">
              <label htmlFor="modal-fullname" className="block text-xs font-semibold text-slate-700">
                Full Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="modal-fullname"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Abebe Bikila"
                  className="w-full min-h-[44px] bg-white border border-slate-300 rounded-xl pl-10 pr-3.5 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E50914] focus:ring-2 focus:ring-[#E50914]/15"
                />
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="modal-phone" className="block text-xs font-semibold text-slate-700">
              Phone Number
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="modal-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0911 22 33 44"
                className="w-full min-h-[44px] bg-white border border-slate-300 rounded-xl pl-10 pr-3.5 py-2.5 font-mono text-base sm:text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-[#E50914] focus:ring-2 focus:ring-[#E50914]/15"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="modal-password" className="block text-xs font-semibold text-slate-700">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="modal-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full min-h-[44px] bg-white border border-slate-300 rounded-xl pl-10 pr-11 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E50914] focus:ring-2 focus:ring-[#E50914]/15"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {tab === 'register' && (
            <p className="text-[11px] text-slate-500">
              Your player username is generated automatically upon registration.
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#E50914] hover:bg-[#C90812] disabled:opacity-50 text-white text-sm font-bold cursor-pointer transition-colors"
          >
            {busy ? 'Authenticating...' : tab === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
};
