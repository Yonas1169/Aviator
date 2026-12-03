import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';
import type { RoundRecord } from '../types';

interface RoundHistoryBarProps {
  history: RoundRecord[];
  onSelectRound: (round: RoundRecord) => void;
}

export function getMultiplierTierColor(multiplier: number): string {
  if (multiplier >= 10) return 'text-fuchsia-700 bg-fuchsia-50 border-fuchsia-200';
  if (multiplier >= 2) return 'text-violet-700 bg-violet-50 border-violet-200';
  return 'text-sky-700 bg-sky-50 border-sky-200';
}

export const RoundHistoryBar: React.FC<RoundHistoryBarProps> = ({ history, onSelectRound }) => {
  const [expanded, setExpanded] = useState(false);
  const topSlice = history.slice(0, 18);

  return (
    <div className="relative bg-white border border-slate-200 shadow-xs rounded-xl px-3 py-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 flex-1">
          {topSlice.length === 0 ? (
            <span className="text-xs text-slate-500">Waiting for first completed round...</span>
          ) : (
            topSlice.map((round) => (
              <button
                key={round.round_number}
                type="button"
                onClick={() => onSelectRound(round)}
                title={`Round #${round.round_number} · Click to verify Provably Fair seed`}
                className={`px-2.5 py-1 rounded-md border text-xs font-mono font-bold tabular-nums whitespace-nowrap shrink-0 transition-transform hover:scale-105 cursor-pointer ${getMultiplierTierColor(
                  round.crash_multiplier
                )}`}
              >
                {round.crash_multiplier.toFixed(2)}x
              </button>
            ))
          )}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>History</span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-2.5 pt-2.5 border-t border-slate-200">
          <div className="flex items-center justify-between mb-2 text-xs text-slate-600">
            <span>Last {history.length} Verified Rounds</span>
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              Click any multiplier to verify Provably Fair hash
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {history.map((round) => (
              <button
                key={round.round_number}
                type="button"
                onClick={() => onSelectRound(round)}
                className={`px-2.5 py-1 rounded-md border text-xs font-mono font-bold tabular-nums whitespace-nowrap cursor-pointer transition-opacity hover:opacity-85 ${getMultiplierTierColor(
                  round.crash_multiplier
                )}`}
              >
                {round.crash_multiplier.toFixed(2)}x
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
