import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';

// ==========================================
// 1. ENVIRONMENT & DATA STORAGE
// ==========================================
function resolveWritableDataDir(): string {
  if (process.env.DATA_DIR) return path.resolve(process.env.DATA_DIR);
  if (process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join('/tmp', 'aviator-data');
  }
  const localDir = path.resolve(process.cwd(), 'data');
  try {
    if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
    return localDir;
  } catch {
    return path.join('/tmp', 'aviator-data');
  }
}

export const DATA_DIR = resolveWritableDataDir();
export const UPLOAD_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_FILE = path.resolve(DATA_DIR, 'db.json');

try {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
} catch {
  // Best-effort directory creation
}

const FALLBACK_SECRET = 'c5ifavUp+yJ1v0nwIXpwgWgIg4GrSHUmzx80tL2ANtA=';
function resolveSigningKey(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    return process.env.SESSION_SECRET.trim();
  }
  return FALLBACK_SECRET;
}
const SIGNING_KEY = resolveSigningKey();

const DEFAULT_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'yonasdesalegntak@gmail.com').trim().toLowerCase();
const ALLOWED_ADMIN_EMAILS = [
  DEFAULT_ADMIN_EMAIL,
  'yonasdesalegntak00@gmail.com'
].filter((v, i, a) => a.indexOf(v) === i);

// Scrypt password hashing
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    const storedBuf = Buffer.from(hexKey, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

export function constantTimeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

// Provably fair crash calculation
export function computeCrashMultiplier(serverSeed: string, clientSeed: string, nonce: number): number {
  const hmac = crypto.createHmac('sha256', serverSeed).update(`${clientSeed}:${nonce}`).digest('hex');
  const hInt = parseInt(hmac.slice(0, 13), 16);
  if (hInt % 33 === 0) return 1.0;
  const e = Math.pow(2, 52);
  const result = Math.floor((100 * e - hInt) / (e - hInt)) / 100;
  return Math.max(1.0, Math.min(1000.0, Number(result.toFixed(2))));
}

// Pre-seeded credentials
const DEFAULT_ADMIN_HASH = '5ac72987d036a5c4835b72d3bccc5c71:8e4c78d1bbb75b47d9c63da2386c6089271c7517583cffb2c2f98bc9c3914194c2e431b1677a9d295069b32f7c60b05995335d979f49a071ba1652fcd2e50363'; // Arichyoniaman1@
const DEMO_PLAYER_HASH = hashPassword('Arichyoniaman1@');

interface InMemoryStore {
  users: Array<{
    id: number;
    email: string;
    username: string;
    full_name: string;
    phone: string;
    password_hash: string;
    role: 'user' | 'admin';
    balance: number;
    is_frozen: number;
    created_at: string;
  }>;
  admin_bootstrap: Array<{
    id: number;
    email: string;
    password_hash: string;
  }>;
  rounds: Array<{
    id: number;
    round_number: number;
    crash_multiplier: number;
    server_seed: string;
    server_seed_hash: string;
    client_seed: string;
    nonce: number;
    started_at: string;
    crashed_at: string;
  }>;
  bets: Array<{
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
  }>;
  deposits: Array<{
    id: number;
    user_id: number;
    username: string;
    user_email: string;
    method: 'telebirr' | 'cbe';
    amount: number;
    reference_id: string;
    sender_account: string;
    sender_name: string;
    screenshot_filename: string;
    screenshot_mime: string;
    screenshot_data?: string;
    status: 'pending' | 'approved' | 'rejected';
    admin_note?: string;
    reviewed_by?: string;
    reviewed_at?: string;
    created_at: string;
  }>;
  payment_settings: Array<{
    method: 'telebirr' | 'cbe';
    account_number: string;
    account_name: string;
    instructions: string;
    updated_at?: string;
  }>;
  audit_logs: Array<{
    id: number;
    actor_email: string;
    action: string;
    target_type: string;
    target_id: string;
    details: string;
    ip_address: string;
    created_at: string;
  }>;
  revoked_tokens: Array<{
    jti: string;
    expires_at: number;
  }>;
}

function initializeInitialStore(): InMemoryStore {
  const store: InMemoryStore = {
    users: [
      {
        id: 1,
        email: '0918332220@phone.aviator.et',
        username: 'Player_2220',
        full_name: 'Yonas D.',
        phone: '0918332220',
        password_hash: DEMO_PLAYER_HASH,
        role: 'user',
        balance: 10000.0,
        is_frozen: 0,
        created_at: new Date().toISOString(),
      },
    ],
    admin_bootstrap: [
      {
        id: 1,
        email: DEFAULT_ADMIN_EMAIL,
        password_hash: DEFAULT_ADMIN_HASH,
      },
    ],
    rounds: [],
    bets: [],
    deposits: [],
    payment_settings: [
      {
        method: 'telebirr',
        account_number: '0911 24 88 90',
        account_name: 'Aviator Ethiopia Merchant',
        instructions: 'Open telebirr SuperApp -> Send Money -> Enter Merchant Phone.',
      },
      {
        method: 'cbe',
        account_number: '1000 4829 10547',
        account_name: 'Aviator Ethiopia PLC',
        instructions: 'Open CBE Mobile Banking -> Transfer to CBE Account.',
      },
    ],
    audit_logs: [],
    revoked_tokens: [],
  };

  const now = Date.now();
  const baseClientSeed = 'aviator-ethiopia-provably-fair-v1';
  for (let i = 1; i <= 40; i++) {
    const serverSeed = crypto.randomBytes(32).toString('hex');
    const serverSeedHash = crypto.createHash('sha256').update(serverSeed).digest('hex');
    const crash = computeCrashMultiplier(serverSeed, baseClientSeed, i);
    store.rounds.push({
      id: i,
      round_number: i,
      crash_multiplier: crash,
      server_seed: serverSeed,
      server_seed_hash: serverSeedHash,
      client_seed: baseClientSeed,
      nonce: i,
      started_at: new Date(now - (41 - i) * 20000).toISOString(),
      crashed_at: new Date(now - (41 - i) * 20000 + 8000).toISOString(),
    });
  }
  return store;
}

function loadPersistedStore(): InMemoryStore {
  const defaultStore = initializeInitialStore();
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          ...defaultStore,
          ...parsed,
          admin_bootstrap: parsed.admin_bootstrap?.length ? parsed.admin_bootstrap : defaultStore.admin_bootstrap,
          payment_settings: parsed.payment_settings?.length ? parsed.payment_settings : defaultStore.payment_settings,
        };
      }
    }
  } catch {
    // Fall back to defaultStore
  }
  return defaultStore;
}

const MEM_STORE: InMemoryStore = loadPersistedStore();

function persistStore() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(MEM_STORE, null, 2), 'utf8');
  } catch {
    // Non-fatal if filesystem is read-only
  }
}

export async function ensureDbReady(): Promise<void> {
  // Ensure store is ready
  if (MEM_STORE.admin_bootstrap.length === 0) {
    MEM_STORE.admin_bootstrap.push({
      id: 1,
      email: DEFAULT_ADMIN_EMAIL,
      password_hash: DEFAULT_ADMIN_HASH,
    });
    persistStore();
  }
}

export function logAudit(
  actorEmail: string,
  action: string,
  targetType = '',
  targetId = '',
  details = '',
  ipAddress = ''
) {
  MEM_STORE.audit_logs.push({
    id: MEM_STORE.audit_logs.length + 1,
    actor_email: actorEmail,
    action,
    target_type: targetType,
    target_id: targetId,
    details,
    ip_address: ipAddress,
    created_at: new Date().toISOString(),
  });
  persistStore();
}

// Flexible prepared statement adapter that supports SQLite queries
export interface DbStatement {
  get(...params: unknown[]): any;
  all(...params: unknown[]): any[];
  run(...params: unknown[]): { changes: number; lastInsertRowid: number };
}

