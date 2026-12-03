var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// server/app.ts
var app_exports = {};
__export(app_exports, {
  app: () => app
});
module.exports = __toCommonJS(app_exports);
var import_node_crypto4 = __toESM(require("node:crypto"), 1);
var import_node_fs3 = __toESM(require("node:fs"), 1);
var import_express = __toESM(require("express"), 1);
var import_multer = __toESM(require("multer"), 1);

// server/db.ts
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var import_node_crypto = __toESM(require("node:crypto"), 1);
function resolveWritableDataDir() {
  if (process.env.DATA_DIR) {
    return import_node_path.default.resolve(process.env.DATA_DIR);
  }
  if (process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return import_node_path.default.join("/tmp", "aviator-data");
  }
  const localDir = import_node_path.default.resolve(process.cwd(), "data");
  try {
    if (!import_node_fs.default.existsSync(localDir)) {
      import_node_fs.default.mkdirSync(localDir, { recursive: true });
    }
    import_node_fs.default.accessSync(localDir, import_node_fs.default.constants.W_OK);
    return localDir;
  } catch {
    return import_node_path.default.join("/tmp", "aviator-data");
  }
}
var DATA_DIR = resolveWritableDataDir();
var UPLOAD_DIR = import_node_path.default.resolve(DATA_DIR, "uploads");
try {
  if (!import_node_fs.default.existsSync(DATA_DIR)) {
    import_node_fs.default.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!import_node_fs.default.existsSync(UPLOAD_DIR)) {
    import_node_fs.default.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
} catch {
}
var DB_PATH = import_node_path.default.join(DATA_DIR, "aviator.db");
var rawDb = null;
var schemaInitialized = false;
var initPromise = null;
function computeCrashMultiplier(serverSeed, clientSeed, nonce) {
  const hmac = import_node_crypto.default.createHmac("sha256", serverSeed).update(`${clientSeed}:${nonce}`).digest("hex");
  const hInt = parseInt(hmac.slice(0, 13), 16);
  if (hInt % 33 === 0) {
    return 1;
  }
  const e = Math.pow(2, 52);
  const result = Math.floor((100 * e - hInt) / (e - hInt)) / 100;
  return Math.max(1, Math.min(1e3, Number(result.toFixed(2))));
}
function initializeSchemaAndSeeds(adapter) {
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
  const userCols = adapter.prepare("PRAGMA table_info(users)").all();
  if (!userCols.some((c) => c.name === "full_name")) {
    adapter.exec("ALTER TABLE users ADD COLUMN full_name TEXT NOT NULL DEFAULT ''");
  }
  const paymentCount = adapter.prepare("SELECT COUNT(*) as cnt FROM payment_settings").get();
  if (paymentCount.cnt === 0) {
    const insertSetting = adapter.prepare(
      "INSERT INTO payment_settings (method, account_number, account_name, instructions) VALUES (?, ?, ?, ?)"
    );
    insertSetting.run(
      "telebirr",
      "0911 24 88 90",
      "Aviator Ethiopia Merchant",
      "Open telebirr SuperApp -> Send Money -> Enter Merchant Phone -> Confirm ETB amount -> Screenshot the confirmation receipt with Transaction ID."
    );
    insertSetting.run(
      "cbe",
      "1000 4829 10547",
      "Aviator Ethiopia PLC",
      "Open CBE Birr or CBE Mobile Banking -> Transfer to CBE Account -> Enter Account 1000482910547 -> Screenshot the FT Reference receipt."
    );
  }
  const roundCount = adapter.prepare("SELECT COUNT(*) as cnt FROM rounds").get();
  if (roundCount.cnt === 0) {
    const insertRound = adapter.prepare(`
      INSERT INTO rounds (round_number, crash_multiplier, server_seed, server_seed_hash, client_seed, nonce, started_at, crashed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const now = Date.now();
    const baseClientSeed = "aviator-ethiopia-provably-fair-v1";
    adapter.exec("BEGIN IMMEDIATE");
    try {
      for (let i = 1; i <= 40; i++) {
        const serverSeed = import_node_crypto.default.randomBytes(32).toString("hex");
        const serverSeedHash = import_node_crypto.default.createHash("sha256").update(serverSeed).digest("hex");
        const crash = computeCrashMultiplier(serverSeed, baseClientSeed, i);
        const started = new Date(now - (41 - i) * 2e4).toISOString();
        const crashed = new Date(now - (41 - i) * 2e4 + 8e3).toISOString();
        insertRound.run(i, crash, serverSeed, serverSeedHash, baseClientSeed, i, started, crashed);
      }
      adapter.exec("COMMIT");
    } catch (err) {
      adapter.exec("ROLLBACK");
      throw err;
    }
  }
}
async function createNativeSqliteAdapter() {
  try {
    const sqliteMod = await import("node:sqlite");
    return new sqliteMod.DatabaseSync(DB_PATH);
  } catch {
    return null;
  }
}
async function createSqlJsAdapter() {
  const sqlMod = await import("sql.js/dist/sql-wasm-inline.js");
  const initSqlJs = sqlMod.default ?? sqlMod;
  const SQL = await initSqlJs();
  const initialBytes = import_node_fs.default.existsSync(DB_PATH) ? import_node_fs.default.readFileSync(DB_PATH) : void 0;
  const sqlDb = initialBytes ? new SQL.Database(initialBytes) : new SQL.Database();
  let inTransaction = false;
  const persist = () => {
    if (inTransaction) return;
    try {
      const exported = sqlDb.export();
      import_node_fs.default.writeFileSync(DB_PATH, Buffer.from(exported));
    } catch {
    }
  };
  const normalizeBind = (params) => params.map((p) => p === void 0 ? null : p);
  return {
    exec(sql) {
      const trimmed = sql.trim().toUpperCase();
      if (trimmed.startsWith("BEGIN")) {
        inTransaction = true;
        sqlDb.exec("BEGIN TRANSACTION");
        return;
      }
      if (trimmed === "COMMIT") {
        sqlDb.exec("COMMIT");
        inTransaction = false;
        persist();
        return;
      }
      if (trimmed === "ROLLBACK") {
        try {
          sqlDb.exec("ROLLBACK");
        } catch {
        }
        inTransaction = false;
        return;
      }
      const sanitized = sql.replace(/PRAGMA\s+journal_mode\s*=\s*WAL\s*;/gi, "");
      if (sanitized.trim()) {
        sqlDb.exec(sanitized);
        persist();
      }
    },
    prepare(sql) {
      return {
        get(...params) {
          const stmt = sqlDb.prepare(sql);
          try {
            if (params.length > 0) stmt.bind(normalizeBind(params));
            return stmt.step() ? stmt.getAsObject() : void 0;
          } finally {
            stmt.free();
          }
        },
        all(...params) {
          const stmt = sqlDb.prepare(sql);
          const rows = [];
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
        run(...params) {
          const stmt = sqlDb.prepare(sql);
          try {
            if (params.length > 0) stmt.bind(normalizeBind(params));
            stmt.step();
          } finally {
            stmt.free();
          }
          const changes = sqlDb.getRowsModified();
          const idStmt = sqlDb.prepare("SELECT last_insert_rowid() as id");
          let lastInsertRowid = 0;
          try {
            if (idStmt.step()) {
              lastInsertRowid = Number(idStmt.getAsObject().id || 0);
            }
          } finally {
            idStmt.free();
          }
          persist();
          return { changes, lastInsertRowid };
        }
      };
    }
  };
}
async function ensureDbReady() {
  if (rawDb) {
    initializeSchemaAndSeeds(rawDb);
    return;
  }
  if (!initPromise) {
    initPromise = (async () => {
      rawDb = await createNativeSqliteAdapter() || await createSqlJsAdapter();
      initializeSchemaAndSeeds(rawDb);
    })();
  }
  try {
    await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}
function getReadyDbSync() {
  if (!rawDb) {
    throw new Error("Database not yet initialized. Ensure ensureDbReady() has resolved.");
  }
  initializeSchemaAndSeeds(rawDb);
  return rawDb;
}
var db = {
  exec(sql) {
    getReadyDbSync().exec(sql);
  },
  prepare(sql) {
    return getReadyDbSync().prepare(sql);
  }
};
function logAudit(actorEmail, action, targetType = "", targetId = "", details = "", ipAddress = "") {
  try {
    db.prepare(
      "INSERT INTO audit_logs (actor_email, action, target_type, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(actorEmail, action, targetType, targetId, details, ipAddress);
  } catch {
  }
}

// server/gameEngine.ts
var import_node_crypto2 = __toESM(require("node:crypto"), 1);
var IS_SERVERLESS = Boolean(process.env.VERCEL);
var WAITING_DURATION_MS = 5500;
var CRASH_HOLD_MS = 3200;
var TICK_INTERVAL_MS = 50;
var CLIENT_SEED = "aviator-ethiopia-provably-fair-v1";
var AviatorGameEngine = class {
  constructor() {
    this.phase = "waiting";
    this.roundNumber = 1;
    this.serverSeed = "";
    this.serverSeedHash = "";
    this.crashMultiplier = 1;
    this.currentMultiplier = 1;
    this.waitingEndsAt = 0;
    this.flightStartedAt = 0;
    this.tickTimer = null;
    this.phaseTimer = null;
    this.crashedAtMs = 0;
    this.initialized = false;
    this.clients = /* @__PURE__ */ new Set();
  }
  ensureInitialized() {
    if (this.initialized) return;
    this.initialized = true;
    const row = db.prepare("SELECT MAX(round_number) as maxRound FROM rounds").get();
    this.roundNumber = (row?.maxRound || 0) + 1;
    this.refundOrphanedBets();
    this.startWaitingPhase();
  }
  refundOrphanedBets() {
    const orphans = db.prepare("SELECT id, user_id, amount FROM bets WHERE status = 'active' AND round_number >= ?").all(this.roundNumber);
    if (orphans.length === 0) return;
    db.exec("BEGIN IMMEDIATE");
    try {
      const updateUser = db.prepare("UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?");
      const deleteBet = db.prepare("DELETE FROM bets WHERE id = ?");
      for (const bet of orphans) {
        updateUser.run(bet.amount, bet.user_id);
        deleteBet.run(bet.id);
      }
      db.exec("COMMIT");
    } catch {
      db.exec("ROLLBACK");
    }
  }
  registerClient(conn) {
    this.ensureInitialized();
    this.clients.add(conn);
  }
  unregisterClient(conn) {
    this.clients.delete(conn);
  }
  broadcast(event, data) {
    const message = JSON.stringify({ event, data });
    for (const client of this.clients) {
      if (client.ws.readyState === 1) {
        client.ws.send(message);
      }
    }
  }
  sendToUser(userId, event, data) {
    const message = JSON.stringify({ event, data });
    for (const client of this.clients) {
      if (client.userId === userId && client.ws.readyState === 1) {
        client.ws.send(message);
      }
    }
  }
  syncServerlessClock() {
    this.ensureInitialized();
    if (!IS_SERVERLESS) return;
    const now = Date.now();
    for (let step = 0; step < 5; step++) {
      if (this.phase === "waiting") {
        if (now < this.waitingEndsAt) break;
        this.flightStartedAt = this.waitingEndsAt;
        this.phase = "flying";
        this.currentMultiplier = 1;
        if (this.crashMultiplier <= 1) {
          this.finalizeCrash(this.flightStartedAt);
          continue;
        }
      }
      if (this.phase === "flying") {
        const elapsedSec = Math.max(0, (now - this.flightStartedAt) / 1e3);
        const computed = Math.max(1, Number(Math.exp(0.068 * elapsedSec).toFixed(2)));
        if (computed >= this.crashMultiplier) {
          this.currentMultiplier = this.crashMultiplier;
          this.processAutoCashouts(this.crashMultiplier);
          const crashElapsedMs = Math.log(Math.max(1, this.crashMultiplier)) / 0.068 * 1e3;
          this.finalizeCrash(this.flightStartedAt + crashElapsedMs);
          continue;
        }
        this.currentMultiplier = computed;
        this.processAutoCashouts(computed);
        break;
      }
      if (this.phase === "crashed") {
        if (now < this.crashedAtMs + CRASH_HOLD_MS) break;
        this.roundNumber += 1;
        this.startWaitingPhase();
        if (now - (this.crashedAtMs + CRASH_HOLD_MS) > 3e4) {
          this.waitingEndsAt = now + WAITING_DURATION_MS;
        }
        break;
      }
    }
  }
  getPublicState(userId) {
    this.syncServerlessClock();
    const activeBets = this.getBetsForRound(this.roundNumber);
    const nextRoundBets = userId ? this.getUserBetsForRound(this.roundNumber + 1, userId) : [];
    const recentHistory = db.prepare(
      "SELECT round_number, crash_multiplier, server_seed_hash, server_seed, client_seed, nonce, started_at, crashed_at FROM rounds ORDER BY round_number DESC LIMIT 40"
    ).all();
    return {
      phase: this.phase,
      roundNumber: this.roundNumber,
      serverSeedHash: this.serverSeedHash,
      currentMultiplier: this.currentMultiplier,
      waitingEndsAt: this.waitingEndsAt,
      waitingRemainingMs: this.phase === "waiting" ? Math.max(0, this.waitingEndsAt - Date.now()) : 0,
      flightElapsedMs: this.phase === "flying" ? Math.max(0, Date.now() - this.flightStartedAt) : 0,
      lastCrashMultiplier: this.phase === "crashed" ? this.crashMultiplier : null,
      bets: activeBets,
      queuedBets: nextRoundBets,
      history: recentHistory
    };
  }
  getBetsForRound(roundNum) {
    return db.prepare(
      "SELECT id, round_number, user_id, username, panel_index, amount, auto_cashout, cashout_multiplier, payout, status, created_at FROM bets WHERE round_number = ? ORDER BY amount DESC, id DESC"
    ).all(roundNum);
  }
  getUserBetsForRound(roundNum, userId) {
    return db.prepare(
      "SELECT id, round_number, user_id, username, panel_index, amount, auto_cashout, cashout_multiplier, payout, status, created_at FROM bets WHERE round_number = ? AND user_id = ?"
    ).all(roundNum, userId);
  }
  startWaitingPhase() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
    this.phase = "waiting";
    this.currentMultiplier = 1;
    this.serverSeed = import_node_crypto2.default.randomBytes(32).toString("hex");
    this.serverSeedHash = import_node_crypto2.default.createHash("sha256").update(this.serverSeed).digest("hex");
    this.crashMultiplier = computeCrashMultiplier(this.serverSeed, CLIENT_SEED, this.roundNumber);
    this.waitingEndsAt = Date.now() + WAITING_DURATION_MS;
    const bets = this.getBetsForRound(this.roundNumber);
    this.broadcast("round:waiting", {
      roundNumber: this.roundNumber,
      serverSeedHash: this.serverSeedHash,
      waitingMs: WAITING_DURATION_MS,
      waitingEndsAt: this.waitingEndsAt,
      bets
    });
    if (!IS_SERVERLESS) {
      this.phaseTimer = setTimeout(() => {
        this.startFlyingPhase();
      }, WAITING_DURATION_MS);
    }
  }
  startFlyingPhase() {
    this.phase = "flying";
    this.flightStartedAt = Date.now();
    this.currentMultiplier = 1;
    this.broadcast("round:start", {
      roundNumber: this.roundNumber,
      startedAt: this.flightStartedAt,
      serverSeedHash: this.serverSeedHash
    });
    if (this.crashMultiplier <= 1) {
      this.crashRound();
      return;
    }
    this.tickTimer = setInterval(() => {
      const elapsedSec = (Date.now() - this.flightStartedAt) / 1e3;
      const computed = Math.max(1, Number(Math.exp(0.068 * elapsedSec).toFixed(2)));
      if (computed >= this.crashMultiplier) {
        this.currentMultiplier = this.crashMultiplier;
        this.processAutoCashouts(this.crashMultiplier);
        this.crashRound();
        return;
      }
      this.currentMultiplier = computed;
      this.processAutoCashouts(computed);
      this.broadcast("round:tick", {
        roundNumber: this.roundNumber,
        multiplier: this.currentMultiplier,
        elapsedMs: Date.now() - this.flightStartedAt
      });
    }, TICK_INTERVAL_MS);
  }
  processAutoCashouts(currentMult) {
    const dueBets = db.prepare(
      "SELECT id, user_id, panel_index, amount, auto_cashout FROM bets WHERE round_number = ? AND status = 'active' AND auto_cashout IS NOT NULL AND auto_cashout <= ?"
    ).all(this.roundNumber, currentMult);
    for (const bet of dueBets) {
      if (bet.auto_cashout > this.crashMultiplier) continue;
      this.executeCashoutTransaction(bet.id, bet.user_id, bet.auto_cashout);
    }
  }
  finalizeCrash(atMs = Date.now()) {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    this.phase = "crashed";
    this.crashedAtMs = atMs;
    const crashedAtIso = new Date(atMs).toISOString();
    const startedAtIso = new Date(this.flightStartedAt || atMs).toISOString();
    db.exec("BEGIN IMMEDIATE");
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
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      console.error("Error finalizing crashed round:", err);
    }
    const finalBets = this.getBetsForRound(this.roundNumber);
    this.broadcast("round:crash", {
      roundNumber: this.roundNumber,
      crashMultiplier: this.crashMultiplier,
      serverSeed: this.serverSeed,
      serverSeedHash: this.serverSeedHash,
      clientSeed: CLIENT_SEED,
      nonce: this.roundNumber,
      startedAt: startedAtIso,
      crashedAt: crashedAtIso,
      bets: finalBets
    });
  }
  crashRound() {
    this.finalizeCrash(Date.now());
    if (!IS_SERVERLESS) {
      this.phaseTimer = setTimeout(() => {
        this.roundNumber += 1;
        this.startWaitingPhase();
      }, CRASH_HOLD_MS);
    }
  }
  placeBet(userId, username, panelIndex, rawAmount, rawAutoCashout) {
    this.syncServerlessClock();
    const amount = Number(Number(rawAmount).toFixed(2));
    if (!Number.isFinite(amount) || amount < 10 || amount > 5e4) {
      return { ok: false, error: "Bet amount must be between 10 ETB and 50,000 ETB." };
    }
    let autoCashout = null;
    if (rawAutoCashout !== null && rawAutoCashout !== void 0) {
      const parsed = Number(Number(rawAutoCashout).toFixed(2));
      if (!Number.isFinite(parsed) || parsed < 1.01 || parsed > 1e3) {
        return { ok: false, error: "Auto cashout multiplier must be between 1.01x and 1000.00x." };
      }
      autoCashout = parsed;
    }
    const targetRound = this.phase === "waiting" ? this.roundNumber : this.roundNumber + 1;
    const queued = targetRound > this.roundNumber;
    db.exec("BEGIN IMMEDIATE");
    try {
      const user = db.prepare("SELECT balance, is_frozen FROM users WHERE id = ?").get(userId);
      if (!user) {
        db.exec("ROLLBACK");
        return { ok: false, error: "User account not found." };
      }
      if (user.is_frozen) {
        db.exec("ROLLBACK");
        return { ok: false, error: "Account is frozen." };
      }
      if (user.balance < amount) {
        db.exec("ROLLBACK");
        return { ok: false, error: "Insufficient ETB balance. Please deposit via Telebirr or CBE." };
      }
      const existing = db.prepare("SELECT id FROM bets WHERE round_number = ? AND user_id = ? AND panel_index = ?").get(targetRound, userId, panelIndex);
      if (existing) {
        db.exec("ROLLBACK");
        return { ok: false, error: `Bet ${panelIndex} is already active for round #${targetRound}.` };
      }
      db.prepare("UPDATE users SET balance = ROUND(balance - ?, 2) WHERE id = ? AND balance >= ?").run(
        amount,
        userId,
        amount
      );
      const info = db.prepare(
        `INSERT INTO bets (round_number, user_id, username, panel_index, amount, auto_cashout, status)
           VALUES (?, ?, ?, ?, ?, ?, 'active')`
      ).run(targetRound, userId, username, panelIndex, amount, autoCashout);
      const updatedUser = db.prepare("SELECT balance FROM users WHERE id = ?").get(userId);
      const bet = db.prepare(
        "SELECT id, round_number, user_id, username, panel_index, amount, auto_cashout, cashout_multiplier, payout, status, created_at FROM bets WHERE id = ?"
      ).get(info.lastInsertRowid);
      db.exec("COMMIT");
      if (!queued) {
        this.broadcast("bet:placed", { bet });
      }
      this.sendToUser(userId, "wallet:updated", { balance: updatedUser.balance });
      return { ok: true, bet, newBalance: updatedUser.balance, queued };
    } catch (err) {
      db.exec("ROLLBACK");
      console.error("placeBet error:", err);
      return { ok: false, error: "Could not place bet." };
    }
  }
  cancelBet(userId, panelIndex) {
    this.syncServerlessClock();
    db.exec("BEGIN IMMEDIATE");
    try {
      const minCancelableRound = this.phase === "waiting" ? this.roundNumber : this.roundNumber + 1;
      const bet = db.prepare(
        "SELECT id, round_number, amount FROM bets WHERE user_id = ? AND panel_index = ? AND round_number >= ? AND status = 'active' ORDER BY round_number ASC LIMIT 1"
      ).get(userId, panelIndex, minCancelableRound);
      if (!bet) {
        db.exec("ROLLBACK");
        return { ok: false, error: "No cancellable bet found for this slot." };
      }
      db.prepare("DELETE FROM bets WHERE id = ?").run(bet.id);
      db.prepare("UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?").run(bet.amount, userId);
      const updatedUser = db.prepare("SELECT balance FROM users WHERE id = ?").get(userId);
      db.exec("COMMIT");
      if (bet.round_number === this.roundNumber) {
        this.broadcast("bet:cancelled", { betId: bet.id, roundNumber: bet.round_number });
      }
      this.sendToUser(userId, "wallet:updated", { balance: updatedUser.balance });
      return { ok: true, newBalance: updatedUser.balance, roundNumber: bet.round_number };
    } catch (err) {
      db.exec("ROLLBACK");
      console.error("cancelBet error:", err);
      return { ok: false, error: "Could not cancel bet." };
    }
  }
  cashoutBet(userId, panelIndex) {
    this.syncServerlessClock();
    if (this.phase !== "flying") {
      return { ok: false, error: "Cash out is only available while the plane is in flight." };
    }
    const bet = db.prepare(
      "SELECT id FROM bets WHERE round_number = ? AND user_id = ? AND panel_index = ? AND status = 'active'"
    ).get(this.roundNumber, userId, panelIndex);
    if (!bet) {
      return { ok: false, error: "No active bet in flight for this panel." };
    }
    const result = this.executeCashoutTransaction(bet.id, userId, this.currentMultiplier);
    if (!result) {
      return { ok: false, error: "Bet already settled." };
    }
    return { ok: true, ...result };
  }
  executeCashoutTransaction(betId, userId, multiplier) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const bet = db.prepare("SELECT * FROM bets WHERE id = ? AND status = 'active'").get(betId);
      if (!bet) {
        db.exec("ROLLBACK");
        return null;
      }
      const safeMultiplier = Math.max(1, Number(multiplier.toFixed(2)));
      const payout = Number((bet.amount * safeMultiplier).toFixed(2));
      db.prepare(
        "UPDATE bets SET status = 'cashed_out', cashout_multiplier = ?, payout = ? WHERE id = ? AND status = 'active'"
      ).run(safeMultiplier, payout, betId);
      db.prepare("UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?").run(payout, userId);
      const updatedUser = db.prepare("SELECT balance FROM users WHERE id = ?").get(userId);
      const updatedBet = db.prepare(
        "SELECT id, round_number, user_id, username, panel_index, amount, auto_cashout, cashout_multiplier, payout, status, created_at FROM bets WHERE id = ?"
      ).get(betId);
      db.exec("COMMIT");
      this.broadcast("bet:cashed_out", { bet: updatedBet });
      this.sendToUser(userId, "wallet:updated", { balance: updatedUser.balance });
      return { bet: updatedBet, newBalance: updatedUser.balance };
    } catch (err) {
      db.exec("ROLLBACK");
      console.error("executeCashoutTransaction error:", err);
      return null;
    }
  }
};
var gameEngine = new AviatorGameEngine();

