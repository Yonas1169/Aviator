import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import { computeCrashMultiplier, db } from './db';

const IS_SERVERLESS = Boolean(process.env.VERCEL);

export type GamePhase = 'waiting' | 'flying' | 'crashed';

export interface ActiveBetRecord {
  id: number;
  round_number: number;
  user_id: number;
  username: string;
  panel_index: 1 | 2;
  amount: number;
  auto_cashout: number | null;
  cashout_multiplier: number | null;
  payout: number;
  status: 'active' | 'cashed_out' | 'lost';
  created_at: string;
}

export interface ClientConnection {
  ws: WebSocket;
  userId: number | null;
  role: 'user' | 'admin' | null;
}

const WAITING_DURATION_MS = 5500;
const CRASH_HOLD_MS = 3200;
const TICK_INTERVAL_MS = 50;
const CLIENT_SEED = 'aviator-ethiopia-provably-fair-v1';

class AviatorGameEngine {
  private phase: GamePhase = 'waiting';
  private roundNumber = 1;
  private serverSeed = '';
  private serverSeedHash = '';
  private crashMultiplier = 1.0;
  private currentMultiplier = 1.0;
  private waitingEndsAt = 0;
  private flightStartedAt = 0;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private crashedAtMs = 0;
  private initialized = false;
  private clients = new Set<ClientConnection>();

  private ensureInitialized() {
    if (this.initialized) return;
    this.initialized = true;
    const row = db.prepare('SELECT MAX(round_number) as maxRound FROM rounds').get() as { maxRound: number | null };
    this.roundNumber = (row?.maxRound || 0) + 1;
    // Mark any leftover orphaned active bets from previous server restart as refunded safely
    this.refundOrphanedBets();
    this.startWaitingPhase();
  }

  private refundOrphanedBets() {
    const orphans = db.prepare("SELECT id, user_id, amount FROM bets WHERE status = 'active' AND round_number >= ?").all(this.roundNumber) as Array<{
      id: number;
      user_id: number;
      amount: number;
    }>;
    if (orphans.length === 0) return;
    db.exec('BEGIN IMMEDIATE');
    try {
      const updateUser = db.prepare('UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?');
      const deleteBet = db.prepare('DELETE FROM bets WHERE id = ?');
      for (const bet of orphans) {
        updateUser.run(bet.amount, bet.user_id);
        deleteBet.run(bet.id);
      }
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
    }
  }

  public registerClient(conn: ClientConnection) {
    this.ensureInitialized();
    this.clients.add(conn);
  }

  public unregisterClient(conn: ClientConnection) {
    this.clients.delete(conn);
  }

  private broadcast(event: string, data: unknown) {
    const message = JSON.stringify({ event, data });
    for (const client of this.clients) {
      if (client.ws.readyState === 1) {
        client.ws.send(message);
      }
    }
  }

  public sendToUser(userId: number, event: string, data: unknown) {
    const message = JSON.stringify({ event, data });
    for (const client of this.clients) {
      if (client.userId === userId && client.ws.readyState === 1) {
        client.ws.send(message);
      }
    }
  }

  private syncServerlessClock() {
    this.ensureInitialized();
    if (!IS_SERVERLESS) return;
    const now = Date.now();
    for (let step = 0; step < 5; step++) {
      if (this.phase === 'waiting') {
        if (now < this.waitingEndsAt) break;
        this.flightStartedAt = this.waitingEndsAt;
        this.phase = 'flying';
        this.currentMultiplier = 1.0;
        if (this.crashMultiplier <= 1.0) {
          this.finalizeCrash(this.flightStartedAt);
          continue;
        }
      }

      if (this.phase === 'flying') {
        const elapsedSec = Math.max(0, (now - this.flightStartedAt) / 1000);
        const computed = Math.max(1.0, Number(Math.exp(0.068 * elapsedSec).toFixed(2)));
        if (computed >= this.crashMultiplier) {
          this.currentMultiplier = this.crashMultiplier;
          this.processAutoCashouts(this.crashMultiplier);
          const crashElapsedMs = (Math.log(Math.max(1.0, this.crashMultiplier)) / 0.068) * 1000;
          this.finalizeCrash(this.flightStartedAt + crashElapsedMs);
          continue;
        }
        this.currentMultiplier = computed;
        this.processAutoCashouts(computed);
        break;
      }

      if (this.phase === 'crashed') {
        if (now < this.crashedAtMs + CRASH_HOLD_MS) break;
        this.roundNumber += 1;
        this.startWaitingPhase();
        if (now - (this.crashedAtMs + CRASH_HOLD_MS) > 30000) {
          this.waitingEndsAt = now + WAITING_DURATION_MS;
        }
        break;
      }
    }
  }

