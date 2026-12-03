import { useEffect, useRef, useState } from 'react';
import { getAuthToken } from '../lib/api';
import type { BetRecord, GameStateSnapshot, RoundRecord } from '../types';

interface DepositNotification {
  id: number;
  status: 'approved' | 'rejected';
  amount: number;
  adminNote: string;
}

export function useAviatorSocket(
  authToken: string | null,
  onBalanceUpdate: (newBalance: number) => void,
  onDepositUpdate: (notif: DepositNotification) => void,
  onRoundCrash?: (round: RoundRecord) => void
) {
  const [gameState, setGameState] = useState<GameStateSnapshot>({
    phase: 'waiting',
    roundNumber: 1,
    serverSeedHash: '',
    currentMultiplier: 1.0,
    waitingEndsAt: Date.now() + 5000,
    waitingRemainingMs: 5000,
    flightElapsedMs: 0,
    lastCrashMultiplier: null,
    bets: [],
    queuedBets: [],
    history: [],
  });
  const [connected, setConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const callbacksRef = useRef({ onBalanceUpdate, onDepositUpdate, onRoundCrash });
  callbacksRef.current = { onBalanceUpdate, onDepositUpdate, onRoundCrash };

  useEffect(() => {
    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        const token = getAuthToken();
        if (token) {
          ws.send(JSON.stringify({ type: 'auth', token }));
        }
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data as string) as { event: string; data: any };
          const { event, data } = msg;

          if (event === 'init') {
            setGameState(data as GameStateSnapshot);
          } else if (event === 'round:waiting') {
            setGameState((prev) => ({
              ...prev,
              phase: 'waiting',
              roundNumber: data.roundNumber,
              serverSeedHash: data.serverSeedHash,
              currentMultiplier: 1.0,
              waitingEndsAt: Date.now() + data.waitingMs,
              waitingRemainingMs: data.waitingMs,
              flightElapsedMs: 0,
              lastCrashMultiplier: null,
              bets: data.bets || [],
              queuedBets: [],
            }));
          } else if (event === 'round:start') {
            setGameState((prev) => ({
              ...prev,
              phase: 'flying',
              roundNumber: data.roundNumber,
              serverSeedHash: data.serverSeedHash,
              currentMultiplier: 1.0,
              flightElapsedMs: 0,
              waitingRemainingMs: 0,
            }));
          } else if (event === 'round:tick') {
            setGameState((prev) => ({
              ...prev,
              phase: 'flying',
              roundNumber: data.roundNumber,
              currentMultiplier: data.multiplier,
              flightElapsedMs: data.elapsedMs,
            }));
          } else if (event === 'round:crash') {
            const newRound: RoundRecord = {
              round_number: data.roundNumber,
              crash_multiplier: data.crashMultiplier,
              server_seed: data.serverSeed,
              server_seed_hash: data.serverSeedHash,
              client_seed: data.clientSeed,
              nonce: data.nonce,
              started_at: data.startedAt,
              crashed_at: data.crashedAt,
            };
            setGameState((prev) => ({
              ...prev,
              phase: 'crashed',
              currentMultiplier: data.crashMultiplier,
              lastCrashMultiplier: data.crashMultiplier,
              bets: data.bets || prev.bets,
              history: [newRound, ...prev.history.filter((r) => r.round_number !== newRound.round_number)].slice(0, 40),
            }));
            callbacksRef.current.onRoundCrash?.(newRound);
          } else if (event === 'bet:placed') {
            const bet = data.bet as BetRecord;
            setGameState((prev) => {
              if (bet.round_number !== prev.roundNumber) return prev;
              if (prev.bets.some((b) => b.id === bet.id)) return prev;
              return {
                ...prev,
                bets: [bet, ...prev.bets].sort((a, b) => b.amount - a.amount),
              };
            });
          } else if (event === 'bet:cashed_out') {
            const updatedBet = data.bet as BetRecord;
            setGameState((prev) => ({
              ...prev,
              bets: prev.bets.map((b) => (b.id === updatedBet.id ? updatedBet : b)),
            }));
          } else if (event === 'bet:cancelled') {
            const betId = data.betId as number;
            setGameState((prev) => ({
              ...prev,
              bets: prev.bets.filter((b) => b.id !== betId),
              queuedBets: prev.queuedBets.filter((b) => b.id !== betId),
            }));
          } else if (event === 'wallet:updated') {
            callbacksRef.current.onBalanceUpdate(data.balance as number);
          } else if (event === 'deposit:updated') {
            callbacksRef.current.onDepositUpdate(data as DepositNotification);
          }
        } catch {
          // Ignore invalid JSON frames
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!disposed) {
          reconnectTimer = setTimeout(connect, 1500);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  // Re-authenticate active WebSocket when user logs in or logs out
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (authToken) {
      ws.send(JSON.stringify({ type: 'auth', token: authToken }));
    } else {
      ws.send(JSON.stringify({ type: 'logout' }));
    }
  }, [authToken]);

  return { gameState, setGameState, connected };
}