// server/security.ts
var import_node_crypto3 = __toESM(require("node:crypto"), 1);
var import_node_fs2 = __toESM(require("node:fs"), 1);
var import_node_path2 = __toESM(require("node:path"), 1);
function resolveSigningKey() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  const keyFile = import_node_path2.default.join(DATA_DIR, ".session_secret");
  try {
    if (import_node_fs2.default.existsSync(keyFile)) {
      const existing = import_node_fs2.default.readFileSync(keyFile, "utf8").trim();
      if (existing.length >= 32) return existing;
    }
    const generated = import_node_crypto3.default.randomBytes(32).toString("hex");
    import_node_fs2.default.writeFileSync(keyFile, generated, { mode: 384 });
    return generated;
  } catch {
    return import_node_crypto3.default.randomBytes(32).toString("hex");
  }
}
var SIGNING_KEY = resolveSigningKey();
function hashPassword(password) {
  const salt = import_node_crypto3.default.randomBytes(16).toString("hex");
  const derived = import_node_crypto3.default.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  try {
    const derived = import_node_crypto3.default.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    const storedBuf = Buffer.from(hexKey, "hex");
    if (derived.length !== storedBuf.length) return false;
    return import_node_crypto3.default.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}
function constantTimeEqualStr(a, b) {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    import_node_crypto3.default.timingSafeEqual(bufA, bufA);
    return false;
  }
  return import_node_crypto3.default.timingSafeEqual(bufA, bufB);
}
function base64UrlEncode(input) {
  return Buffer.from(input).toString("base64url");
}
function base64UrlDecode(input) {
  return Buffer.from(input, "base64url").toString("utf8");
}
function signAuthToken(payload, ttlSeconds = 60 * 60 * 12) {
  const now = Math.floor(Date.now() / 1e3);
  const fullPayload = {
    ...payload,
    jti: import_node_crypto3.default.randomUUID(),
    iat: now,
    exp: now + ttlSeconds
  };
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payloadB64 = base64UrlEncode(JSON.stringify(fullPayload));
  const sig = import_node_crypto3.default.createHmac("sha256", SIGNING_KEY).update(`${headerB64}.${payloadB64}`).digest("base64url");
  return `${headerB64}.${payloadB64}.${sig}`;
}
function verifyAuthToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;
  const expectedSig = import_node_crypto3.default.createHmac("sha256", SIGNING_KEY).update(`${headerB64}.${payloadB64}`).digest("base64url");
  if (!constantTimeEqualStr(sigB64, expectedSig)) return null;
  try {
    const payload = JSON.parse(base64UrlDecode(payloadB64));
    const now = Math.floor(Date.now() / 1e3);
    if (!payload.exp || payload.exp < now) return null;
    if (!payload.jti || !payload.role || !payload.email) return null;
    const revoked = db.prepare("SELECT 1 FROM revoked_tokens WHERE jti = ?").get(payload.jti);
    if (revoked) return null;
    return payload;
  } catch {
    return null;
  }
}
function revokeToken(jti, exp) {
  const now = Math.floor(Date.now() / 1e3);
  db.prepare("DELETE FROM revoked_tokens WHERE expires_at < ?").run(now);
  db.prepare("INSERT OR IGNORE INTO revoked_tokens (jti, expires_at) VALUES (?, ?)").run(jti, exp);
}
function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  return authHeader.slice(7).trim();
}
function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: "Session expired or invalid. Please sign in again." });
    return;
  }
  if (payload.role === "user" && typeof payload.sub === "number") {
    const user = db.prepare("SELECT is_frozen FROM users WHERE id = ?").get(payload.sub);
    if (!user || user.is_frozen) {
      res.status(403).json({ error: "Account is suspended. Contact support." });
      return;
    }
  }
  req.auth = payload;
  next();
}
function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (!req.auth || req.auth.role !== "admin") {
      logAudit(req.auth?.email || "anonymous", "UNAUTHORIZED_ADMIN_ACCESS", "route", req.path, "Blocked non-admin request", getClientIp(req));
      res.status(403).json({ error: "Administrator privileges required." });
      return;
    }
    next();
  });
}
function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket.remoteAddress || "unknown";
}
var rateBuckets = /* @__PURE__ */ new Map();
function createRateLimiter(keyPrefix, maxRequests, windowMs) {
  return (req, res, next) => {
    const ip = getClientIp(req);
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (rateBuckets.get(key) || []).filter((ts) => ts > cutoff);
    if (timestamps.length >= maxRequests) {
      const retryAfterSec = Math.ceil((timestamps[0] + windowMs - now) / 1e3);
      res.setHeader("Retry-After", String(Math.max(1, retryAfterSec)));
      logAudit("security", "RATE_LIMIT_TRIGGERED", "endpoint", req.path, `IP ${ip} exceeded ${maxRequests} req/${windowMs}ms`, ip);
      res.status(429).json({ error: `Too many requests. Please wait ${retryAfterSec}s before trying again.` });
      return;
    }
    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    next();
  };
}
var loginAttempts = /* @__PURE__ */ new Map();
function checkLoginLockout(identifier) {
  const rec = loginAttempts.get(identifier);
  if (!rec) return { locked: false, retrySeconds: 0 };
  const now = Date.now();
  if (rec.lockedUntil > now) {
    return { locked: true, retrySeconds: Math.ceil((rec.lockedUntil - now) / 1e3) };
  }
  return { locked: false, retrySeconds: 0 };
}
function recordFailedLogin(identifier, ip) {
  const rec = loginAttempts.get(identifier) || { failures: 0, lockedUntil: 0 };
  rec.failures += 1;
  if (rec.failures >= 5) {
    rec.lockedUntil = Date.now() + 15 * 60 * 1e3;
    logAudit(identifier, "BRUTE_FORCE_LOCKOUT", "auth", identifier, `Locked for 15m after ${rec.failures} failed attempts`, ip);
  } else {
    logAudit(identifier, "LOGIN_FAILED", "auth", identifier, `Attempt ${rec.failures}/5`, ip);
  }
  loginAttempts.set(identifier, rec);
}
function clearFailedLogins(identifier) {
  loginAttempts.delete(identifier);
}
function detectImageMagicBytes(buf) {
  if (!buf || buf.length < 12) {
    return { valid: false, ext: "", mime: "" };
  }
  if (buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71 && buf[4] === 13 && buf[5] === 10 && buf[6] === 26 && buf[7] === 10) {
    return { valid: true, ext: "png", mime: "image/png" };
  }
  if (buf[0] === 255 && buf[1] === 216 && buf[2] === 255) {
    return { valid: true, ext: "jpg", mime: "image/jpeg" };
  }
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return { valid: true, ext: "webp", mime: "image/webp" };
  }
  return { valid: false, ext: "", mime: "" };
}
function resolveSafeUploadPath(filename) {
  const base = import_node_path2.default.basename(filename);
  if (!/^[a-f0-9-]{36}\.(png|jpg|webp)$/i.test(base)) {
    return null;
  }
  const resolved = import_node_path2.default.resolve(UPLOAD_DIR, base);
  if (!resolved.startsWith(UPLOAD_DIR + import_node_path2.default.sep)) {
    return null;
  }
  return resolved;
}
function securityHeaders(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  next();
}