  public getPublicState(userId?: number | null) {
    this.syncServerlessClock();
    const activeBets = this.getBetsForRound(this.roundNumber);
    const nextRoundBets = userId ? this.getUserBetsForRound(this.roundNumber + 1, userId) : [];
    const recentHistory = db
      .prepare(
        'SELECT round_number, crash_multiplier, server_seed_hash, server_seed, client_seed, nonce, started_at, crashed_at FROM rounds ORDER BY round_number DESC LIMIT 40'
      )
      .all();

    return {
      phase: this.phase,
      roundNumber: this.roundNumber,
      serverSeedHash: this.serverSeedHash,
      currentMultiplier: this.currentMultiplier,
      waitingEndsAt: this.waitingEndsAt,
      waitingRemainingMs: this.phase === 'waiting' ? Math.max(0, this.waitingEndsAt - Date.now()) : 0,
      flightElapsedMs: this.phase === 'flying' ? Math.max(0, Date.now() - this.flightStartedAt) : 0,
      lastCrashMultiplier: this.phase === 'crashed' ? this.crashMultiplier : null,
      bets: activeBets,
      queuedBets: nextRoundBets,
      history: recentHistory,
    };
  }

  private getBetsForRound(roundNum: number): ActiveBetRecord[] {
    return db
      .prepare(
        'SELECT id, round_number, user_id, username, panel_index, amount, auto_cashout, cashout_multiplier, payout, status, created_at FROM bets WHERE round_number = ? ORDER BY amount DESC, id DESC'
      )
      .all(roundNum) as unknown as ActiveBetRecord[];
  }

  private getUserBetsForRound(roundNum: number, userId: number): ActiveBetRecord[] {
    return db
      .prepare(
        'SELECT id, round_number, user_id, username, panel_index, amount, auto_cashout, cashout_multiplier, payout, status, created_at FROM bets WHERE round_number = ? AND user_id = ?'
      )
      .all(roundNum, userId) as unknown as ActiveBetRecord[];
  }

