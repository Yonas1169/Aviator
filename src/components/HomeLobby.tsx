import React from 'react';
import { Play, Wallet } from 'lucide-react';
import type { RoundRecord, UserProfile } from '../types';
import { CbeBankLogo, TelebirrLogo } from './PaymentLogos';
import { getMultiplierTierColor } from './RoundHistoryBar';

interface HomeLobbyProps {
  user: UserProfile | null;
  recentRounds: RoundRecord[];
  onLaunchGame: () => void;
  onOpenDeposit: () => void;
}

const AVIATOR_TILE_IMAGE = '/assets/aistudio/Red_Aviator_Plane_Game_Tile_22e21ea7.png';

export const HomeLobby: React.FC<HomeLobbyProps> = ({
  user,
  recentRounds,
  onLaunchGame,
  onOpenDeposit,
}) => {
  const previewRounds = recentRounds.slice(0, 10);

  return (
    <section className="max-w-[1440px] mx-auto px-4 lg:px-6 py-4 sm:py-8 space-y-6 sm:space-y-8">
      {/* Main Lobby Grid: Aviator Launch Tile + Player Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
        {/* Featured Aviator Launch Card Button (exact Spribe tile style) */}
        <div className="lg:col-span-5 flex justify-center lg:justify-start">
          <button
            type="button"
            onClick={onLaunchGame}
            className="group relative w-full max-w-[260px] sm:max-w-[300px] rounded-2xl overflow-hidden bg-white border border-slate-200 hover:border-[#E50914] active:scale-[0.99] shadow-lg hover:shadow-xl transition-all duration-200 hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-[#E50914] cursor-pointer text-left"
          >
            <div className="relative aspect-[2/3] w-full bg-[#B80710] overflow-hidden">
              <img
                src={AVIATOR_TILE_IMAGE}
                alt="Spribe Aviator Crash Game"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
              />
              {/* Hover Play Scrim on Desktop */}
              <div className="hidden sm:flex absolute inset-0 bg-black/0 group-hover:bg-black/35 transition-colors items-center justify-center">
                <span className="opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#E50914] text-white text-sm font-bold shadow-xl">
                  <Play className="w-4 h-4 fill-current" />
                  Play Aviator
                </span>
              </div>
            </div>
            <div className="px-4 py-3 bg-white flex items-center justify-between border-t border-slate-200 min-h-[56px]">
              <div>
                <div className="font-display text-lg font-extrabold text-slate-900 tracking-tight leading-none">
                  Aviator
                </div>
                <div className="text-xs text-slate-500 mt-1">Spribe · Provably Fair</div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#16A34A] group-hover:bg-[#15803D] text-white text-xs font-bold transition-colors shadow-xs">
                <Play className="w-3.5 h-3.5 fill-current" />
                Play
              </span>
            </div>
          </button>
        </div>

        {/* Direct Shortcuts */}
        <div className="lg:col-span-7 space-y-4 sm:space-y-6">
          <p className="text-xs sm:text-base text-slate-600 leading-relaxed max-w-2xl mx-auto lg:mx-0 text-center lg:text-left">
            Tap the <strong className="text-slate-900">Aviator</strong> card to enter the live flight stage, or fund your Telebirr &amp; CBE wallet below.
          </p>

          {/* Deposit Action Card */}
          <button
            type="button"
            onClick={onOpenDeposit}
            className="w-full min-h-[48px] p-4 sm:p-5 rounded-2xl bg-white hover:bg-slate-50/80 active:scale-[0.99] border border-slate-200 hover:border-emerald-500/60 shadow-xs hover:shadow-md text-left transition-all cursor-pointer space-y-2.5 sm:space-y-3"
          >
            <div className="flex items-center justify-between">
              <Wallet className="w-5 h-5 text-emerald-600" />
              <span className="font-mono text-xs font-bold text-emerald-700 tabular-nums">
                {(user?.balance ?? 0).toFixed(2)} ETB
              </span>
            </div>
            <div>
              <div className="font-display text-base font-bold text-slate-900">
                Deposit via telebirr & CBE
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Transfer ETB and upload your confirmation screenshot for admin approval.
              </p>
            </div>
            <div className="flex items-center gap-4 pt-1">
              <TelebirrLogo compact />
              <CbeBankLogo compact />
            </div>
          </button>

          {/* Recent Crash Multipliers Snapshot */}
          <div className="bg-white border border-slate-200 shadow-xs rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">Recent Completed Rounds</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {previewRounds.length === 0 ? (
                <span className="text-xs text-slate-500">Connecting to live round feed...</span>
              ) : (
                previewRounds.map((r) => (
                  <span
                    key={r.round_number}
                    className={`px-2.5 py-1 rounded-md border text-xs font-mono font-bold tabular-nums ${getMultiplierTierColor(
                      r.crash_multiplier
                    )}`}
                  >
                    {r.crash_multiplier.toFixed(2)}x
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