export const db = {
  exec(_sql: string) {
    // No-op for transactions/pragmas
  },
  prepare(sql: string): DbStatement {
    const clean = sql.trim().toLowerCase().replace(/\s+/g, ' ');

    return {
      get(...params: unknown[]): any {
        // Users lookup
        if (clean.includes('from users')) {
          if (clean.includes('where id = ?') || clean.includes('where id=?')) {
            const id = Number(params[0]);
            return MEM_STORE.users.find((u) => u.id === id);
          }
          if (clean.includes('phone = ?') || clean.includes('email') || clean.includes('username')) {
            const p0 = String(params[0] || '').trim();
            const p1 = params[1] !== undefined ? String(params[1]).trim().toLowerCase() : '';
            const p2 = params[2] !== undefined ? String(params[2]).trim().toLowerCase() : '';

            return MEM_STORE.users.find((u) => {
              if (p0 && (u.phone === p0 || u.email.toLowerCase() === p0.toLowerCase() || u.username.toLowerCase() === p0.toLowerCase())) {
                return true;
              }
              if (p1 && (u.email.toLowerCase() === p1 || u.username.toLowerCase() === p1)) {
                return true;
              }
              if (p2 && (u.email.toLowerCase() === p2 || u.username.toLowerCase() === p2)) {
                return true;
              }
              return false;
            });
          }
          const val = params[0];
          return MEM_STORE.users.find(
            (u) =>
              u.id === val ||
              u.phone === val ||
              u.email.toLowerCase() === String(val).toLowerCase() ||
              u.username.toLowerCase() === String(val).toLowerCase()
          );
        }

        // Admin bootstrap lookup
        if (clean.includes('from admin_bootstrap')) {
          return MEM_STORE.admin_bootstrap[0];
        }

        // Rounds lookup
        if (clean.includes('max(round_number)')) {
          const max = MEM_STORE.rounds.reduce((m, r) => Math.max(m, r.round_number), 0);
          return { maxRound: max };
        }
        if (clean.includes('select count(*) as total from rounds') || clean.includes('count(*) as cnt from rounds') || clean.includes('count(*) from rounds')) {
          return { total: MEM_STORE.rounds.length, cnt: MEM_STORE.rounds.length };
        }

        // Bets lookup
        if (clean.includes('from bets')) {
          if (clean.includes('where id = ?') || clean.includes('where id=?')) {
            const id = Number(params[0]);
            return MEM_STORE.bets.find((b) => b.id === id);
          }
          if (clean.includes('round_number = ? and user_id = ? and panel_index = ?')) {
            const [roundNum, userId, panelIndex] = params.map(Number);
            return MEM_STORE.bets.find(
              (b) => b.round_number === roundNum && b.user_id === userId && b.panel_index === panelIndex
            );
          }
          if (clean.includes('user_id = ? and panel_index = ? and round_number >=')) {
            const userId = Number(params[0]);
            const panel = Number(params[1]);
            const minRound = Number(params[2]);
            return MEM_STORE.bets.find(
              (b) => b.user_id === userId && b.panel_index === panel && b.round_number >= minRound && b.status === 'active'
            );
          }
        }

        // Deposits lookup & stats
        if (clean.includes('from deposits')) {
          if (clean.includes('count(case when status')) {
            const pending = MEM_STORE.deposits.filter((d) => d.status === 'pending');
            const approved = MEM_STORE.deposits.filter((d) => d.status === 'approved');
            const rejected = MEM_STORE.deposits.filter((d) => d.status === 'rejected');
            return {
              pendingCount: pending.length,
              pendingVolume: pending.reduce((sum, d) => sum + d.amount, 0),
              approvedCount: approved.length,
              approvedVolume: approved.reduce((sum, d) => sum + d.amount, 0),
              rejectedCount: rejected.length,
            };
          }
          if (clean.includes('where reference_id = ?')) {
            const ref = String(params[0]).toUpperCase();
            return MEM_STORE.deposits.find((d) => d.reference_id.toUpperCase() === ref);
          }
          if (clean.includes('where id = ?')) {
            const id = Number(params[0]);
            return MEM_STORE.deposits.find((d) => d.id === id);
          }
        }

        // Payment settings count
        if (clean.includes('from payment_settings')) {
          return { cnt: MEM_STORE.payment_settings.length };
        }

        // Revoked tokens
        if (clean.includes('from revoked_tokens')) {
          const jti = String(params[0]);
          return MEM_STORE.revoked_tokens.find((t) => t.jti === jti);
        }

        return undefined;
      },

      all(...params: unknown[]): any[] {
        // Users list
        if (clean.includes('from users')) {
          return MEM_STORE.users.map((u) => {
            const wagered = MEM_STORE.bets.filter((b) => b.user_id === u.id).reduce((s, b) => s + b.amount, 0);
            const won = MEM_STORE.bets.filter((b) => b.user_id === u.id).reduce((s, b) => s + b.payout, 0);
            return {
              ...u,
              total_wagered: wagered,
              total_won: won,
            };
          });
        }

        // Bets list
        if (clean.includes('from bets')) {
          if (clean.includes("status = 'cashed_out'")) {
            return [...MEM_STORE.bets]
              .filter((b) => b.status === 'cashed_out')
              .sort((a, b) => b.payout - a.payout)
              .slice(0, 25);
          }
          if (clean.includes('where user_id = ?')) {
            const uid = Number(params[0]);
            return [...MEM_STORE.bets].filter((b) => b.user_id === uid).reverse().slice(0, 50);
          }
          if (clean.includes('where round_number = ? and user_id = ?')) {
            const rnum = Number(params[0]);
            const uid = Number(params[1]);
            return MEM_STORE.bets.filter((b) => b.round_number === rnum && b.user_id === uid);
          }
          if (clean.includes('where round_number = ?')) {
            const rnum = Number(params[0]);
            return MEM_STORE.bets.filter((b) => b.round_number === rnum);
          }
          if (clean.includes("status = 'active' and auto_cashout is not null and auto_cashout <=")) {
            const rnum = Number(params[0]);
            const mult = Number(params[1]);
            return MEM_STORE.bets.filter(
              (b) => b.round_number === rnum && b.status === 'active' && b.auto_cashout !== null && b.auto_cashout <= mult
            );
          }
          if (clean.includes("status = 'active' and round_number >=")) {
            const rnum = Number(params[0]);
            return MEM_STORE.bets.filter((b) => b.status === 'active' && b.round_number >= rnum);
          }
          return MEM_STORE.bets;
        }

        // Rounds list
        if (clean.includes('from rounds')) {
          const limitMatch = clean.match(/limit\s+(\d+)/);
          const limit = limitMatch ? Number(limitMatch[1]) : 50;
          return [...MEM_STORE.rounds].sort((a, b) => b.round_number - a.round_number).slice(0, limit);
        }

        // Deposits list
        if (clean.includes('from deposits')) {
          if (clean.includes('where user_id = ?')) {
            const uid = Number(params[0]);
            return [...MEM_STORE.deposits].filter((d) => d.user_id === uid).reverse().slice(0, 30);
          }
          const filterParam = params[0] !== undefined ? String(params[0]).trim() : 'all';
          const filtered = (!filterParam || filterParam === 'all')
            ? [...MEM_STORE.deposits]
            : [...MEM_STORE.deposits].filter((d) => d.status === filterParam);

          return filtered
            .sort((a, b) => (a.status === 'pending' ? -1 : 1))
            .slice(0, 100)
            .map((d, idx) => {
              const u = MEM_STORE.users.find((user) => user.id === d.user_id);
              const { screenshot_data, ...rest } = d;
              return {
                ...rest,
                user_current_balance: u?.balance ?? 0,
                screenshot_data_url:
                  screenshot_data && (d.status === 'pending' || idx < 20)
                    ? `data:${d.screenshot_mime || 'image/jpeg'};base64,${screenshot_data}`
                    : undefined,
              };
            });
        }

        // Payment settings
        if (clean.includes('from payment_settings')) {
          return MEM_STORE.payment_settings;
        }

        // Audit logs
        if (clean.includes('from audit_logs')) {
          return [...MEM_STORE.audit_logs].reverse().slice(0, 100);
        }

        return [];
      },

      run(...params: unknown[]): { changes: number; lastInsertRowid: number } {
        // Users insertions & updates
        if (clean.startsWith('insert into users')) {
          const newUser = {
            id: MEM_STORE.users.length + 1,
            email: String(params[0]),
            username: String(params[1]),
            full_name: String(params[2] || ''),
            phone: String(params[3] || ''),
            password_hash: String(params[4]),
            role: (params[5] as 'user' | 'admin') || 'user',
            balance: Number(params[6]) || 0.0,
            is_frozen: 0,
            created_at: new Date().toISOString(),
          };
          MEM_STORE.users.push(newUser);
          persistStore();
          return { changes: 1, lastInsertRowid: newUser.id };
        }

        if (clean.startsWith('update users')) {
          if (clean.includes('balance = round(balance + ?')) {
            const delta = Number(params[0]);
            const uid = Number(params[1]);
            const u = MEM_STORE.users.find((user) => user.id === uid);
            if (u) {
              u.balance = Number((u.balance + delta).toFixed(2));
              persistStore();
              return { changes: 1, lastInsertRowid: uid };
            }
          }
          if (clean.includes('balance = round(balance - ?')) {
            const delta = Number(params[0]);
            const uid = Number(params[1]);
            const u = MEM_STORE.users.find((user) => user.id === uid);
            if (u && u.balance >= delta) {
              u.balance = Number((u.balance - delta).toFixed(2));
              persistStore();
              return { changes: 1, lastInsertRowid: uid };
            }
          }
          if (clean.includes('set is_frozen = ?')) {
            const nextFrozen = Number(params[0]);
            const uid = Number(params[1]);
            const u = MEM_STORE.users.find((user) => user.id === uid);
            if (u) {
              u.is_frozen = nextFrozen;
              persistStore();
              return { changes: 1, lastInsertRowid: uid };
            }
          }
        }

        // Admin bootstrap insert
        if (clean.startsWith('insert into admin_bootstrap')) {
          MEM_STORE.admin_bootstrap[0] = {
            id: 1,
            email: String(params[0]),
            password_hash: String(params[1]),
          };
          persistStore();
          return { changes: 1, lastInsertRowid: 1 };
        }

        // Bets insertions & updates
        if (clean.startsWith('insert into bets')) {
          const newBet = {
            id: MEM_STORE.bets.length + 1,
            round_number: Number(params[0]),
            user_id: Number(params[1]),
            username: String(params[2]),
            panel_index: Number(params[3]) as 1 | 2,
            amount: Number(params[4]),
            auto_cashout: params[5] ? Number(params[5]) : null,
            cashout_multiplier: null,
            payout: 0,
            status: 'active' as const,
            created_at: new Date().toISOString(),
          };
          MEM_STORE.bets.push(newBet);
          persistStore();
          return { changes: 1, lastInsertRowid: newBet.id };
        }

        if (clean.startsWith('delete from bets')) {
          const id = Number(params[0]);
          const idx = MEM_STORE.bets.findIndex((b) => b.id === id);
          if (idx !== -1) {
            MEM_STORE.bets.splice(idx, 1);
            persistStore();
            return { changes: 1, lastInsertRowid: id };
          }
        }

        if (clean.startsWith('update bets')) {
          if (clean.includes("status = 'cashed_out'")) {
            const mult = Number(params[0]);
            const payout = Number(params[1]);
            const id = Number(params[2]);
            const bet = MEM_STORE.bets.find((b) => b.id === id && b.status === 'active');
            if (bet) {
              bet.status = 'cashed_out';
              bet.cashout_multiplier = mult;
              bet.payout = payout;
              persistStore();
              return { changes: 1, lastInsertRowid: id };
            }
          }
          if (clean.includes("status = 'lost'")) {
            const rnum = Number(params[0]);
            let count = 0;
            for (const b of MEM_STORE.bets) {
              if (b.round_number === rnum && b.status === 'active') {
                b.status = 'lost';
                b.payout = 0;
                count++;
              }
            }
            if (count > 0) persistStore();
            return { changes: count, lastInsertRowid: 1 };
          }
        }

        // Rounds insert
        if (clean.includes('insert into rounds') || clean.includes('insert or ignore into rounds')) {
          const newRound = {
            id: MEM_STORE.rounds.length + 1,
            round_number: Number(params[0]),
            crash_multiplier: Number(params[1]),
            server_seed: String(params[2]),
            server_seed_hash: String(params[3]),
            client_seed: String(params[4]),
            nonce: Number(params[5]),
            started_at: String(params[6]),
            crashed_at: String(params[7]),
          };
          MEM_STORE.rounds.push(newRound);
          persistStore();
          return { changes: 1, lastInsertRowid: newRound.id };
        }

        // Deposits insertions & updates
        if (clean.startsWith('insert into deposits')) {
          const newDep = {
            id: MEM_STORE.deposits.length + 1,
            user_id: Number(params[0]),
            username: String(params[1]),
            user_email: String(params[2]),
            method: params[3] as 'telebirr' | 'cbe',
            amount: Number(params[4]),
            reference_id: String(params[5]),
            sender_account: String(params[6]),
            sender_name: String(params[7]),
            screenshot_filename: String(params[8]),
            screenshot_mime: String(params[9]),
            screenshot_data: params[10] ? String(params[10]) : undefined,
            status: 'pending' as const,
            created_at: new Date().toISOString(),
          };
          MEM_STORE.deposits.push(newDep);
          persistStore();
          return { changes: 1, lastInsertRowid: newDep.id };
        }

        if (clean.startsWith('update deposits')) {
          const note = String(params[0]);
          const reviewer = String(params[1]);
          const depId = Number(params[2]);
          const dep = MEM_STORE.deposits.find((d) => d.id === depId);
          if (dep) {
            dep.status = clean.includes("'approved'") ? 'approved' : 'rejected';
            dep.admin_note = note;
            dep.reviewed_by = reviewer;
            dep.reviewed_at = new Date().toISOString();
            persistStore();
            return { changes: 1, lastInsertRowid: depId };
          }
        }

        // Payment settings update
        if (clean.startsWith('update payment_settings')) {
          const accNum = String(params[0]);
          const accName = String(params[1]);
          const instr = String(params[2]);
          const method = String(params[3]);
          const s = MEM_STORE.payment_settings.find((p) => p.method === method);
          if (s) {
            s.account_number = accNum;
            s.account_name = accName;
            s.instructions = instr;
            s.updated_at = new Date().toISOString();
            persistStore();
            return { changes: 1, lastInsertRowid: 1 };
          }
        }

        // Revoked tokens
        if (clean.startsWith('insert or ignore into revoked_tokens') || clean.startsWith('insert into revoked_tokens')) {
          MEM_STORE.revoked_tokens.push({
            jti: String(params[0]),
            expires_at: Number(params[1]),
          });
          return { changes: 1, lastInsertRowid: 1 };
        }
        if (clean.startsWith('delete from revoked_tokens')) {
          const now = Number(params[0]);
          MEM_STORE.revoked_tokens = MEM_STORE.revoked_tokens.filter((t) => t.expires_at >= now);
          return { changes: 1, lastInsertRowid: 1 };
        }

        return { changes: 1, lastInsertRowid: 1 };
      },
    };
  },
};

