import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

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

try {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
} catch {
  // Ignore
}

const MEM_STORE: Record<string, any[]> = {
  users: [],
  admin_bootstrap: [],
  rounds: [],
  bets: [],
  deposits: [],
  payment_settings: [
    { method: 'telebirr', account_number: '0911 24 88 90', account_name: 'Aviator Ethiopia Merchant', instructions: 'Open telebirr SuperApp -> Send Money -> Enter Merchant Phone.' },
    { method: 'cbe', account_number: '1000 4829 10547', account_name: 'Aviator Ethiopia PLC', instructions: 'Open CBE Mobile Banking -> Transfer to CBE Account.' }
  ],
  audit_logs: [],
  revoked_tokens: []
};

export interface DbRunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface DbStatement {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): DbRunResult;
}

export interface DbAdapter {
  exec(sql: string): void;
  prepare(sql: string): DbStatement;
}

// Seed admin bootstrap and initial payment methods & rounds
export function computeCrashMultiplier(serverSeed: string, clientSeed: string, nonce: number): number {
  const hmac = crypto.createHmac('sha256', serverSeed).update(`${clientSeed}:${nonce}`).digest('hex');
  const hInt = parseInt(hmac.slice(0, 13), 16);
  if (hInt % 33 === 0) return 1.0;
  const e = Math.pow(2, 52);
  const result = Math.floor((100 * e - hInt) / (e - hInt)) / 100;
  return Math.max(1.0, Math.min(1000.0, Number(result.toFixed(2))));
}

// Seed initial rounds if empty
if (MEM_STORE.rounds.length === 0) {
  const now = Date.now();
  const baseClientSeed = 'aviator-ethiopia-provably-fair-v1';
  for (let i = 1; i <= 40; i++) {
    const serverSeed = crypto.randomBytes(32).toString('hex');
    const serverSeedHash = crypto.createHash('sha256').update(serverSeed).digest('hex');
    const crash = computeCrashMultiplier(serverSeed, baseClientSeed, i);
    MEM_STORE.rounds.push({
      id: i,
      round_number: i,
      crash_multiplier: crash,
      server_seed: serverSeed,
      server_seed_hash: serverSeedHash,
      client_seed: baseClientSeed,
      nonce: i,
      started_at: new Date(now - (41 - i) * 20000).toISOString(),
      crashed_at: new Date(now - (41 - i) * 20000 + 8000).toISOString()
    });
  }
}

export const db: DbAdapter = {
  exec(_sql: string) {
    // No-op for sqlite pragmas/transactions in pure fallback mode
  },
  prepare(sql: string): DbStatement {
    const clean = sql.trim().toLowerCase();
    return {
      get(...params: unknown[]): unknown {
        if (clean.includes('from users where') || clean.includes('from users u')) {
          const val = params[0];
          const found = MEM_STORE.users.find(u => u.phone === val || u.email === val || u.username === val || u.id === val);
          return found;
        }
        if (clean.includes('from admin_bootstrap')) {
          return MEM_STORE.admin_bootstrap[0];
        }
        if (clean.includes('select count(*) as cnt from payment_settings')) {
          return { cnt: MEM_STORE.payment_settings.length };
        }
        if (clean.includes('select count(*) as cnt from rounds')) {
          return { cnt: MEM_STORE.rounds.length };
        }
        if (clean.includes('max(round_number)')) {
          const max = MEM_STORE.rounds.reduce((m, r) => Math.max(m, r.round_number), 0);
          return { maxRound: max };
        }
        if (clean.includes('from deposits where')) {
          return MEM_STORE.deposits.find(d => d.id === params[0] || d.reference_id === params[0]);
        }
        return undefined;
      },
      all(...params: unknown[]): unknown[] {
        if (clean.includes('from payment_settings')) {
          return MEM_STORE.payment_settings;
        }
        if (clean.includes('from rounds')) {
          return [...MEM_STORE.rounds].sort((a, b) => b.round_number - a.round_number);
        }
        if (clean.includes('from users')) {
          return MEM_STORE.users;
        }
        if (clean.includes('from deposits')) {
          return MEM_STORE.deposits;
        }
        if (clean.includes('from audit_logs')) {
          return MEM_STORE.audit_logs;
        }
        if (clean.includes('table_info')) {
          return [{ name: 'full_name' }];
        }
        return [];
      },
      run(...params: unknown[]): DbRunResult {
        if (clean.startsWith('insert into users')) {
          const newUser = {
            id: MEM_STORE.users.length + 1,
            email: params[0],
            username: params[1],
            full_name: params[2] || '',
            phone: params[3] || '',
            password_hash: params[4],
            role: params[5] || 'user',
            balance: params[6] || 0.0,
            is_frozen: 0,
            created_at: new Date().toISOString()
          };
          MEM_STORE.users.push(newUser);
          return { changes: 1, lastInsertRowid: newUser.id };
        }
        if (clean.startsWith('insert into admin_bootstrap')) {
          MEM_STORE.admin_bootstrap[0] = { email: params[0], password_hash: params[1] };
          return { changes: 1, lastInsertRowid: 1 };
        }
        if (clean.startsWith('insert into deposits')) {
          const newDep = {
            id: MEM_STORE.deposits.length + 1,
            user_id: params[0],
            username: params[1],
            user_email: params[2],
            method: params[3],
            amount: params[4],
            reference_id: params[5],
            sender_account: params[6],
            sender_name: params[7],
            screenshot_filename: params[8],
            screenshot_mime: params[9],
            status: 'pending',
            created_at: new Date().toISOString()
          };
          MEM_STORE.deposits.push(newDep);
          return { changes: 1, lastInsertRowid: newDep.id };
        }
        if (clean.startsWith('update users')) {
          return { changes: 1, lastInsertRowid: 1 };
        }
        return { changes: 1, lastInsertRowid: 1 };
      }
    };
  }
};

export async function ensureDbReady(): Promise<void> {
  // Always ready in fallback mode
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
    created_at: new Date().toISOString()
  });
}
