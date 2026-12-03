import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : process.env.VERCEL
    ? path.join('/tmp', 'aviator-data')
    : path.resolve(process.cwd(), 'data');

export const UPLOAD_DIR = path.resolve(DATA_DIR, 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

export interface DbRunResult {
  changes: number;
  lastInsertRowid: number | bigint;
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

const DB_PATH = path.join(DATA_DIR, 'aviator.db');
const require = createRequire(import.meta.url);

let rawDb: DbAdapter | null = null;
let schemaInitialized = false;
let initPromise: Promise<void> | null = null;

// Try synchronous native node:sqlite first (Node 22.13+ and AI Studio)
try {
  const sqliteMod = require('node:sqlite') as {
    DatabaseSync: new (filename: string) => DbAdapter;
  };
  rawDb = new sqliteMod.DatabaseSync(DB_PATH);
} catch {
  rawDb = null;
}

// Compute provably fair crash multiplier from cryptographic seeds
export function computeCrashMultiplier(serverSeed: string, clientSeed: string, nonce: number): number {
  const hmac = crypto.createHmac('sha256', serverSeed).update(`${clientSeed}:${nonce}`).digest('hex');
  // 3% house edge (1 in 33 rounds crashes immediately at 1.00x)
  const hInt = parseInt(hmac.slice(0, 13), 16);
  if (hInt % 33 === 0) {
    return 1.0;
  }
  const e = Math.pow(2, 52);
  const result = Math.floor((100 * e - hInt) / (e - hInt)) / 100;
  return Math.max(1.0, Math.min(1000.0, Number(result.toFixed(2))));
}

function initializeSchemaAndSeeds(adapter: DbAdapter) {
  if (schemaInitialized) return;
  schemaInitialized = true;

  adapter.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL DEFAULT '',
      phone TEXT DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      balance REAL NOT NULL DEFAULT 0.00,
      is_frozen INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_bootstrap (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      claimed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rounds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      round_number INTEGER NOT NULL UNIQUE,
      crash_multiplier REAL NOT NULL,
      server_seed TEXT NOT NULL,
      server_seed_hash TEXT NOT NULL,
      client_seed TEXT NOT NULL,
      nonce INTEGER NOT NULL,
      started_at TEXT NOT NULL,
      crashed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      round_number INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      username TEXT NOT NULL,
      panel_index INTEGER NOT NULL,
      amount REAL NOT NULL,
      auto_cashout REAL,
      cashout_multiplier REAL,
      payout REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS deposits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      username TEXT NOT NULL,
      user_email TEXT NOT NULL,
      method TEXT NOT NULL,
      amount REAL NOT NULL,
      reference_id TEXT NOT NULL UNIQUE,
      sender_account TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      screenshot_filename TEXT NOT NULL,
      screenshot_mime TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      admin_note TEXT DEFAULT '',
      reviewed_by TEXT DEFAULT '',
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS payment_settings (
      method TEXT PRIMARY KEY,
      account_number TEXT NOT NULL,
      account_name TEXT NOT NULL,
      instructions TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT '',
      target_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS revoked_tokens (
      jti TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_bets_round ON bets(round_number);
    CREATE INDEX IF NOT EXISTS idx_bets_user ON bets(user_id);
    CREATE INDEX IF NOT EXISTS idx_deposits_status ON deposits(status);
    CREATE INDEX IF NOT EXISTS idx_deposits_user ON deposits(user_id);
    CREATE INDEX IF NOT EXISTS idx_rounds_number ON rounds(round_number DESC);
    CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
  `);

  // Safe migration for existing databases missing full_name column
  const userCols = adapter.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'full_name')) {
    adapter.exec("ALTER TABLE users ADD COLUMN full_name TEXT NOT NULL DEFAULT ''");
  }

  // Seed default Telebirr & CBE Bank merchant settings if empty
  const paymentCount = adapter.prepare('SELECT COUNT(*) as cnt FROM payment_settings').get() as { cnt: number };
  if (paymentCount.cnt === 0) {
    const insertSetting = adapter.prepare(
      'INSERT INTO payment_settings (method, account_number, account_name, instructions) VALUES (?, ?, ?, ?)'
    );
    insertSetting.run(
      'telebirr',
      '0911 24 88 90',
      'Aviator Ethiopia Merchant',
      'Open telebirr SuperApp -> Send Money -> Enter Merchant Phone -> Confirm ETB amount -> Screenshot the confirmation receipt with Transaction ID.'
    );
    insertSetting.run(
      'cbe',
      '1000 4829 10547',
      'Aviator Ethiopia PLC',
      'Open CBE Birr or CBE Mobile Banking -> Transfer to CBE Account -> Enter Account 1000482910547 -> Screenshot the FT Reference receipt.'
    );
  }

  // Seed initial provably fair cryptographic round history if rounds table is empty
  const roundCount = adapter.prepare('SELECT COUNT(*) as cnt FROM rounds').get() as { cnt: number };
  if (roundCount.cnt === 0) {
    const insertRound = adapter.prepare(`
      INSERT INTO rounds (round_number, crash_multiplier, server_seed, server_seed_hash, client_seed, nonce, started_at, crashed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const now = Date.now();
    const baseClientSeed = 'aviator-ethiopia-provably-fair-v1';
    adapter.exec('BEGIN IMMEDIATE');
    try {
      for (let i = 1; i <= 40; i++) {
        const serverSeed = crypto.randomBytes(32).toString('hex');
        const serverSeedHash = crypto.createHash('sha256').update(serverSeed).digest('hex');
        const crash = computeCrashMultiplier(serverSeed, baseClientSeed, i);
        const started = new Date(now - (41 - i) * 20000).toISOString();
        const crashed = new Date(now - (41 - i) * 20000 + 8000).toISOString();
        insertRound.run(i, crash, serverSeed, serverSeedHash, baseClientSeed, i, started, crashed);
      }
      adapter.exec('COMMIT');
    } catch (err) {
      adapter.exec('ROLLBACK');
      throw err;
    }
  }
}

async function createSqlJsAdapter(): Promise<DbAdapter> {
  const initSqlJs = require('sql.js/dist/sql-wasm-inline.js') as () => Promise<{
    Database: new (data?: ArrayLike<number>) => {
      exec(sql: string): void;
      prepare(sql: string): {
        bind(params?: unknown[]): void;
        step(): boolean;
        getAsObject(): Record<string, unknown>;
        free(): void;
      };
      getRowsModified(): number;
      export(): Uint8Array;
    };
  }>;

  const SQL = await initSqlJs();
  const initialBytes = fs.existsSync(DB_PATH) ? fs.readFileSync(DB_PATH) : undefined;
  const sqlDb = initialBytes ? new SQL.Database(initialBytes) : new SQL.Database();
  let inTransaction = false;

  const persist = () => {
    if (inTransaction) return;
    try {
      const exported = sqlDb.export();
      fs.writeFileSync(DB_PATH, Buffer.from(exported));
    } catch {
      // Non-fatal persistence guard in ephemeral serverless containers
    }
  };

  const normalizeBind = (params: unknown[]) =>
    params.map((p) => (p === undefined ? null : p));

  return {
    exec(sql: string) {
      const trimmed = sql.trim().toUpperCase();
      if (trimmed.startsWith('BEGIN')) {
        inTransaction = true;
        sqlDb.exec('BEGIN TRANSACTION');
        return;
      }
      if (trimmed === 'COMMIT') {
        sqlDb.exec('COMMIT');
        inTransaction = false;
        persist();
        return;
      }
      if (trimmed === 'ROLLBACK') {
        try {
          sqlDb.exec('ROLLBACK');
        } catch {
          // Ignore if no active transaction
        }
        inTransaction = false;
        return;
      }
      const sanitized = sql.replace(/PRAGMA\s+journal_mode\s*=\s*WAL\s*;/gi, '');
      if (sanitized.trim()) {
        sqlDb.exec(sanitized);
        persist();
      }
    },
    prepare(sql: string): DbStatement {
      return {
        get(...params: unknown[]) {
          const stmt = sqlDb.prepare(sql);
          try {
            if (params.length > 0) stmt.bind(normalizeBind(params));
            return stmt.step() ? stmt.getAsObject() : undefined;
          } finally {
            stmt.free();
          }
        },
        all(...params: unknown[]) {
          const stmt = sqlDb.prepare(sql);
          const rows: unknown[] = [];
          try {
            if (params.length > 0) stmt.bind(normalizeBind(params));
            while (stmt.step()) {
              rows.push(stmt.getAsObject());
            }
            return rows;
          } finally {
            stmt.free();
          }
        },
        run(...params: unknown[]): DbRunResult {
          const stmt = sqlDb.prepare(sql);
          try {
            if (params.length > 0) stmt.bind(normalizeBind(params));
            stmt.step();
          } finally {
            stmt.free();
          }
          const changes = sqlDb.getRowsModified();
          const idStmt = sqlDb.prepare('SELECT last_insert_rowid() as id');
          let lastInsertRowid = 0;
          try {
            if (idStmt.step()) {
              lastInsertRowid = Number((idStmt.getAsObject() as { id?: number }).id || 0);
            }
          } finally {
            idStmt.free();
          }
          persist();
          return { changes, lastInsertRowid };
        },
      };
    },
  };
}

export async function ensureDbReady(): Promise<void> {
  if (rawDb) {
    initializeSchemaAndSeeds(rawDb);
    return;
  }
  if (!initPromise) {
    initPromise = (async () => {
      rawDb = await createSqlJsAdapter();
      initializeSchemaAndSeeds(rawDb);
    })();
  }
  return initPromise;
}

function getReadyDbSync(): DbAdapter {
  if (!rawDb) {
    throw new Error('Database not yet initialized. Ensure ensureDbReady() has resolved.');
  }
  initializeSchemaAndSeeds(rawDb);
  return rawDb;
}

export const db: DbAdapter = {
  exec(sql: string) {
    getReadyDbSync().exec(sql);
  },
  prepare(sql: string): DbStatement {
    return getReadyDbSync().prepare(sql);
  },
};

export function logAudit(
  actorEmail: string,
  action: string,
  targetType = '',
  targetId = '',
  details = '',
  ipAddress = ''
) {
  try {
    db.prepare(
      'INSERT INTO audit_logs (actor_email, action, target_type, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(actorEmail, action, targetType, targetId, details, ipAddress);
  } catch {
    // Non-fatal audit logging guard
  }
}