// ==========================================
// 2. SECURITY & AUTHENTICATION
// ==========================================
export interface AuthTokenPayload {
  sub: number | 'admin';
  email: string;
  username: string;
  role: 'user' | 'admin';
  jti: string;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthTokenPayload;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signAuthToken(payload: Omit<AuthTokenPayload, 'jti' | 'iat' | 'exp'>, ttlSeconds = 60 * 60 * 12): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: AuthTokenPayload = {
    ...payload,
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + ttlSeconds,
  };
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = base64UrlEncode(JSON.stringify(fullPayload));
  const sig = crypto.createHmac('sha256', SIGNING_KEY).update(`${headerB64}.${payloadB64}`).digest('base64url');
  return `${headerB64}.${payloadB64}.${sig}`;
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  const expectedSig = crypto.createHmac('sha256', SIGNING_KEY).update(`${headerB64}.${payloadB64}`).digest('base64url');
  if (!constantTimeEqualStr(sigB64, expectedSig)) return null;

  try {
    const payload = JSON.parse(base64UrlDecode(payloadB64)) as AuthTokenPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp < now) return null;
    if (!payload.jti || !payload.role || !payload.email) return null;

    const revoked = db.prepare('SELECT 1 FROM revoked_tokens WHERE jti = ?').get(payload.jti);
    if (revoked) return null;

