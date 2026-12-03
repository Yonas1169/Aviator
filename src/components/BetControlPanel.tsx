import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { soundFx } from '../lib/soundFx';
import type { BetRecord, GamePhase, UserProfile } from '../types';

interface BetControlPanelProps {
  panelIndex: 1 | 2;
  phase: GamePhase;
  roundNumber: number;
  currentMultiplier: number;
  activeBet: BetRecord | undefined;
  queuedBet: BetRecord | undefined;
  user: UserProfile | null;
  onRequireAuth: () => void;
  onBalanceChange: (newBalance: number) => void;
  onBetPlaced: (bet: BetRecord, queued: boolean) => void;
  onBetCancelled: (panelIndex: 1 | 2) => void;
  onBetCashedOut: (bet: BetRecord) => void;
  onToast: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

const QUICK_STAKES = [100, 200, 500, 1000];

export const BetControlPanel: React.FC<BetControlPanelProps> = ({
  panelIndex,
  phase,
  roundNumber,
  currentMultiplier,
  activeBet,
  queuedBet,
  user,
  onRequireAuth,
  onBalanceChange,
  onBetPlaced,
  onBetCancelled,
  onBetCashedOut,
  onToast,
}) => {
  const [mode, setMode] = useState<'bet' | 'auto'>('bet');
  const [stake, setStake] = useState<string>('100');
  const [autoBet, setAutoBet] = useState(false);
  const [autoCashoutEnabled, setAutoCashoutEnabled] = useState(false);
  const [autoCashoutTarget, setAutoCashoutTarget] = useState<string>('2.00');
  const [busy, setBusy] = useState(false);

  const lastAutoRoundRef = useRef<number>(0);

  const numericStake = Math.max(10, Math.min(50000, Number(stake) || 10));

  const adjustStake = (delta: number) => {
    const next = Math.max(10, Math.min(50000, numericStake + delta));
    setStake(String(next));
  };

  const handlePlaceBet = async () => {
    if (!user || user.role !== 'user') {
      onRequireAuth();
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const autoVal =
        autoCashoutEnabled && Number(autoCashoutTarget) >= 1.01
          ? Number(Number(autoCashoutTarget).toFixed(2))
          : null;

      const res = await apiFetch<{ bet: BetRecord; newBalance: number; queued: boolean }>('/api/game/bet', {
        method: 'POST',
        body: JSON.stringify({
          panelIndex,
          amount: numericStake,
          autoCashout: autoVal,
        }),
      });
      soundFx.playBetPlaced();
      onBalanceChange(res.newBalance);
      onBetPlaced(res.bet, res.queued);
    } catch (err) {
      setAutoBet(false);
      onToast(err instanceof Error ? err.message : 'Bet failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelBet = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ newBalance: number }>('/api/game/cancel-bet', {
        method: 'POST',
        body: JSON.stringify({ panelIndex }),
      });
      onBalanceChange(res.newBalance);
      onBetCancelled(panelIndex);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Cancel failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCashout = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ bet: BetRecord; newBalance: number }>('/api/game/cashout', {
        method: 'POST',
        body: JSON.stringify({ panelIndex }),
      });
      soundFx.playCashout();
      onBalanceChange(res.newBalance);
      onBetCashedOut(res.bet);
      onToast(
        `Cashed out ${res.bet.payout.toFixed(2)} ETB at ${res.bet.cashout_multiplier?.toFixed(2)}x`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Cash out failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  // Auto-bet trigger when waiting phase begins
  useEffect(() => {
    if (
      autoBet &&
      phase === 'waiting' &&
      user &&
      user.role === 'user' &&
      !activeBet &&
      !queuedBet &&
      lastAutoRoundRef.current !== roundNumber
    ) {
      lastAutoRoundRef.current = roundNumber;
      handlePlaceBet();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoBet, phase, roundNumber, user?.id]);

  // Determine exact Spribe button state
  const isWaitingActive = phase === 'waiting' && activeBet?.status === 'active';
  const isFlyingActive = phase === 'flying' && activeBet?.status === 'active';
  const isQueued = Boolean(queuedBet);
  const cashedOutThisRound = activeBet?.status === 'cashed_out';

  const livePayout = isFlyingActive && activeBet ? (activeBet.amount * currentMultiplier).toFixed(2) : '0.00';

  return (
    <div className="bg-white border border-slate-200 shadow-xs rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3">
      {/* Top segmented switch: Bet / Auto */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200/80">
          <button
            type="button"
            onClick={() => setMode('bet')}
            className={`min-h-[36px] px-4 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
              mode === 'bet'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Bet
          </button>
          <button
            type="button"
            onClick={() => setMode('auto')}
            className={`min-h-[36px] px-4 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
              mode === 'auto'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Auto
          </button>
        </div>
        <span className="text-xs font-semibold text-slate-500">Ticket {panelIndex}</span>
      </div>

      {/* Main controls row: Left stake controls + Right giant CTA button */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-stretch">
        <div className="sm:col-span-6 flex flex-col gap-2">
          <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl p-1">
            <button
              type="button"
              onClick={() => adjustStake(-50)}
              disabled={isWaitingActive || isFlyingActive}
              className="w-11 h-11 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 disabled:opacity-40 flex items-center justify-center text-slate-700 cursor-pointer shrink-0 shadow-2xs"
              aria-label="Decrease bet amount"
            >
              <Minus className="w-4 h-4" />
            </button>
            <div className="flex items-baseline gap-1 px-2 flex-1 justify-center">
              <input
                type="number"
                min={10}
                max={50000}
                step={10}
                value={stake}
                disabled={isWaitingActive || isFlyingActive}
                onChange={(e) => setStake(e.target.value)}
                className="w-20 bg-transparent text-center font-mono text-base font-bold text-slate-900 focus:outline-none tabular-nums"
                aria-label={`Ticket ${panelIndex} bet amount`}
              />
              <span className="text-[11px] font-semibold text-slate-500">ETB</span>
            </div>
            <button
              type="button"
              onClick={() => adjustStake(50)}
              disabled={isWaitingActive || isFlyingActive}
              className="w-11 h-11 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 disabled:opacity-40 flex items-center justify-center text-slate-700 cursor-pointer shrink-0 shadow-2xs"
              aria-label="Increase bet amount"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {QUICK_STAKES.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={isWaitingActive || isFlyingActive}
                onClick={() => setStake(String(preset))}
                className="min-h-[40px] py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 disabled:opacity-40 border border-slate-200 font-mono text-xs font-semibold text-slate-800 transition-colors cursor-pointer tabular-nums"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {/* Right Primary Action Button */}
        <div className="sm:col-span-6 flex">
          {isFlyingActive ? (
            <button
              type="button"
              onClick={handleCashout}
              disabled={busy}
              className="w-full min-h-[76px] rounded-xl bg-[#D98218] hover:bg-[#E58E22] active:scale-[0.99] border border-amber-600/20 flex flex-col items-center justify-center text-white transition-all cursor-pointer shadow-md"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-amber-100">Cash Out</span>
              <span className="font-mono text-xl font-extrabold tabular-nums">{livePayout} ETB</span>
            </button>
          ) : isWaitingActive || isQueued ? (
            <button
              type="button"
              onClick={handleCancelBet}
              disabled={busy}
              className="w-full min-h-[76px] rounded-xl bg-[#D92D3A] hover:bg-[#E13845] active:scale-[0.99] border border-red-700/20 flex flex-col items-center justify-center text-white transition-all cursor-pointer shadow-md"
            >
              <span className="text-sm font-bold uppercase tracking-wider">Cancel</span>
              <span className="text-xs text-red-100 mt-0.5 font-mono">
                {isQueued ? 'Queued for next round' : `${activeBet?.amount.toFixed(2)} ETB placed`}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePlaceBet}
              disabled={busy}
              className="w-full min-h-[76px] rounded-xl bg-[#16A34A] hover:bg-[#15803D] active:scale-[0.99] border border-emerald-700/20 flex flex-col items-center justify-center text-white transition-all cursor-pointer shadow-md"
            >
              <span className="text-sm font-bold uppercase tracking-wider">
                {phase === 'flying' ? 'Bet (Next Round)' : 'Bet'}
              </span>
              <span className="font-mono text-lg font-extrabold tabular-nums">
                {numericStake.toFixed(2)} ETB
              </span>
              {cashedOutThisRound && activeBet && (
                <span className="text-[11px] text-emerald-100 font-mono">
                  Won {activeBet.payout.toFixed(2)} ETB ({activeBet.cashout_multiplier?.toFixed(2)}x)
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Auto Mode Strip */}
      {mode === 'auto' && (
        <div className="pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoBet}
              onChange={(e) => setAutoBet(e.target.checked)}
              className="w-4 h-4 accent-emerald-600 rounded"
            />
            <span className="font-semibold">Auto Bet</span>
          </label>

          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoCashoutEnabled}
                onChange={(e) => setAutoCashoutEnabled(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 rounded"
              />
              <span className="font-semibold">Auto Cash Out</span>
            </label>
            <div className="inline-flex items-center bg-slate-50 border border-slate-300 rounded-lg px-2 py-1">
              <input
                type="number"
                min={1.01}
                max={1000}
                step={0.1}
                value={autoCashoutTarget}
                onChange={(e) => setAutoCashoutTarget(e.target.value)}
                className="w-14 bg-transparent font-mono text-xs font-bold text-slate-900 text-right focus:outline-none tabular-nums"
                aria-label="Auto cashout target multiplier"
              />
              <span className="text-slate-500 font-mono ml-0.5">x</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
