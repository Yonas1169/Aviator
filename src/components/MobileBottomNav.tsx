import React from 'react';
import { Home, Plane, ShieldCheck, Wallet } from 'lucide-react';
import type { UserProfile } from '../types';
import type { AppView } from './TopBar';

interface MobileBottomNavProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  user: UserProfile | null;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeView,
  onNavigate,
  user,
}) => {
  const items: Array<{
    id: AppView;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'home', label: 'Home', Icon: Home },
    { id: 'arena', label: 'Aviator', Icon: Plane },
    { id: 'deposit', label: 'Deposit', Icon: Wallet },
    ...(user?.role === 'admin'
      ? [{ id: 'admin' as const, label: 'Admin', Icon: ShieldCheck }]
      : []),
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-2px_10px_rgba(15,23,42,0.04)]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div
        className="grid h-14 items-center"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map(({ id, label, Icon }) => {
          const isActive = activeView === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                isActive ? 'text-[#E50914]' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-semibold tracking-tight leading-none">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