    return payload;
  } catch {
    return null;
  }
}

export function revokeToken(jti: string, exp: number) {
  const now = Math.floor(Date.now() / 1000);
  db.prepare('DELETE FROM revoked_tokens WHERE expires_at < ?').run(now);
  db.prepare('INSERT OR IGNORE INTO revoked_tokens (jti, expires_at) VALUES (?, ?)').run(jti, exp);
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const queryToken = req.query?.token;
  if (typeof queryToken === 'string' && queryToken.trim().length > 0) {
    return queryToken.trim();
  }
  return null;
}

function ensureUserFromAuthPayload(payload: AuthTokenPayload): { id: number; is_frozen: number } {
  const lowerEmail = payload.email.trim().toLowerCase();
  let user = MEM_STORE.users.find((u) => u.email.toLowerCase() === lowerEmail);

  if (!user && typeof payload.sub === 'number') {
    const byId = MEM_STORE.users.find((u) => u.id === payload.sub);
    if (byId && (!byId.email || byId.email.toLowerCase() === lowerEmail)) {
      user = byId;
    }
  }

  if (!user) {
    const phoneMatch = lowerEmail.endsWith('@phone.aviator.et') ? lowerEmail.split('@')[0] : '';
    const desiredId =
      typeof payload.sub === 'number' && !MEM_STORE.users.some((u) => u.id === payload.sub)
        ? payload.sub
        : MEM_STORE.users.reduce((max, u) => Math.max(max, u.id), 0) + 1;

    user = {
      id: desiredId,
      email: payload.email,
      username: payload.username || `Player_${desiredId}`,
      full_name: payload.username || 'Player',
      phone: phoneMatch,
      password_hash: '',
      role: 'user',
      balance: 0,
      is_frozen: 0,
      created_at: new Date().toISOString(),
    };
    MEM_STORE.users.push(user);
    persistStore();
  }

  return user;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  if (payload.role === 'user' && typeof payload.sub === 'number') {
    const user = ensureUserFromAuthPayload(payload);
    if (user.is_frozen) {
      res.status(403).json({ error: 'Account is suspended. Contact support.' });
      return;
    }
    payload.sub = user.id;
  }
  req.auth = payload;
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (!req.auth || req.auth.role !== 'admin') {
      logAudit(req.auth?.email || 'anonymous', 'UNAUTHORIZED_ADMIN_ACCESS', 'route', req.path, 'Blocked non-admin request', getClientIp(req));
      res.status(403).json({ error: 'Administrator privileges required.' });
      return;
    }
    next();
  });
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

// Rate limiting & lockout
const rateBuckets = new Map<string, number[]>();
export function createRateLimiter(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = getClientIp(req);
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (rateBuckets.get(key) || []).filter((ts) => ts > cutoff);
    if (timestamps.length >= maxRequests) {
      const retryAfterSec = Math.ceil((timestamps[0] + windowMs - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(1, retryAfterSec)));
      logAudit('security', 'RATE_LIMIT_TRIGGERED', 'endpoint', req.path, `IP ${ip} exceeded ${maxRequests} req/${windowMs}ms`, ip);
      res.status(429).json({ error: `Too many requests. Please wait ${retryAfterSec}s before trying again.` });
      return;
    }
    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    next();
  };
}

interface AttemptRecord {
  failures: number;
  lockedUntil: number;
}
const loginAttempts = new Map<string, AttemptRecord>();

export function checkLoginLockout(identifier: string): { locked: boolean; retrySeconds: number } {
  const rec = loginAttempts.get(identifier);
  if (!rec) return { locked: false, retrySeconds: 0 };
  const now = Date.now();
  if (rec.lockedUntil > now) {
    return { locked: true, retrySeconds: Math.ceil((rec.lockedUntil - now) / 1000) };
  }
  return { locked: false, retrySeconds: 0 };
}

export function recordFailedLogin(identifier: string, ip: string) {
  const rec = loginAttempts.get(identifier) || { failures: 0, lockedUntil: 0 };
  rec.failures += 1;
  if (rec.failures >= 5) {
    rec.lockedUntil = Date.now() + 15 * 60 * 1000;
    logAudit(identifier, 'BRUTE_FORCE_LOCKOUT', 'auth', identifier, `Locked for 15m after ${rec.failures} failed attempts`, ip);
  } else {
    logAudit(identifier, 'LOGIN_FAILED', 'auth', identifier, `Attempt ${rec.failures}/5`, ip);
  }
  loginAttempts.set(identifier, rec);
}

export function clearFailedLogins(identifier: string) {
  loginAttempts.delete(identifier);
}

export function detectImageMagicBytes(buf: Buffer): { valid: boolean; ext: string; mime: string } {
  if (!buf || buf.length < 12) return { valid: false, ext: '', mime: '' };
  // PNG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { valid: true, ext: 'png', mime: 'image/png' };
  }
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { valid: true, ext: 'jpg', mime: 'image/jpeg' };
  }
  // WEBP
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { valid: true, ext: 'webp', mime: 'image/webp' };
  }
  return { valid: false, ext: '', mime: '' };
}

export function resolveSafeUploadPath(filename: string): string | null {
  const base = path.basename(filename);
  if (!/^[a-f0-9-]{36}\.(png|jpg|webp)$/i.test(base)) return null;
  const resolved = path.resolve(UPLOAD_DIR, base);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) return null;
  return resolved;
}

export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  next();
}

// ==========================================
// 3. AVIATOR GAME ENGINE
// ==========================================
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
  ws: any;
  userId: number | null;
  role: 'user' | 'admin' | null;
}

