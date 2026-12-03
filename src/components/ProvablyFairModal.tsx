import React, { useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck, X } from 'lucide-react';
import type { RoundRecord } from '../types';

interface ProvablyFairModalProps {
  round: RoundRecord | null;
  onClose: () => void;
}

async function verifyRoundInBrowser(round: RoundRecord): Promise<{
  hashMatches: boolean;
  computedMultiplier: number;
}> {
  const enc = new TextEncoder();
  // 1. Verify SHA-256(server_seed) === server_seed_hash
  const hashBuf = await crypto.subtle.digest('SHA-256', enc.encode(round.server_seed));
  const computedHash = Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const hashMatches = computedHash === round.server_seed_hash;

  // 2. Verify HMAC-SHA256(server_seed, `${client_seed}:${nonce}`) -> multiplier
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(round.server_seed),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(`${round.client_seed}:${round.nonce}`));
  const hmacHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const hInt = parseInt(hmacHex.slice(0, 13), 16);
  let computedMultiplier = 1.0;
  if (hInt % 33 !== 0) {
    const e = Math.pow(2, 52);
    const raw = Math.floor((100 * e - hInt) / (e - hInt)) / 100;
    computedMultiplier = Math.max(1.0, Math.min(1000.0, Number(raw.toFixed(2))));
  }

  return { hashMatches, computedMultiplier };
}

export const ProvablyFairModal: React.FC<ProvablyFairModalProps> = ({ round, onClose }) => {
  const [verification, setVerification] = useState<{ hashMatches: boolean; computedMultiplier: number } | null>(null);

  useEffect(() => {
    if (!round) {
      setVerification(null);
      return;
    }
    verifyRoundInBrowser(round).then(setVerification).catch(() => setVerification(null));
  }, [round]);

  if (!round) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl p-6 shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <h3 className="font-display text-lg font-bold text-slate-900">
              Provably Fair Verification · Round #{round.round_number}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl p-3">
            <span className="text-slate-600 font-medium">Recorded Crash Multiplier</span>
            <span className="font-mono text-lg font-extrabold text-[#E50914] tabular-nums">
              {round.crash_multiplier.toFixed(2)}x
            </span>
          </div>

          <div className="space-y-1">
            <div className="text-slate-600 font-semibold">Server Seed (Revealed after crash)</div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 font-mono text-[11px] text-slate-800 break-all">
              {round.server_seed}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-slate-600 font-semibold">Pre-Round SHA-256 Commit Hash</div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 font-mono text-[11px] text-slate-800 break-all">
              {round.server_seed_hash}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="text-slate-600 font-semibold">Client Seed</div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 font-mono text-[11px] text-slate-800 truncate">
                {round.client_seed}
              </div>
            </div>
            <div className="space-y-1">
              <div className="text-slate-600 font-semibold">Round Nonce</div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 font-mono text-[11px] text-slate-800 tabular-nums">
                {round.nonce}
              </div>
            </div>
          </div>

          {verification && (
            <div className="mt-3 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-slate-800">
                <div className="font-semibold text-emerald-800">
                  {verification.hashMatches && verification.computedMultiplier === round.crash_multiplier
                    ? 'Cryptographic Proof Verified in Browser'
                    : 'Verification Mismatch'}
                </div>
                <div className="text-slate-600 leading-relaxed">
                  Browser WebCrypto recomputed SHA-256 commit match:{' '}
                  <strong className="text-slate-900">{verification.hashMatches ? 'Valid' : 'Invalid'}</strong> ·
                  HMAC-SHA256 output:{' '}
                  <strong className="text-slate-900 font-mono">{verification.computedMultiplier.toFixed(2)}x</strong>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