  private startWaitingPhase() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }

    this.phase = 'waiting';
    this.currentMultiplier = 1.0;
    this.serverSeed = crypto.randomBytes(32).toString('hex');
    this.serverSeedHash = crypto.createHash('sha256').update(this.serverSeed).digest('hex');
    this.crashMultiplier = computeCrashMultiplier(this.serverSeed, CLIENT_SEED, this.roundNumber);
    this.waitingEndsAt = Date.now() + WAITING_DURATION_MS;

    const bets = this.getBetsForRound(this.roundNumber);

    this.broadcast('round:waiting', {
      roundNumber: this.roundNumber,
      serverSeedHash: this.serverSeedHash,
      waitingMs: WAITING_DURATION_MS,
      waitingEndsAt: this.waitingEndsAt,
      bets,
    });

    if (!IS_SERVERLESS) {
      this.phaseTimer = setTimeout(() => {
        this.startFlyingPhase();
      }, WAITING_DURATION_MS);
    }
  }

  private startFlyingPhase() {
    this.phase = 'flying';
    this.flightStartedAt = Date.now();
    this.currentMultiplier = 1.0;

    this.broadcast('round:start', {
      roundNumber: this.roundNumber,
      startedAt: this.flightStartedAt,
      serverSeedHash: this.serverSeedHash,
    });

    // Check immediate 1.00x crash edge
    if (this.crashMultiplier <= 1.0) {
      this.crashRound();
      return;
    }

    this.tickTimer = setInterval(() => {
      const elapsedSec = (Date.now() - this.flightStartedAt) / 1000;
      const computed = Math.max(1.0, Number(Math.exp(0.068 * elapsedSec).toFixed(2)));

      if (computed >= this.crashMultiplier) {
        this.currentMultiplier = this.crashMultiplier;
        this.processAutoCashouts(this.crashMultiplier);
        this.crashRound();
        return;
      }

      this.currentMultiplier = computed;
      this.processAutoCashouts(computed);

      this.broadcast('round:tick', {
        roundNumber: this.roundNumber,
        multiplier: this.currentMultiplier,
        elapsedMs: Date.now() - this.flightStartedAt,
      });
    }, TICK_INTERVAL_MS);
  }

  private processAutoCashouts(currentMult: number) {
    const dueBets = db
      .prepare(
        "SELECT id, user_id, panel_index, amount, auto_cashout FROM bets WHERE round_number = ? AND status = 'active' AND auto_cashout IS NOT NULL AND auto_cashout <= ?"
      )
      .all(this.roundNumber, currentMult) as Array<{
      id: number;
      user_id: number;
      panel_index: 1 | 2;
      amount: number;
      auto_cashout: number;
    }>;

    for (const bet of dueBets) {
      // Never pay above crashMultiplier
      if (bet.auto_cashout > this.crashMultiplier) continue;
      this.executeCashoutTransaction(bet.id, bet.user_id, bet.auto_cashout);
    }
  }

  private finalizeCrash(atMs = Date.now()) {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }

    this.phase = 'crashed';
    this.crashedAtMs = atMs;
    const crashedAtIso = new Date(atMs).toISOString();
    const startedAtIso = new Date(this.flightStartedAt || atMs).toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare("UPDATE bets SET status = 'lost', payout = 0 WHERE round_number = ? AND status = 'active'").run(
        this.roundNumber
      );

      db.prepare(
        `INSERT OR IGNORE INTO rounds (round_number, crash_multiplier, server_seed, server_seed_hash, client_seed, nonce, started_at, crashed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        this.roundNumber,
        this.crashMultiplier,
        this.serverSeed,
        this.serverSeedHash,
        CLIENT_SEED,
        this.roundNumber,
        startedAtIso,
        crashedAtIso
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      console.error('Error finalizing crashed round:', err);
    }

    const finalBets = this.getBetsForRound(this.roundNumber);

    this.broadcast('round:crash', {
      roundNumber: this.roundNumber,
      crashMultiplier: this.crashMultiplier,
      serverSeed: this.serverSeed,
      serverSeedHash: this.serverSeedHash,
      clientSeed: CLIENT_SEED,
      nonce: this.roundNumber,
      startedAt: startedAtIso,
      crashedAt: crashedAtIso,
      bets: finalBets,
    });
  }

  private crashRound() {
    this.finalizeCrash(Date.now());
    if (!IS_SERVERLESS) {
      this.phaseTimer = setTimeout(() => {
        this.roundNumber += 1;
        this.startWaitingPhase();
      }, CRASH_HOLD_MS);
    }
  }

  public placeBet(
    userId: number,
    username: string,
    panelIndex: 1 | 2,
    rawAmount: number,
    rawAutoCashout: number | null
  ): { ok: true; bet: ActiveBetRecord; newBalance: number; queued: boolean } | { ok: false; error: string } {
    this.syncServerlessClock();
    const amount = Number(Number(rawAmount).toFixed(2));
    if (!Number.isFinite(amount) || amount < 10 || amount > 50000) {
      return { ok: false, error: 'Bet amount must be between 10 ETB and 50,000 ETB.' };
    }

    let autoCashout: number | null = null;
    if (rawAutoCashout !== null && rawAutoCashout !== undefined) {
      const parsed = Number(Number(rawAutoCashout).toFixed(2));
      if (!Number.isFinite(parsed) || parsed < 1.01 || parsed > 1000) {
        return { ok: false, error: 'Auto cashout multiplier must be between 1.01x and 1000.00x.' };
      }
      autoCashout = parsed;
    }

    const targetRound = this.phase === 'waiting' ? this.roundNumber : this.roundNumber + 1;
    const queued = targetRound > this.roundNumber;

    db.exec('BEGIN IMMEDIATE');
    try {
      const user = db.prepare('SELECT balance, is_frozen FROM users WHERE id = ?').get(userId) as
        | { balance: number; is_frozen: number }
        | undefined;
      if (!user) {
        db.exec('ROLLBACK');
        return { ok: false, error: 'User account not found.' };
      }
      if (user.is_frozen) {
        db.exec('ROLLBACK');
        return { ok: false, error: 'Account is frozen.' };
      }
      if (user.balance < amount) {
        db.exec('ROLLBACK');
        return { ok: false, error: 'Insufficient ETB balance. Please deposit via Telebirr or CBE.' };
      }

      const existing = db
        .prepare('SELECT id FROM bets WHERE round_number = ? AND user_id = ? AND panel_index = ?')
        .get(targetRound, userId, panelIndex);
      if (existing) {
        db.exec('ROLLBACK');
        return { ok: false, error: `Bet ${panelIndex} is already active for round #${targetRound}.` };
      }

      db.prepare('UPDATE users SET balance = ROUND(balance - ?, 2) WHERE id = ? AND balance >= ?').run(
        amount,
        userId,
        amount
      );

      const info = db
        .prepare(
          `INSERT INTO bets (round_number, user_id, username, panel_index, amount, auto_cashout, status)
           VALUES (?, ?, ?, ?, ?, ?, 'active')`
        )
        .run(targetRound, userId, username, panelIndex, amount, autoCashout);

      const updatedUser = db.prepare('SELECT balance FROM users WHERE id = ?').get(userId) as { balance: number };
      const bet = db
        .prepare(
          'SELECT id, round_number, user_id, username, panel_index, amount, auto_cashout, cashout_multiplier, payout, status, created_at FROM bets WHERE id = ?'
        )
        .get(info.lastInsertRowid) as unknown as ActiveBetRecord;

      db.exec('COMMIT');

      if (!queued) {
        this.broadcast('bet:placed', { bet });
      }
      this.sendToUser(userId, 'wallet:updated', { balance: updatedUser.balance });

      return { ok: true, bet, newBalance: updatedUser.balance, queued };
    } catch (err) {
      db.exec('ROLLBACK');
      console.error('placeBet error:', err);
      return { ok: false, error: 'Could not place bet.' };
    }
  }

  public cancelBet(
    userId: number,
    panelIndex: 1 | 2
  ): { ok: true; newBalance: number; roundNumber: number } | { ok: false; error: string } {
    this.syncServerlessClock();
    db.exec('BEGIN IMMEDIATE');
    try {
      // User can cancel a bet for waiting current round OR queued next round
      const minCancelableRound = this.phase === 'waiting' ? this.roundNumber : this.roundNumber + 1;
      const bet = db
        .prepare(
          "SELECT id, round_number, amount FROM bets WHERE user_id = ? AND panel_index = ? AND round_number >= ? AND status = 'active' ORDER BY round_number ASC LIMIT 1"
        )
        .get(userId, panelIndex, minCancelableRound) as { id: number; round_number: number; amount: number } | undefined;

      if (!bet) {
        db.exec('ROLLBACK');
        return { ok: false, error: 'No cancellable bet found for this slot.' };
      }

      db.prepare('DELETE FROM bets WHERE id = ?').run(bet.id);
      db.prepare('UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?').run(bet.amount, userId);
      const updatedUser = db.prepare('SELECT balance FROM users WHERE id = ?').get(userId) as { balance: number };
      db.exec('COMMIT');

      if (bet.round_number === this.roundNumber) {
        this.broadcast('bet:cancelled', { betId: bet.id, roundNumber: bet.round_number });
      }
      this.sendToUser(userId, 'wallet:updated', { balance: updatedUser.balance });

      return { ok: true, newBalance: updatedUser.balance, roundNumber: bet.round_number };
    } catch (err) {
      db.exec('ROLLBACK');
      console.error('cancelBet error:', err);
      return { ok: false, error: 'Could not cancel bet.' };
    }
  }

  public cashoutBet(
    userId: number,
    panelIndex: 1 | 2
  ): { ok: true; bet: ActiveBetRecord; newBalance: number } | { ok: false; error: string } {
    this.syncServerlessClock();
    if (this.phase !== 'flying') {
      return { ok: false, error: 'Cash out is only available while the plane is in flight.' };
    }

    const bet = db
      .prepare(
        "SELECT id FROM bets WHERE round_number = ? AND user_id = ? AND panel_index = ? AND status = 'active'"
      )
      .get(this.roundNumber, userId, panelIndex) as { id: number } | undefined;

    if (!bet) {
      return { ok: false, error: 'No active bet in flight for this panel.' };
    }

    const result = this.executeCashoutTransaction(bet.id, userId, this.currentMultiplier);
    if (!result) {
      return { ok: false, error: 'Bet already settled.' };
    }
    return { ok: true, ...result };
  }

  private executeCashoutTransaction(
    betId: number,
    userId: number,
    multiplier: number
  ): { bet: ActiveBetRecord; newBalance: number } | null {
    db.exec('BEGIN IMMEDIATE');
    try {
      const bet = db
        .prepare("SELECT * FROM bets WHERE id = ? AND status = 'active'")
        .get(betId) as ActiveBetRecord | undefined;

      if (!bet) {
        db.exec('ROLLBACK');
        return null;
      }

      const safeMultiplier = Math.max(1.0, Number(multiplier.toFixed(2)));
      const payout = Number((bet.amount * safeMultiplier).toFixed(2));

      db.prepare(
        "UPDATE bets SET status = 'cashed_out', cashout_multiplier = ?, payout = ? WHERE id = ? AND status = 'active'"
      ).run(safeMultiplier, payout, betId);

      db.prepare('UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?').run(payout, userId);

      const updatedUser = db.prepare('SELECT balance FROM users WHERE id = ?').get(userId) as { balance: number };
      const updatedBet = db
        .prepare(
          'SELECT id, round_number, user_id, username, panel_index, amount, auto_cashout, cashout_multiplier, payout, status, created_at FROM bets WHERE id = ?'
        )
        .get(betId) as unknown as ActiveBetRecord;

      db.exec('COMMIT');

      this.broadcast('bet:cashed_out', { bet: updatedBet });
      this.sendToUser(userId, 'wallet:updated', { balance: updatedUser.balance });

      return { bet: updatedBet, newBalance: updatedUser.balance };
    } catch (err) {
      db.exec('ROLLBACK');
      console.error('executeCashoutTransaction error:', err);
      return null;
    }
  }
}

export const gameEngine = new AviatorGameEngine();