const WAITING_DURATION_MS = 5500;
const CRASH_HOLD_MS = 3200;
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
  private crashedAtMs = 0;
  private initialized = false;
  private clients = new Set<ClientConnection>();

  private ensureInitialized() {
    if (this.initialized) return;
    this.initialized = true;
    const row = db.prepare('SELECT MAX(round_number) as maxRound FROM rounds').get() as { maxRound: number | null };
    this.roundNumber = (row?.maxRound || 0) + 1;
    this.startWaitingPhase();
  }

  public registerClient(conn: ClientConnection) {
    this.ensureInitialized();
    this.clients.add(conn);
  }

  public unregisterClient(conn: ClientConnection) {
    this.clients.delete(conn);
  }

  public sendToUser(userId: number, event: string, data: unknown) {
    const message = JSON.stringify({ event, data });
    for (const client of this.clients) {
      if (client.userId === userId && client.ws && client.ws.readyState === 1) {
        client.ws.send(message);
      }
    }
  }

  private broadcast(event: string, data: unknown) {
    const message = JSON.stringify({ event, data });
    for (const client of this.clients) {
      if (client.ws && client.ws.readyState === 1) {
        client.ws.send(message);
      }
    }
  }

  private syncServerlessClock() {
    this.ensureInitialized();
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
          const crashElapsedMs = (Math.log(Math.max(1.0, this.crashMultiplier)) / 0.068) * 1000;
          this.finalizeCrash(this.flightStartedAt + crashElapsedMs);
          continue;
        }
        this.currentMultiplier = computed;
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

  private startWaitingPhase() {
    this.phase = 'waiting';
    this.currentMultiplier = 1.0;
    this.serverSeed = crypto.randomBytes(32).toString('hex');
    this.serverSeedHash = crypto.createHash('sha256').update(this.serverSeed).digest('hex');
    this.crashMultiplier = computeCrashMultiplier(this.serverSeed, CLIENT_SEED, this.roundNumber);
    this.waitingEndsAt = Date.now() + WAITING_DURATION_MS;
  }

  private finalizeCrash(atMs = Date.now()) {
    this.phase = 'crashed';
    this.crashedAtMs = atMs;
    const crashedAtIso = new Date(atMs).toISOString();
    const startedAtIso = new Date(this.flightStartedAt || atMs).toISOString();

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
  }

  public getPublicState(userId?: number | null) {
    this.syncServerlessClock();
    const activeBets = db.prepare('SELECT * FROM bets WHERE round_number = ?').all(this.roundNumber);
    const nextRoundBets = userId ? db.prepare('SELECT * FROM bets WHERE round_number = ? AND user_id = ?').all(this.roundNumber + 1, userId) : [];
    const recentHistory = db.prepare('SELECT round_number, crash_multiplier, server_seed_hash, server_seed, client_seed, nonce, started_at, crashed_at FROM rounds ORDER BY round_number DESC LIMIT 40').all();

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

    const user = db.prepare('SELECT balance, is_frozen FROM users WHERE id = ?').get(userId);
    if (!user) return { ok: false, error: 'User account not found.' };
    if (user.is_frozen) return { ok: false, error: 'Account is frozen.' };
    if (user.balance < amount) {
      return { ok: false, error: 'Insufficient ETB balance. Please deposit via Telebirr or CBE.' };
    }

    const existing = db.prepare('SELECT id FROM bets WHERE round_number = ? AND user_id = ? AND panel_index = ?').get(targetRound, userId, panelIndex);
    if (existing) {
      return { ok: false, error: `Bet ${panelIndex} is already active for round #${targetRound}.` };
    }

    db.prepare('UPDATE users SET balance = ROUND(balance - ?, 2) WHERE id = ?').run(amount, userId);
    const info = db.prepare('INSERT INTO bets (round_number, user_id, username, panel_index, amount, auto_cashout, status) VALUES (?, ?, ?, ?, ?, ?, "active")').run(
      targetRound,
      userId,
      username,
      panelIndex,
      amount,
      autoCashout
    );

    const updatedUser = db.prepare('SELECT balance FROM users WHERE id = ?').get(userId);
    const bet = db.prepare('SELECT * FROM bets WHERE id = ?').get(info.lastInsertRowid);

    return { ok: true, bet, newBalance: updatedUser.balance, queued };
  }

  public cancelBet(userId: number, panelIndex: 1 | 2): { ok: true; newBalance: number; roundNumber: number } | { ok: false; error: string } {
    this.syncServerlessClock();
    const minCancelableRound = this.phase === 'waiting' ? this.roundNumber : this.roundNumber + 1;
    const bet = db.prepare("SELECT id, round_number, amount FROM bets WHERE user_id = ? AND panel_index = ? AND round_number >= ? AND status = 'active'").get(userId, panelIndex, minCancelableRound);

    if (!bet) return { ok: false, error: 'No cancellable bet found for this slot.' };

    db.prepare('DELETE FROM bets WHERE id = ?').run(bet.id);
    db.prepare('UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?').run(bet.amount, userId);
    const updatedUser = db.prepare('SELECT balance FROM users WHERE id = ?').get(userId);

    return { ok: true, newBalance: updatedUser.balance, roundNumber: bet.round_number };
  }

  public cashoutBet(userId: number, panelIndex: 1 | 2): { ok: true; bet: ActiveBetRecord; newBalance: number } | { ok: false; error: string } {
    this.syncServerlessClock();
    if (this.phase !== 'flying') {
      return { ok: false, error: 'Cash out is only available while the plane is in flight.' };
    }

    const bet = db.prepare("SELECT * FROM bets WHERE round_number = ? AND user_id = ? AND panel_index = ? AND status = 'active'").get(this.roundNumber, userId, panelIndex);
    if (!bet) {
      return { ok: false, error: 'No active bet in flight for this panel.' };
    }

    const safeMultiplier = Math.max(1.0, Number(this.currentMultiplier.toFixed(2)));
    const payout = Number((bet.amount * safeMultiplier).toFixed(2));

    db.prepare("UPDATE bets SET status = 'cashed_out', cashout_multiplier = ?, payout = ? WHERE id = ?").run(safeMultiplier, payout, bet.id);
    db.prepare('UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?').run(payout, userId);

    const updatedUser = db.prepare('SELECT balance FROM users WHERE id = ?').get(userId);
    const updatedBet = db.prepare('SELECT * FROM bets WHERE id = ?').get(bet.id);

    return { ok: true, bet: updatedBet, newBalance: updatedUser.balance };
  }
}

export const gameEngine = new AviatorGameEngine();

// ==========================================
// 4. EXPRESS APPLICATION SETUP
// ==========================================
export const app = express();
app.set('trust proxy', 1);
app.use(securityHeaders);

// URL Normalization Middleware for Vercel Rewrites
app.use((req, _res, next) => {
  const forwardedUri = (req.headers['x-forwarded-uri'] as string) || (req.headers['x-matched-path'] as string);
  if ((req.url === '/api/index' || req.url.startsWith('/api/index?')) && forwardedUri && !forwardedUri.startsWith('/api/index')) {
    req.url = forwardedUri;
  }

  // Handle ?__vpath= parameter from vercel.json rewrites
  if (req.url.includes('__vpath=')) {
    const [base, search] = req.url.split('?');
    const params = new URLSearchParams(search);
    const vpath = params.get('__vpath');
    if (vpath) {
      params.delete('__vpath');
      const qs = params.toString();
      req.url = `/api/${vpath.replace(/^\/+/, '')}${qs ? `?${qs}` : ''}`;
    }
  }

  // Ensure /api/index/... is cleaned
  if (req.url.startsWith('/api/index/')) {
    req.url = req.url.replace('/api/index/', '/api/');
  }

  next();
});

// Optional CORS
const configuredOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && (configuredOrigins.length === 0 || configuredOrigins.includes('*') || configuredOrigins.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.use(express.json({ limit: '200kb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

const authRateLimit = createRateLimiter('auth', 20, 60 * 1000);
const depositRateLimit = createRateLimiter('deposit', 15, 60 * 1000);
const betRateLimit = createRateLimiter('bet', 80, 60 * 1000);

// Helper functions for user registration
function normalizePhone(input: unknown): string {
  if (typeof input !== 'string') return '';
  let digits = input.trim().replace(/[\s\-().]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('251') && digits.length === 12) {
    digits = '0' + digits.slice(3);
  }
  return digits;
}

function generateAutoUsername(fullName: string): string {
  const firstToken = fullName.trim().split(/\s+/)[0] || '';
  const asciiBase = firstToken.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10);
  const prefix = asciiBase.length >= 2 ? asciiBase : 'Player';

  for (let i = 0; i < 10; i++) {
    const suffix = crypto.randomInt(1000, 9999);
    const candidate = `${prefix}_${suffix}`;
    const taken = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(candidate);
    if (!taken) return candidate;
  }
  return `Player_${crypto.randomBytes(3).toString('hex')}`;
}

function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}

function getClaimedAdmin(): { email: string; password_hash: string } | undefined {
  return db.prepare('SELECT email, password_hash FROM admin_bootstrap WHERE id = 1').get();
}

// Create unified API router
const router = express.Router();

// Health check
router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'production',
  });
});

