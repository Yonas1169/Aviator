import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { BetRecord, UserProfile } from '../types';

interface LiveBetsSidebarProps {
  roundNumber: number;
  liveBets: BetRecord[];
  user: UserProfile | null;
}

export const LiveBetsSidebar: React.FC<LiveBetsSidebarProps> = ({ roundNumber, liveBets, user }) => {
  const [tab, setTab] = useState<'all' | 'my' | 'top'>('all');
  const [myBets, setMyBets] = useState<BetRecord[]>([]);
  const [topBets, setTopBets] = useState<BetRecord[]>([]);

  useEffect(() => {
    if (tab === 'my' && user && user.role === 'user') {
      apiFetch<{ bets: BetRecord[] }>('/api/game/my-bets')
        .then((res) => setMyBets(res.bets))
        .catch(() => {});
    } else if (tab === 'top') {
      apiFetch<{ bets: BetRecord[] }>('/api/game/top-bets')
        .then((res) => setTopBets(res.bets))
        .catch(() => {});
    }
  }, [tab, user, roundNumber]);

  const totalStaked = liveBets.reduce((sum, b) => sum + b.amount, 0);
  const rows = tab === 'all' ? liveBets : tab === 'my' ? myBets : topBets;

  return (
    <aside className="bg-white border border-slate-200 shadow-xs rounded-2xl flex flex-col h-[360px] lg:h-[620px] overflow-hidden">
      {/* Tab Selector */}
      <div className="p-3 border-b border-slate-200">
        <div className="grid grid-cols-3 bg-slate-100 p-1 rounded-xl border border-slate-200/80">
          {(['all', 'my', 'top'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`min-h-[38px] py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                tab === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {key === 'all' ? 'All Bets' : key === 'my' ? 'My Bets' : 'Top Wins'}
            </button>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between text-xs px-1">
          <div className="text-slate-600">
            <span className="font-semibold text-slate-900 font-mono tabular-nums">{liveBets.length}</span>{' '}
            active bets in #{roundNumber}
          </div>
          <div className="font-mono font-bold text-slate-900 tabular-nums">
            {totalStaked.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB
          </div>
        </div>
      </div>

      {/* Table Header */}
      <div className="grid grid-cols-12 gap-2 px-3.5 py-2 text-[11px] font-semibold text-slate-500 bg-slate-50 border-b border-slate-200">
        <div className="col-span-4">Player</div>
        <div className="col-span-3 text-right">Bet ETB</div>
        <div className="col-span-2 text-right">Mult</div>
        <div className="col-span-3 text-right">Win ETB</div>
      </div>

      {/* Live Bets Feed */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {rows.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 text-slate-500 text-xs">
            {tab === 'my' && !user
              ? 'Sign in to track your personal round history and cashout multipliers.'
              : tab === 'all'
              ? 'No bets placed in this round yet. Place a ticket to enter the live feed.'
              : 'No winning cashouts recorded yet.'}
          </div>
        ) : (
          rows.map((b) => {
            const isWin = b.status === 'cashed_out';
            const isMine = user && b.user_id === user.id;
            return (
              <div
                key={`${b.id}-${b.round_number}`}
                className={`grid grid-cols-12 gap-2 items-center px-3.5 py-2.5 text-xs transition-colors ${
                  isWin
                    ? 'bg-emerald-50/80'
                    : isMine
                    ? 'bg-slate-50'
                    : 'hover:bg-slate-50/70'
                }`}
              >
                <div className="col-span-4 truncate font-medium text-slate-800">
                  {b.username || `Ticket #${b.panel_index}`}
                </div>
                <div className="col-span-3 text-right font-mono text-slate-700 tabular-nums">
                  {b.amount.toFixed(0)}
                </div>
                <div className="col-span-2 text-right font-mono tabular-nums">
                  {isWin && b.cashout_multiplier ? (
                    <span className="text-violet-700 font-bold">{b.cashout_multiplier.toFixed(2)}x</span>
                  ) : b.status === 'lost' ? (
                    <span className="text-rose-600 font-medium">Bust</span>
                  ) : (
                    <span className="text-slate-400">-</span>
                  )}
                </div>
                <div className="col-span-3 text-right font-mono font-bold tabular-nums">
                  {isWin ? (
                    <span className="text-emerald-700">{b.payout.toFixed(2)}</span>
                  ) : (
                    <span className="text-slate-400">-</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