// server/app.ts
var DEFAULT_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "yonasdesalegntak@gmail.com").trim().toLowerCase();
var ALLOWED_ADMIN_EMAILS = process.env.ADMIN_EMAIL ? [DEFAULT_ADMIN_EMAIL] : ["yonasdesalegntak@gmail.com", "yonasdesalegntak00@gmail.com"];
var app = (0, import_express.default)();
app.set("trust proxy", 1);
app.use(securityHeaders);
app.use("/api", async (_req, _res, next) => {
  try {
    await ensureDbReady();
    next();
  } catch (err) {
    next(err);
  }
});
var configuredOrigins = (process.env.CORS_ORIGIN || "").split(",").map((o) => o.trim()).filter(Boolean);
if (configuredOrigins.length > 0) {
  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && (configuredOrigins.includes("*") || configuredOrigins.includes(origin))) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
}
app.use(import_express.default.json({ limit: "100kb" }));
var upload = (0, import_multer.default)({
  storage: import_multer.default.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    // 5MB max
    files: 1
  }
});
var authRateLimit = createRateLimiter("auth", 15, 60 * 1e3);
var depositRateLimit = createRateLimiter("deposit", 10, 60 * 1e3);
var betRateLimit = createRateLimiter("bet", 60, 60 * 1e3);
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: (/* @__PURE__ */ new Date()).toISOString() });
});
function normalizePhone(input) {
  if (typeof input !== "string") return "";
  let digits = input.trim().replace(/[\s\-().]/g, "");
  if (digits.startsWith("+")) {
    digits = digits.slice(1);
  }
  if (digits.startsWith("251") && digits.length === 12) {
    digits = "0" + digits.slice(3);
  }
  return digits;
}
function generateAutoUsername(fullName) {
  const firstToken = fullName.trim().split(/\s+/)[0] || "";
  const asciiBase = firstToken.replace(/[^a-zA-Z0-9]/g, "").slice(0, 10);
  const prefix = asciiBase.length >= 2 ? asciiBase : "Player";
  for (let i = 0; i < 10; i++) {
    const suffix = import_node_crypto4.default.randomInt(1e3, 9999);
    const candidate = `${prefix}_${suffix}`;
    const taken = db.prepare("SELECT id FROM users WHERE LOWER(username) = LOWER(?)").get(candidate);
    if (!taken) return candidate;
  }
  return `Player_${import_node_crypto4.default.randomBytes(3).toString("hex")}`;
}
app.post("/api/auth/register", authRateLimit, (req, res) => {
  const { fullName, phone, password } = req.body || {};
  const cleanFullName = typeof fullName === "string" ? fullName.trim().replace(/\s+/g, " ") : "";
  const cleanPhone = normalizePhone(phone);
  const rawPassword = typeof password === "string" ? password : "";
  if (cleanFullName.length < 2 || cleanFullName.length > 60) {
    res.status(400).json({ error: "Please enter your full name (2-60 characters)." });
    return;
  }
  if (!/^[0-9]{9,15}$/.test(cleanPhone)) {
    res.status(400).json({ error: "Please enter a valid phone number (e.g. 0911223344)." });
    return;
  }
  if (rawPassword.length < 8) {
    res.status(400).json({ error: "Password must be at least 8 characters." });
    return;
  }
  const existingPhone = db.prepare("SELECT id FROM users WHERE phone = ?").get(cleanPhone);
  if (existingPhone) {
    res.status(409).json({ error: "This phone number is already registered. Please sign in." });
    return;
  }
  const generatedUsername = generateAutoUsername(cleanFullName);
  const syntheticEmail = `${cleanPhone}@phone.aviator.et`;
  const existingEmail = db.prepare("SELECT id FROM users WHERE email = ?").get(syntheticEmail);
  if (existingEmail) {
    res.status(409).json({ error: "This phone number is already registered. Please sign in." });
    return;
  }
  const passwordHash = hashPassword(rawPassword);
  const info = db.prepare(
    "INSERT INTO users (email, username, full_name, phone, password_hash, role, balance) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(syntheticEmail, generatedUsername, cleanFullName, cleanPhone, passwordHash, "user", 0);
  const userId = Number(info.lastInsertRowid);
  const token = signAuthToken({
    sub: userId,
    email: syntheticEmail,
    username: generatedUsername,
    role: "user"
  });
  logAudit(
    cleanPhone,
    "USER_REGISTERED",
    "user",
    String(userId),
    `Name: ${cleanFullName} \xB7 Auto-username: ${generatedUsername}`,
    getClientIp(req)
  );
  res.status(201).json({
    token,
    user: {
      id: userId,
      email: syntheticEmail,
      username: generatedUsername,
      full_name: cleanFullName,
      phone: cleanPhone,
      role: "user",
      balance: 0
    }
  });
});
app.post("/api/auth/login", authRateLimit, (req, res) => {
  const { phone, email, identifier, password } = req.body || {};
  const rawIdentifier = typeof phone === "string" && phone.trim() ? phone.trim() : typeof identifier === "string" && identifier.trim() ? identifier.trim() : typeof email === "string" ? email.trim() : "";
  const rawPassword = typeof password === "string" ? password : "";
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
    res.status(400).json({ error: "Phone number and password are required." });
    return;
  }
  const user = db.prepare(
    "SELECT id, email, username, full_name, phone, password_hash, role, balance, is_frozen FROM users WHERE (phone != '' AND phone = ?) OR LOWER(email) = ? OR LOWER(username) = ?"
  ).get(normalizedPhone, lowerId, lowerId);
  if (!user || !verifyPassword(rawPassword, user.password_hash)) {
    recordFailedLogin(lockKey, ip);
    res.status(401).json({ error: "Invalid phone number or password." });
    return;
  }
  if (user.is_frozen) {
    res.status(403).json({ error: "Account has been suspended by an administrator." });
    return;
  }
  clearFailedLogins(lockKey);
  const token = signAuthToken({
    sub: user.id,
    email: user.email,
    username: user.username,
    role: user.role
  });
  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      full_name: user.full_name || "",
      phone: user.phone,
      role: user.role,
      balance: user.balance
    }
  });
});
app.get("/api/auth/me", requireAuth, (req, res) => {
  if (!req.auth) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }
  if (req.auth.role === "admin") {
    res.json({
      user: {
        id: "admin",
        email: req.auth.email,
        username: "Administrator",
        role: "admin",
        balance: 0
      }
    });
    return;
  }
  const user = db.prepare("SELECT id, email, username, full_name, phone, role, balance FROM users WHERE id = ?").get(req.auth.sub);
  if (!user) {
    res.status(404).json({ error: "User not found." });
    return;
  }
  res.json({ user });
});
app.post("/api/auth/logout", requireAuth, (req, res) => {
  if (req.auth) {
    revokeToken(req.auth.jti, req.auth.exp);
  }
  res.json({ ok: true });
});
function isEnvAdminConfigured() {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}
function getClaimedAdmin() {
  return db.prepare("SELECT email, password_hash FROM admin_bootstrap WHERE id = 1").get();
}
app.get("/api/admin/status", (_req, res) => {
  const envConfigured = isEnvAdminConfigured();
  const claimed = getClaimedAdmin();
  res.json({
    needsSetup: !envConfigured && !claimed,
    adminEmailHint: envConfigured ? DEFAULT_ADMIN_EMAIL : claimed?.email || DEFAULT_ADMIN_EMAIL
  });
});
app.post("/api/admin/bootstrap", authRateLimit, (req, res) => {
  if (isEnvAdminConfigured()) {
    res.status(403).json({ error: "Administrator credentials are already managed via server environment." });
    return;
  }
  const existing = getClaimedAdmin();
  if (existing) {
    res.status(403).json({ error: "Administrator account has already been claimed." });
    return;
  }
  const { email, password } = req.body || {};
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const rawPassword = typeof password === "string" ? password : "";
  if (!ALLOWED_ADMIN_EMAILS.includes(cleanEmail)) {
    res.status(403).json({ error: `First-run admin claim is restricted to ${DEFAULT_ADMIN_EMAIL}.` });
    return;
  }
  if (rawPassword.length < 10 || !/[A-Z]/.test(rawPassword) || !/[0-9]/.test(rawPassword) || !/[^A-Za-z0-9]/.test(rawPassword)) {
    res.status(400).json({ error: "Admin password must be at least 10 characters with uppercase, number, and symbol." });
    return;
  }
  const passwordHash = hashPassword(rawPassword);
  db.exec("BEGIN IMMEDIATE");
  try {
    const doubleCheck = getClaimedAdmin();
    if (doubleCheck) {
      db.exec("ROLLBACK");
      res.status(403).json({ error: "Administrator account already claimed." });
      return;
    }
    db.prepare("INSERT INTO admin_bootstrap (id, email, password_hash) VALUES (1, ?, ?)").run(cleanEmail, passwordHash);
    db.exec("COMMIT");
  } catch {
    db.exec("ROLLBACK");
    res.status(500).json({ error: "Failed to claim admin account." });
    return;
  }
  logAudit(cleanEmail, "ADMIN_BOOTSTRAPPED", "admin", "1", "Initial admin credentials hashed with scrypt", getClientIp(req));
  const token = signAuthToken(
    {
      sub: "admin",
      email: cleanEmail,
      username: "Administrator",
      role: "admin"
    },
    60 * 60 * 4
  );
  res.status(201).json({
    token,
    user: {
      id: "admin",
      email: cleanEmail,
      username: "Administrator",
      role: "admin",
      balance: 0
    }
  });
});
app.post("/api/admin/login", authRateLimit, (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const rawPassword = typeof password === "string" ? password : "";
  const ip = getClientIp(req);
  const lockKey = `admin:${ip}`;
  const lock = checkLoginLockout(lockKey);
  if (lock.locked) {
    res.status(429).json({ error: `Admin login locked due to repeated failures. Retry in ${lock.retrySeconds}s.` });
    return;
  }
  let valid = false;
  if (isEnvAdminConfigured()) {
    const envPass = process.env.ADMIN_PASSWORD.trim();
    const emailMatches = ALLOWED_ADMIN_EMAILS.some((allowed) => constantTimeEqualStr(cleanEmail, allowed));
    valid = emailMatches && constantTimeEqualStr(rawPassword, envPass);
  } else {
    const claimed = getClaimedAdmin();
    if (!claimed) {
      res.status(409).json({ error: "Admin account not yet initialized. Complete first-run setup." });
      return;
    }
    valid = constantTimeEqualStr(cleanEmail, claimed.email) && verifyPassword(rawPassword, claimed.password_hash);
  }
  if (!valid) {
    recordFailedLogin(lockKey, ip);
    res.status(401).json({ error: "Invalid administrator credentials." });
    return;
  }
  clearFailedLogins(lockKey);
  logAudit(cleanEmail, "ADMIN_LOGIN_SUCCESS", "admin", "1", "Verified admin session issued", ip);
  const token = signAuthToken(
    {
      sub: "admin",
      email: cleanEmail,
      username: "Administrator",
      role: "admin"
    },
    60 * 60 * 4
  );
  res.json({
    token,
    user: {
      id: "admin",
      email: cleanEmail,
      username: "Administrator",
      role: "admin",
      balance: 0
    }
  });
});
app.get("/api/game/state", (req, res) => {
  const token = extractBearerToken(req);
  const auth = token ? verifyAuthToken(token) : null;
  const userId = auth && typeof auth.sub === "number" ? auth.sub : null;
  res.json(gameEngine.getPublicState(userId));
});
app.get("/api/game/my-bets", requireAuth, (req, res) => {
  if (!req.auth || typeof req.auth.sub !== "number") {
    res.json({ bets: [] });
    return;
  }
  const bets = db.prepare(
    "SELECT id, round_number, panel_index, amount, auto_cashout, cashout_multiplier, payout, status, created_at FROM bets WHERE user_id = ? ORDER BY id DESC LIMIT 50"
  ).all(req.auth.sub);
  res.json({ bets });
});
app.get("/api/game/top-bets", (_req, res) => {
  const top = db.prepare(
    "SELECT id, round_number, username, amount, cashout_multiplier, payout, created_at FROM bets WHERE status = 'cashed_out' ORDER BY payout DESC LIMIT 25"
  ).all();
  res.json({ bets: top });
});
app.get("/api/game/analytics", (_req, res) => {
  const rounds = db.prepare(
    "SELECT round_number, crash_multiplier, server_seed, server_seed_hash, client_seed, nonce, started_at, crashed_at FROM rounds ORDER BY round_number DESC LIMIT 120"
  ).all();
  const totalRoundsRow = db.prepare("SELECT COUNT(*) as total FROM rounds").get();
  if (rounds.length === 0) {
    res.json({ rounds: [], summary: null });
    return;
  }
  const values = rounds.map((r) => r.crash_multiplier);
  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((acc, v) => acc + v, 0);
  const avg = Number((sum / values.length).toFixed(2));
  const median = sorted.length % 2 === 0 ? Number(((sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2).toFixed(2)) : sorted[Math.floor(sorted.length / 2)];
  const max = Math.max(...values);
  const min = Math.min(...values);
  const distribution = {
    under1_5: values.filter((v) => v < 1.5).length,
    between1_5_2: values.filter((v) => v >= 1.5 && v < 2).length,
    between2_5: values.filter((v) => v >= 2 && v < 5).length,
    between5_10: values.filter((v) => v >= 5 && v < 10).length,
    over10: values.filter((v) => v >= 10).length
  };
  let currentLowStreak = 0;
  for (const v of values) {
    if (v < 2) currentLowStreak += 1;
    else break;
  }
  let maxLowStreak = 0;
  let running = 0;
  for (const v of values) {
    if (v < 2) {
      running += 1;
      if (running > maxLowStreak) maxLowStreak = running;
    } else {
      running = 0;
    }
  }
  let roundsSince10x = 0;
  for (const v of values) {
    if (v >= 10) break;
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
      over2xRate: Number((values.filter((v) => v >= 2).length / values.length * 100).toFixed(1)),
      over10xRate: Number((distribution.over10 / values.length * 100).toFixed(1)),
      distribution
    }
  });
});
app.post("/api/game/bet", requireAuth, betRateLimit, (req, res) => {
  if (!req.auth || req.auth.role !== "user" || typeof req.auth.sub !== "number") {
    res.status(403).json({ error: "Only player accounts can place bets." });
    return;
  }
  const { panelIndex, amount, autoCashout } = req.body || {};
  const panel = panelIndex === 2 ? 2 : 1;
  const result = gameEngine.placeBet(
    req.auth.sub,
    req.auth.username,
    panel,
    Number(amount),
    autoCashout === null || autoCashout === void 0 || autoCashout === "" ? null : Number(autoCashout)
  );
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json(result);
});
app.post("/api/game/cancel-bet", requireAuth, betRateLimit, (req, res) => {
  if (!req.auth || req.auth.role !== "user" || typeof req.auth.sub !== "number") {
    res.status(403).json({ error: "Only player accounts can cancel bets." });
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
app.post("/api/game/cashout", requireAuth, betRateLimit, (req, res) => {
  if (!req.auth || req.auth.role !== "user" || typeof req.auth.sub !== "number") {
    res.status(403).json({ error: "Only player accounts can cash out." });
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
app.get("/api/payments/methods", (_req, res) => {
  const methods = db.prepare("SELECT method, account_number, account_name, instructions, updated_at FROM payment_settings").all();
  res.json({ methods });
});
app.get("/api/deposits/my", requireAuth, (req, res) => {
  if (!req.auth || typeof req.auth.sub !== "number") {
    res.json({ deposits: [] });
    return;
  }
  const deposits = db.prepare(
    "SELECT id, method, amount, reference_id, sender_account, sender_name, status, admin_note, created_at, reviewed_at FROM deposits WHERE user_id = ? ORDER BY id DESC LIMIT 30"
  ).all(req.auth.sub);
  res.json({ deposits });
});
app.post(
  "/api/deposits",
  requireAuth,
  depositRateLimit,
  upload.single("screenshot"),
  (req, res) => {
    if (!req.auth || req.auth.role !== "user" || typeof req.auth.sub !== "number") {
      res.status(403).json({ error: "Please sign in with a player account to deposit." });
      return;
    }
    const method = req.body?.method === "cbe" ? "cbe" : req.body?.method === "telebirr" ? "telebirr" : "";
    const amount = Number(Number(req.body?.amount).toFixed(2));
    const rawRef = typeof req.body?.referenceId === "string" ? req.body.referenceId.trim().toUpperCase() : "";
    const referenceId = rawRef || `${method.toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${import_node_crypto4.default.randomBytes(3).toString("hex").toUpperCase()}`;
    const senderAccount = typeof req.body?.senderAccount === "string" ? req.body.senderAccount.trim() : "";
    const rawSenderName = typeof req.body?.senderName === "string" ? req.body.senderName.trim() : "";
    const senderName = (rawSenderName || req.auth.username || req.auth.email).slice(0, 80);
    if (!method) {
      res.status(400).json({ error: "Payment method must be telebirr or cbe." });
      return;
    }
    if (!Number.isFinite(amount) || amount < 50 || amount > 5e5) {
      res.status(400).json({ error: "Deposit amount must be between 50 ETB and 500,000 ETB." });
      return;
    }
    if (referenceId.length < 4 || referenceId.length > 64 || !/^[A-Z0-9_-]+$/.test(referenceId)) {
      res.status(400).json({ error: "Valid transaction reference ID is required (4-64 alphanumeric characters)." });
      return;
    }
    if (senderAccount.length < 4 || senderAccount.length > 40) {
      res.status(400).json({ error: "Sender phone or CBE account number is required." });
      return;
    }
    if (senderName.length < 2 || senderName.length > 80) {
      res.status(400).json({ error: "Sender full name is required." });
      return;
    }
    if (!req.file || !req.file.buffer) {
      res.status(400).json({ error: "Payment receipt screenshot (PNG, JPG, or WEBP) is required." });
      return;
    }
    const detected = detectImageMagicBytes(req.file.buffer);
    if (!detected.valid) {
      logAudit(req.auth.email, "REJECTED_INVALID_UPLOAD", "deposit", "", "File failed magic-byte image inspection", getClientIp(req));
      res.status(400).json({ error: "Invalid image file. Only genuine PNG, JPEG, or WEBP screenshots are permitted." });
      return;
    }
    const dupRef = db.prepare("SELECT id FROM deposits WHERE reference_id = ?").get(referenceId);
    if (dupRef) {
      res.status(409).json({ error: "This transaction reference ID has already been submitted." });
      return;
    }
    const safeFilename = `${import_node_crypto4.default.randomUUID()}.${detected.ext}`;
    const targetPath = resolveSafeUploadPath(safeFilename);
    if (!targetPath) {
      res.status(500).json({ error: "Internal upload path error." });
      return;
    }
    import_node_fs3.default.writeFileSync(targetPath, req.file.buffer);
    const info = db.prepare(
      `INSERT INTO deposits (user_id, username, user_email, method, amount, reference_id, sender_account, sender_name, screenshot_filename, screenshot_mime, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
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
      detected.mime
    );
    logAudit(
      req.auth.email,
      "DEPOSIT_SUBMITTED",
      "deposit",
      String(info.lastInsertRowid),
      `${method.toUpperCase()} ${amount} ETB Ref:${referenceId}`,
      getClientIp(req)
    );
    res.status(201).json({
      deposit: {
        id: Number(info.lastInsertRowid),
        method,
        amount,
        reference_id: referenceId,
        sender_account: senderAccount,
        sender_name: senderName,
        status: "pending",
        created_at: (/* @__PURE__ */ new Date()).toISOString()
      }
    });
  }
);
app.get("/api/deposits/:id/screenshot", requireAuth, (req, res) => {
  const depositId = Number(req.params.id);
  if (!Number.isInteger(depositId) || depositId <= 0) {
    res.status(400).json({ error: "Invalid deposit ID." });
    return;
  }
  const dep = db.prepare("SELECT user_id, screenshot_filename, screenshot_mime FROM deposits WHERE id = ?").get(depositId);
  if (!dep) {
    res.status(404).json({ error: "Deposit not found." });
    return;
  }
  if (req.auth?.role !== "admin" && req.auth?.sub !== dep.user_id) {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  const safePath = resolveSafeUploadPath(dep.screenshot_filename);
  if (!safePath || !import_node_fs3.default.existsSync(safePath)) {
    res.status(404).json({ error: "Screenshot file not found." });
    return;
  }
  res.setHeader("Content-Type", dep.screenshot_mime);
  res.setHeader("Content-Disposition", "inline");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  import_node_fs3.default.createReadStream(safePath).pipe(res);
});
app.get("/api/admin/deposits", requireAdmin, (req, res) => {
  const statusFilter = typeof req.query.status === "string" ? req.query.status : "all";
  const rows = statusFilter === "pending" || statusFilter === "approved" || statusFilter === "rejected" ? db.prepare(
    `SELECT d.*, u.balance as user_current_balance
             FROM deposits d
             LEFT JOIN users u ON u.id = d.user_id
             WHERE d.status = ?
             ORDER BY d.id DESC LIMIT 100`
  ).all(statusFilter) : db.prepare(
    `SELECT d.*, u.balance as user_current_balance
             FROM deposits d
             LEFT JOIN users u ON u.id = d.user_id
             ORDER BY CASE WHEN d.status = 'pending' THEN 0 ELSE 1 END, d.id DESC LIMIT 100`
  ).all();
  const stats = db.prepare(
    `SELECT
        COUNT(CASE WHEN status = 'pending' THEN 1 END) as pendingCount,
        COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0) as pendingVolume,
        COUNT(CASE WHEN status = 'approved' THEN 1 END) as approvedCount,
        COALESCE(SUM(CASE WHEN status = 'approved' THEN amount ELSE 0 END), 0) as approvedVolume,
        COUNT(CASE WHEN status = 'rejected' THEN 1 END) as rejectedCount
       FROM deposits`
  ).get();
  res.json({ deposits: rows, stats });
});
app.post("/api/admin/deposits/:id/approve", requireAdmin, (req, res) => {
  const depositId = Number(req.params.id);
  const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 200) : "Verified and approved";
  if (!Number.isInteger(depositId) || depositId <= 0) {
    res.status(400).json({ error: "Invalid deposit ID." });
    return;
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    const dep = db.prepare("SELECT id, user_id, amount, method, reference_id, status FROM deposits WHERE id = ?").get(depositId);
    if (!dep) {
      db.exec("ROLLBACK");
      res.status(404).json({ error: "Deposit not found." });
      return;
    }
    if (dep.status !== "pending") {
      db.exec("ROLLBACK");
      res.status(409).json({ error: `Deposit is already ${dep.status}.` });
      return;
    }
    const updated = db.prepare(
      "UPDATE deposits SET status = 'approved', admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ? AND status = 'pending'"
    ).run(note, req.auth.email, depositId);
    if (updated.changes !== 1) {
      db.exec("ROLLBACK");
      res.status(409).json({ error: "Deposit could not be approved." });
      return;
    }
    db.prepare("UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?").run(dep.amount, dep.user_id);
    const userRow = db.prepare("SELECT balance FROM users WHERE id = ?").get(dep.user_id);
    db.exec("COMMIT");
    logAudit(
      req.auth.email,
      "DEPOSIT_APPROVED",
      "deposit",
      String(depositId),
      `Credited ${dep.amount} ETB (${dep.method.toUpperCase()} Ref:${dep.reference_id})`,
      getClientIp(req)
    );
    gameEngine.sendToUser(dep.user_id, "wallet:updated", { balance: userRow.balance });
    gameEngine.sendToUser(dep.user_id, "deposit:updated", {
      id: depositId,
      status: "approved",
      amount: dep.amount,
      adminNote: note
    });
    res.json({ ok: true, newUserBalance: userRow.balance });
  } catch (err) {
    db.exec("ROLLBACK");
    console.error("approve error:", err);
    res.status(500).json({ error: "Failed to approve deposit." });
  }
});
app.post("/api/admin/deposits/:id/reject", requireAdmin, (req, res) => {
  const depositId = Number(req.params.id);
  const note = typeof req.body?.note === "string" && req.body.note.trim() ? req.body.note.trim().slice(0, 200) : "Receipt could not be verified";
  if (!Number.isInteger(depositId) || depositId <= 0) {
    res.status(400).json({ error: "Invalid deposit ID." });
    return;
  }
  const dep = db.prepare("SELECT id, user_id, amount, reference_id, status FROM deposits WHERE id = ?").get(depositId);
  if (!dep) {
    res.status(404).json({ error: "Deposit not found." });
    return;
  }
  if (dep.status !== "pending") {
    res.status(409).json({ error: `Deposit is already ${dep.status}.` });
    return;
  }
  db.prepare(
    "UPDATE deposits SET status = 'rejected', admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ? AND status = 'pending'"
  ).run(note, req.auth.email, depositId);
  logAudit(
    req.auth.email,
    "DEPOSIT_REJECTED",
    "deposit",
    String(depositId),
    `Rejected ${dep.amount} ETB Ref:${dep.reference_id}. Reason: ${note}`,
    getClientIp(req)
  );
  gameEngine.sendToUser(dep.user_id, "deposit:updated", {
    id: depositId,
    status: "rejected",
    amount: dep.amount,
    adminNote: note
  });
  res.json({ ok: true });
});
app.put("/api/admin/payment-settings", requireAdmin, (req, res) => {
  const method = req.body?.method === "cbe" ? "cbe" : req.body?.method === "telebirr" ? "telebirr" : "";
  const accountNumber = typeof req.body?.accountNumber === "string" ? req.body.accountNumber.trim() : "";
  const accountName = typeof req.body?.accountName === "string" ? req.body.accountName.trim() : "";
  const instructions = typeof req.body?.instructions === "string" ? req.body.instructions.trim() : "";
  if (!method || accountNumber.length < 4 || accountName.length < 2) {
    res.status(400).json({ error: "Valid method, account number, and account name are required." });
    return;
  }
  db.prepare(
    "UPDATE payment_settings SET account_number = ?, account_name = ?, instructions = ?, updated_at = datetime('now') WHERE method = ?"
  ).run(accountNumber, accountName, instructions, method);
  logAudit(
    req.auth.email,
    "PAYMENT_SETTINGS_UPDATED",
    "payment_settings",
    method,
    `${accountName} (${accountNumber})`,
    getClientIp(req)
  );
  res.json({ ok: true });
});
app.get("/api/admin/users", requireAdmin, (_req, res) => {
  const users = db.prepare(
    `SELECT u.id, u.email, u.username, u.full_name, u.phone, u.balance, u.is_frozen, u.created_at,
        COALESCE((SELECT SUM(amount) FROM bets WHERE user_id = u.id), 0) as total_wagered,
        COALESCE((SELECT SUM(payout) FROM bets WHERE user_id = u.id), 0) as total_won
       FROM users u
       ORDER BY u.id DESC LIMIT 100`
  ).all();
  res.json({ users });
});
app.post("/api/admin/users/:id/toggle-freeze", requireAdmin, (req, res) => {
  const userId = Number(req.params.id);
  const user = db.prepare("SELECT id, email, is_frozen FROM users WHERE id = ?").get(userId);
  if (!user) {
    res.status(404).json({ error: "User not found." });
    return;
  }
  const nextFrozen = user.is_frozen ? 0 : 1;
  db.prepare("UPDATE users SET is_frozen = ? WHERE id = ?").run(nextFrozen, userId);
  logAudit(
    req.auth.email,
    nextFrozen ? "USER_FROZEN" : "USER_UNFROZEN",
    "user",
    String(userId),
    `User: ${user.email}`,
    getClientIp(req)
  );
  res.json({ ok: true, is_frozen: nextFrozen });
});
app.get("/api/admin/audit-logs", requireAdmin, (_req, res) => {
  const logs = db.prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100").all();
  res.json({ logs });
});
app.use((err, _req, res, _next) => {
  if (err && typeof err === "object" && "code" in err && err.code === "LIMIT_FILE_SIZE") {
    res.status(400).json({ error: "Screenshot file size must not exceed 5 MB." });
    return;
  }
  console.error("Unhandled API error:", err);
  const message = err instanceof Error ? err.message : "Internal server error.";
  res.status(500).json({ error: message });
});
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  app
});