// User registration
router.post('/auth/register', authRateLimit, (req, res) => {
  const { fullName, phone, password } = req.body || {};
  const cleanFullName = typeof fullName === 'string' ? fullName.trim().replace(/\s+/g, ' ') : '';
  const cleanPhone = normalizePhone(phone);
  const rawPassword = typeof password === 'string' ? password : '';

  if (cleanFullName.length < 2 || cleanFullName.length > 60) {
    res.status(400).json({ error: 'Please enter your full name (2-60 characters).' });
    return;
  }
  if (!/^[0-9]{9,15}$/.test(cleanPhone)) {
    res.status(400).json({ error: 'Please enter a valid phone number (e.g. 0911223344).' });
    return;
  }
  if (rawPassword.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const existingPhone = db.prepare('SELECT id FROM users WHERE phone = ?').get(cleanPhone);
  if (existingPhone) {
    res.status(409).json({ error: 'This phone number is already registered. Please sign in.' });
    return;
  }

  const generatedUsername = generateAutoUsername(cleanFullName);
  const syntheticEmail = `${cleanPhone}@phone.aviator.et`;
  const passwordHash = hashPassword(rawPassword);

  const info = db.prepare(
    'INSERT INTO users (email, username, full_name, phone, password_hash, role, balance) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(syntheticEmail, generatedUsername, cleanFullName, cleanPhone, passwordHash, 'user', 0.0);

  const userId = Number(info.lastInsertRowid);
  const token = signAuthToken({
    sub: userId,
    email: syntheticEmail,
    username: generatedUsername,
    role: 'user',
  });

  logAudit(cleanPhone, 'USER_REGISTERED', 'user', String(userId), `Name: ${cleanFullName}`, getClientIp(req));

  res.status(201).json({
    token,
    user: {
      id: userId,
      email: syntheticEmail,
      username: generatedUsername,
      full_name: cleanFullName,
      phone: cleanPhone,
      role: 'user',
      balance: 0,
    },
  });
});

// User login
router.post('/auth/login', authRateLimit, (req, res) => {
  const { phone, email, identifier, password } = req.body || {};
  const rawIdentifier =
    typeof phone === 'string' && phone.trim()
      ? phone.trim()
      : typeof identifier === 'string' && identifier.trim()
      ? identifier.trim()
      : typeof email === 'string'
      ? email.trim()
      : '';
  const rawPassword = typeof password === 'string' ? password : '';

  const normalizedPhone = normalizePhone(rawIdentifier);
  const lowerId = rawIdentifier.toLowerCase();
  const ip = getClientIp(req);
  const lockKey = `user:${normalizedPhone || lowerId}:${ip}`;

  const lock = checkLoginLockout(lockKey);
  if (lock.locked) {
    res.status(429).json({ error: `Account temporarily locked due to failed logins. Retry in ${lock.retrySeconds}s.` });
    return;
  }

  if (!rawIdentifier || !rawPassword) {
    res.status(400).json({ error: 'Phone number and password are required.' });
    return;
  }

  const user = db.prepare(
    "SELECT id, email, username, full_name, phone, password_hash, role, balance, is_frozen FROM users WHERE (phone != '' AND phone = ?) OR LOWER(email) = ? OR LOWER(username) = ?"
  ).get(normalizedPhone, lowerId, lowerId);

  if (!user || !verifyPassword(rawPassword, user.password_hash)) {
    recordFailedLogin(lockKey, ip);
    res.status(401).json({ error: 'Invalid phone number or password. If you are new, please use "Create Account".' });
    return;
  }

  if (user.is_frozen) {
    res.status(403).json({ error: 'Account has been suspended by an administrator.' });
    return;
  }

  clearFailedLogins(lockKey);
  const token = signAuthToken({
    sub: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
  });

  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      full_name: user.full_name || '',
      phone: user.phone,
      role: user.role,
      balance: user.balance,
    },
  });
});

// Current user profile
router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!req.auth) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  if (req.auth.role === 'admin') {
    res.json({
      user: {
        id: 'admin',
        email: req.auth.email,
        username: 'Administrator',
        role: 'admin',
        balance: 0,
      },
    });
    return;
  }
  const user = db.prepare('SELECT id, email, username, full_name, phone, role, balance FROM users WHERE id = ?').get(req.auth.sub as number);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user });
});

router.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.auth) {
    revokeToken(req.auth.jti, req.auth.exp);
  }
  res.json({ ok: true });
});

// Admin status
router.get('/admin/status', (_req, res) => {
  const envConfigured = isEnvAdminConfigured();
  const claimed = getClaimedAdmin();
  res.json({
    needsSetup: !envConfigured && !claimed,
    adminEmailHint: envConfigured ? DEFAULT_ADMIN_EMAIL : claimed?.email || DEFAULT_ADMIN_EMAIL,
  });
});

// Admin bootstrap
router.post('/admin/bootstrap', authRateLimit, (req, res) => {
  if (isEnvAdminConfigured()) {
    res.status(403).json({ error: 'Administrator credentials are managed via server environment.' });
    return;
  }
  const existing = getClaimedAdmin();
  if (existing) {
    res.status(403).json({ error: 'Administrator account has already been claimed.' });
    return;
  }

  const { email, password } = req.body || {};
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const rawPassword = typeof password === 'string' ? password : '';

  if (!ALLOWED_ADMIN_EMAILS.includes(cleanEmail)) {
    res.status(403).json({ error: `Admin access is restricted to authorized accounts.` });
    return;
  }
  if (rawPassword.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }

  const passwordHash = hashPassword(rawPassword);
  db.prepare('INSERT INTO admin_bootstrap (id, email, password_hash) VALUES (1, ?, ?)').run(cleanEmail, passwordHash);

  logAudit(cleanEmail, 'ADMIN_BOOTSTRAPPED', 'admin', '1', 'Initial admin credentials set', getClientIp(req));

  const token = signAuthToken(
    { sub: 'admin', email: cleanEmail, username: 'Administrator', role: 'admin' },
    60 * 60 * 6
  );

  res.status(201).json({
    token,
    user: { id: 'admin', email: cleanEmail, username: 'Administrator', role: 'admin', balance: 0 },
  });
});

// Admin login
router.post('/admin/login', authRateLimit, (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const rawPassword = typeof password === 'string' ? password : '';
  const ip = getClientIp(req);
  const lockKey = `admin:${ip}`;

  const lock = checkLoginLockout(lockKey);
  if (lock.locked) {
    res.status(429).json({ error: `Admin login locked due to repeated failures. Retry in ${lock.retrySeconds}s.` });
    return;
  }

  let valid = false;
  if (isEnvAdminConfigured()) {
    const envPass = process.env.ADMIN_PASSWORD!.trim();
    const emailMatches = ALLOWED_ADMIN_EMAILS.some((allowed) => constantTimeEqualStr(cleanEmail, allowed));
    valid = emailMatches && constantTimeEqualStr(rawPassword, envPass);
  }

  if (!valid) {
    const claimed = getClaimedAdmin();
    if (claimed) {
      const emailMatches = ALLOWED_ADMIN_EMAILS.some((allowed) => constantTimeEqualStr(cleanEmail, allowed)) || constantTimeEqualStr(cleanEmail, claimed.email);
      valid = emailMatches && verifyPassword(rawPassword, claimed.password_hash);
    }
  }

  if (!valid) {
    recordFailedLogin(lockKey, ip);
    res.status(401).json({ error: 'Invalid administrator credentials.' });
    return;
  }

  clearFailedLogins(lockKey);
  logAudit(cleanEmail, 'ADMIN_LOGIN_SUCCESS', 'admin', '1', 'Verified admin session issued', ip);

  const token = signAuthToken(
    { sub: 'admin', email: cleanEmail, username: 'Administrator', role: 'admin' },
    60 * 60 * 6
  );

  res.json({
    token,
    user: { id: 'admin', email: cleanEmail, username: 'Administrator', role: 'admin', balance: 0 },
  });
});

