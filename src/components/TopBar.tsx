import React from 'react';
import { LogOut } from 'lucide-react';
import { AviatorWordmark } from './PaymentLogos';
import type { UserProfile } from '../types';

export type AppView = 'home' | 'arena' | 'deposit' | 'admin';

interface TopBarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  user: UserProfile | null;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onNavigate,
  user,
  onOpenAuth,
  onLogout,
}) => {
  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'arena', label: 'Aviator' },
    { id: 'deposit', label: 'Deposit ETB' },
    ...(user?.role === 'admin' ? [{ id: 'admin' as const, label: 'Admin Console' }] : []),
  ];

  return (
    <header className="sticky top-0 z-40 w-full bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-3.5 sm:px-4 lg:px-6 h-13 sm:h-14 flex items-center justify-between gap-3 md:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="text-left focus-visible:outline-2 focus-visible:outline-[#E50914] whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] flex items-center"
        >
          <AviatorWordmark className="text-xl sm:text-2xl" />
        </button>

        {/* Zone 2: Desktop single-line text navigation links (hidden on mobile where BottomNav serves thumb zone) */}
        <nav className="hidden md:flex items-center gap-6 overflow-x-auto no-scrollbar">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-4 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#E50914]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single unified account / balance / sign out action */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {user ? (
            <div className="flex items-center gap-2 sm:gap-3">
              {user.role === 'user' && (
                <button
                  type="button"
                  onClick={() => onNavigate('deposit')}
                  className="min-h-[40px] flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-emerald-500/50 hover:bg-emerald-50/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span className="font-mono text-xs sm:text-sm font-bold text-emerald-700 tabular-nums">
                    {user.balance.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{' '}
                    ETB
                  </span>
                  <span className="text-[11px] sm:text-xs font-semibold text-white bg-emerald-600 px-1.5 sm:px-2 py-0.5 rounded">
                    +
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onLogout}
                className="min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5"
                title={`Signed in as ${user.email}`}
                aria-label="Sign Out"
              >
                <span className="hidden sm:inline">
                  {user.role === 'admin' ? 'Admin' : user.username} · Sign Out
                </span>
                <LogOut className="w-4 h-4 sm:hidden" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#E50914] hover:bg-[#C90812] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