// Aviator Game State & Analytics
router.get('/game/state', (req, res) => {
  const token = extractBearerToken(req);
  const auth = token ? verifyAuthToken(token) : null;
  const userId = auth && typeof auth.sub === 'number' ? auth.sub : null;
  res.json(gameEngine.getPublicState(userId));
});

router.get('/game/my-bets', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!req.auth || typeof req.auth.sub !== 'number') {
    res.json({ bets: [] });
    return;
  }
  const bets = db.prepare('SELECT * FROM bets WHERE user_id = ?').all(req.auth.sub);
  res.json({ bets });
});

router.get('/game/top-bets', (_req, res) => {
  const top = db.prepare("SELECT * FROM bets WHERE status = 'cashed_out'").all();
  res.json({ bets: top });
});

router.get('/game/analytics', (_req, res) => {
  const rounds = db.prepare('SELECT round_number, crash_multiplier, server_seed, server_seed_hash, client_seed, nonce, started_at, crashed_at FROM rounds ORDER BY round_number DESC LIMIT 120').all();
  const totalRoundsRow = db.prepare('SELECT COUNT(*) as total FROM rounds').get() as { total: number };

  if (rounds.length === 0) {
    res.json({ rounds: [], summary: null });
    return;
  }

  const values = rounds.map((r) => r.crash_multiplier);
  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((acc, v) => acc + v, 0);
  const avg = Number((sum / values.length).toFixed(2));
  const median =
    sorted.length % 2 === 0
      ? Number(((sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2).toFixed(2))
      : sorted[Math.floor(sorted.length / 2)];
  const max = Math.max(...values);
  const min = Math.min(...values);

  const distribution = {
    under1_5: values.filter((v) => v < 1.5).length,
    between1_5_2: values.filter((v) => v >= 1.5 && v < 2.0).length,
    between2_5: values.filter((v) => v >= 2.0 && v < 5.0).length,
    between5_10: values.filter((v) => v >= 5.0 && v < 10.0).length,
    over10: values.filter((v) => v >= 10.0).length,
  };

  let currentLowStreak = 0;
  for (const v of values) {
    if (v < 2.0) currentLowStreak += 1;
    else break;
  }

  let maxLowStreak = 0;
  let running = 0;
  for (const v of values) {
    if (v < 2.0) {
      running += 1;
      if (running > maxLowStreak) maxLowStreak = running;
    } else {
      running = 0;
    }
  }

  let roundsSince10x = 0;
  for (const v of values) {
    if (v >= 10.0) break;
    roundsSince10x += 1;
  }

  res.json({
    rounds,
    summary: {
      totalRounds: totalRoundsRow.total,
      sampleSize: rounds.length,
      avgMultiplier: avg,
      medianMultiplier: median,
      maxMultiplier: max,
      minMultiplier: min,
      currentLowStreak,
      maxLowStreak,
      roundsSince10x,
      over2xRate: Number(((values.filter((v) => v >= 2.0).length / values.length) * 100).toFixed(1)),
      over10xRate: Number(((distribution.over10 / values.length) * 100).toFixed(1)),
      distribution,
    },
  });
});

router.post('/game/bet', requireAuth, betRateLimit, (req: AuthenticatedRequest, res) => {
  if (!req.auth || req.auth.role !== 'user' || typeof req.auth.sub !== 'number') {
    res.status(403).json({ error: 'Only player accounts can place bets.' });
    return;
  }
  const { panelIndex, amount, autoCashout } = req.body || {};
  const panel = panelIndex === 2 ? 2 : 1;
  const result = gameEngine.placeBet(
    req.auth.sub,
    req.auth.username,
    panel,
    Number(amount),
    autoCashout === null || autoCashout === undefined || autoCashout === '' ? null : Number(autoCashout)
  );
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json(result);
});

router.post('/game/cancel-bet', requireAuth, betRateLimit, (req: AuthenticatedRequest, res) => {
  if (!req.auth || req.auth.role !== 'user' || typeof req.auth.sub !== 'number') {
    res.status(403).json({ error: 'Only player accounts can cancel bets.' });
    return;
  }
  const panel = req.body?.panelIndex === 2 ? 2 : 1;
  const result = gameEngine.cancelBet(req.auth.sub, panel);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json(result);
});

router.post('/game/cashout', requireAuth, betRateLimit, (req: AuthenticatedRequest, res) => {
  if (!req.auth || req.auth.role !== 'user' || typeof req.auth.sub !== 'number') {
    res.status(403).json({ error: 'Only player accounts can cash out.' });
    return;
  }
  const panel = req.body?.panelIndex === 2 ? 2 : 1;
  const result = gameEngine.cashoutBet(req.auth.sub, panel);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json(result);
});

// Payments & Deposits
router.get('/payments/methods', (_req, res) => {
  const methods = db.prepare('SELECT * FROM payment_settings').all();
  res.json({ methods });
});

router.get('/deposits/my', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!req.auth || typeof req.auth.sub !== 'number') {
    res.json({ deposits: [] });
    return;
  }
  const deposits = db.prepare('SELECT * FROM deposits WHERE user_id = ?').all(req.auth.sub);
  res.json({ deposits });
});

router.post(
  '/deposits',
  requireAuth,
  depositRateLimit,
  upload.single('screenshot'),
  (req: AuthenticatedRequest, res) => {
    if (!req.auth || req.auth.role !== 'user' || typeof req.auth.sub !== 'number') {
      res.status(403).json({ error: 'Please sign in with a player account to deposit.' });
      return;
    }

    const method = req.body?.method === 'cbe' ? 'cbe' : req.body?.method === 'telebirr' ? 'telebirr' : '';
    const amount = Number(Number(req.body?.amount).toFixed(2));
    const rawRef = typeof req.body?.referenceId === 'string' ? req.body.referenceId.trim().toUpperCase() : '';
    const referenceId =
      rawRef || `${method.toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const senderAccount = typeof req.body?.senderAccount === 'string' ? req.body.senderAccount.trim() : '';
    const rawSenderName = typeof req.body?.senderName === 'string' ? req.body.senderName.trim() : '';
    const senderName = (rawSenderName || req.auth.username || req.auth.email).slice(0, 80);

    if (!method) {
      res.status(400).json({ error: 'Payment method must be telebirr or cbe.' });
      return;
    }
    if (!Number.isFinite(amount) || amount < 50 || amount > 500000) {
      res.status(400).json({ error: 'Deposit amount must be between 50 ETB and 500,000 ETB.' });
      return;
    }
    if (referenceId.length < 4 || referenceId.length > 64 || !/^[A-Z0-9_-]+$/.test(referenceId)) {
      res.status(400).json({ error: 'Valid transaction reference ID is required.' });
      return;
    }
    if (senderAccount.length < 4 || senderAccount.length > 40) {
      res.status(400).json({ error: 'Sender phone or CBE account number is required.' });
      return;
    }
    if (senderName.length < 2 || senderName.length > 80) {
      res.status(400).json({ error: 'Sender full name is required.' });
      return;
    }

    if (!req.file || !req.file.buffer) {
      res.status(400).json({ error: 'Payment receipt screenshot (PNG, JPG, or WEBP) is required.' });
      return;
    }

    const detected = detectImageMagicBytes(req.file.buffer);
    if (!detected.valid) {
      logAudit(req.auth.email, 'REJECTED_INVALID_UPLOAD', 'deposit', '', 'Invalid image magic bytes', getClientIp(req));
      res.status(400).json({ error: 'Invalid image file. Only PNG, JPEG, or WEBP screenshots are permitted.' });
      return;
    }

    const dupRef = db.prepare('SELECT id FROM deposits WHERE reference_id = ?').get(referenceId);
    if (dupRef) {
      res.status(409).json({ error: 'This transaction reference ID has already been submitted.' });
      return;
    }

    const safeFilename = `${crypto.randomUUID()}.${detected.ext}`;
    const targetPath = resolveSafeUploadPath(safeFilename);
    if (targetPath) {
      try {
        fs.writeFileSync(targetPath, req.file.buffer);
      } catch {
        // Non-fatal if serverless disk is full
      }
    }

    const screenshotBase64 = req.file.buffer.toString('base64');

    const info = db.prepare(
      `INSERT INTO deposits (user_id, username, user_email, method, amount, reference_id, sender_account, sender_name, screenshot_filename, screenshot_mime, screenshot_data, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
    ).run(
      req.auth.sub,
      req.auth.username,
      req.auth.email,
      method,
      amount,
      referenceId,
      senderAccount,
      senderName,
      safeFilename,
      detected.mime,
      screenshotBase64
    );

    logAudit(req.auth.email, 'DEPOSIT_SUBMITTED', 'deposit', String(info.lastInsertRowid), `${method.toUpperCase()} ${amount} ETB Ref:${referenceId}`, getClientIp(req));

    res.status(201).json({
      deposit: {
        id: Number(info.lastInsertRowid),
        method,
        amount,
        reference_id: referenceId,
        sender_account: senderAccount,
        sender_name: senderName,
        status: 'pending',
        created_at: new Date().toISOString(),
      },
    });
  }
);

router.get('/deposits/:id/screenshot', requireAuth, (req: AuthenticatedRequest, res) => {
  const depositId = Number(req.params.id);
  const dep = db.prepare('SELECT * FROM deposits WHERE id = ?').get(depositId);
  if (!dep) {
    res.status(404).json({ error: 'Deposit not found.' });
    return;
  }
  if (req.auth?.role !== 'admin' && req.auth?.sub !== dep.user_id) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cache-Control', 'no-store');

  if (dep.screenshot_data) {
    const imgBuf = Buffer.from(dep.screenshot_data, 'base64');
    res.setHeader('Content-Type', dep.screenshot_mime || 'image/jpeg');
    res.setHeader('Content-Disposition', 'inline');
    res.send(imgBuf);
    return;
  }

  const safePath = resolveSafeUploadPath(dep.screenshot_filename);
  if (!safePath || !fs.existsSync(safePath)) {
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200">
      <rect width="400" height="200" fill="#1e293b"/>
      <text x="50%" y="45%" text-anchor="middle" fill="#f8fafc" font-size="16" font-family="sans-serif">Receipt Ref: ${dep.reference_id}</text>
      <text x="50%" y="65%" text-anchor="middle" fill="#94a3b8" font-size="14" font-family="sans-serif">Amount: ${dep.amount} ETB (${dep.method?.toUpperCase()})</text>
    </svg>`);
    return;
  }

  res.setHeader('Content-Type', dep.screenshot_mime || 'image/jpeg');
  res.setHeader('Content-Disposition', 'inline');
  fs.createReadStream(safePath).pipe(res);
});

// Admin Deposits Management
router.get('/admin/deposits', requireAdmin, (req, res) => {
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
  const rows = db.prepare('SELECT * FROM deposits WHERE d.status = ?').all(statusFilter);
  const stats = db.prepare('SELECT COUNT(CASE WHEN status FROM deposits').get();
  res.json({ deposits: rows, stats });
});

router.post('/admin/deposits/:id/approve', requireAdmin, (req: AuthenticatedRequest, res) => {
  const depositId = Number(req.params.id);
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : 'Verified and approved';

  const dep = db.prepare('SELECT * FROM deposits WHERE id = ?').get(depositId);
  if (!dep) {
    res.status(404).json({ error: 'Deposit not found.' });
    return;
  }
  if (dep.status !== 'pending') {
    res.status(409).json({ error: `Deposit is already ${dep.status}.` });
    return;
  }

  db.prepare("UPDATE deposits SET status = 'approved', admin_note = ?, reviewed_by = ? WHERE id = ?").run(note, req.auth!.email, depositId);
  db.prepare('UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?').run(dep.amount, dep.user_id);
  const userRow = db.prepare('SELECT balance FROM users WHERE id = ?').get(dep.user_id);

  logAudit(req.auth!.email, 'DEPOSIT_APPROVED', 'deposit', String(depositId), `Credited ${dep.amount} ETB Ref:${dep.reference_id}`, getClientIp(req));

  res.json({ ok: true, newUserBalance: userRow?.balance ?? 0 });
});

router.post('/admin/deposits/:id/reject', requireAdmin, (req: AuthenticatedRequest, res) => {
  const depositId = Number(req.params.id);
  const note = typeof req.body?.note === 'string' && req.body.note.trim() ? req.body.note.trim().slice(0, 200) : 'Receipt could not be verified';

  const dep = db.prepare('SELECT * FROM deposits WHERE id = ?').get(depositId);
  if (!dep) {
    res.status(404).json({ error: 'Deposit not found.' });
    return;
  }
  if (dep.status !== 'pending') {
    res.status(409).json({ error: `Deposit is already ${dep.status}.` });
    return;
  }

  db.prepare("UPDATE deposits SET status = 'rejected', admin_note = ?, reviewed_by = ? WHERE id = ?").run(note, req.auth!.email, depositId);
  logAudit(req.auth!.email, 'DEPOSIT_REJECTED', 'deposit', String(depositId), `Rejected ${dep.amount} ETB Ref:${dep.reference_id}`, getClientIp(req));

  res.json({ ok: true });
});

router.put('/admin/payment-settings', requireAdmin, (req: AuthenticatedRequest, res) => {
  const method = req.body?.method === 'cbe' ? 'cbe' : req.body?.method === 'telebirr' ? 'telebirr' : '';
  const accountNumber = typeof req.body?.accountNumber === 'string' ? req.body.accountNumber.trim() : '';
  const accountName = typeof req.body?.accountName === 'string' ? req.body.accountName.trim() : '';
  const instructions = typeof req.body?.instructions === 'string' ? req.body.instructions.trim() : '';

  if (!method || accountNumber.length < 4 || accountName.length < 2) {
    res.status(400).json({ error: 'Valid method, account number, and account name are required.' });
    return;
  }

  db.prepare('UPDATE payment_settings SET account_number = ?, account_name = ?, instructions = ? WHERE method = ?').run(accountNumber, accountName, instructions, method);
  logAudit(req.auth!.email, 'PAYMENT_SETTINGS_UPDATED', 'payment_settings', method, `${accountName} (${accountNumber})`, getClientIp(req));

  res.json({ ok: true });
});

router.get('/admin/users', requireAdmin, (_req, res) => {
  const users = db.prepare('SELECT * FROM users').all();
  res.json({ users });
});

router.post('/admin/users/:id/toggle-freeze', requireAdmin, (req: AuthenticatedRequest, res) => {
  const userId = Number(req.params.id);
  const user = db.prepare('SELECT id, email, is_frozen FROM users WHERE id = ?').get(userId);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const nextFrozen = user.is_frozen ? 0 : 1;
  db.prepare('UPDATE users SET is_frozen = ? WHERE id = ?').run(nextFrozen, userId);

  logAudit(req.auth!.email, nextFrozen ? 'USER_FROZEN' : 'USER_UNFROZEN', 'user', String(userId), `User: ${user.email}`, getClientIp(req));

  res.json({ ok: true, is_frozen: nextFrozen });
});

router.get('/admin/audit-logs', requireAdmin, (_req, res) => {
  const logs = db.prepare('SELECT * FROM audit_logs').all();
  res.json({ logs });
});

// MOUNT ROUTER AT BOTH /api AND ROOT /
app.use('/api', router);
app.use('/', router);

// Error handlers
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
    res.status(400).json({ error: 'Screenshot file size must not exceed 5 MB.' });
    return;
  }
  console.error('Unhandled API error:', err);
  const message = err instanceof Error ? err.message : 'Internal server error.';
  res.status(500).json({ error: message });
});

// Serverless Handler Entrypoint for Vercel
export default function handler(req: any, res: any) {
  return app(req, res);
}
