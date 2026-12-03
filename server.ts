import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer } from 'ws';
import { db, logAudit, UPLOAD_DIR } from './server/db.ts';
import { gameEngine, type ClientConnection } from './server/gameEngine.ts';
import {
  checkLoginLockout,
  clearFailedLogins,
  constantTimeEqualStr,
  createRateLimiter,
  detectImageMagicBytes,
  extractBearerToken,
  getClientIp,
  hashPassword,
  recordFailedLogin,
  requireAdmin,
  requireAuth,
  resolveSafeUploadPath,
  revokeToken,
  securityHeaders,
  signAuthToken,
  verifyAuthToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/security.ts';

const PORT = 3000;
const DEFAULT_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'yonasdesalegntak@gmail.com').trim().toLowerCase();

const app = express();
app.set('trust proxy', 1);
app.use(securityHeaders);
app.use(express.json({ limit: '100kb' }));

// Multer in-memory storage so we inspect magic bytes BEFORE writing to disk
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB max
    files: 1,
  },
});

const authRateLimit = createRateLimiter('auth', 15, 60 * 1000);
const depositRateLimit = createRateLimiter('deposit', 10, 60 * 1000);
const betRateLimit = createRateLimiter('bet', 60, 60 * 1000);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ========================
// USER AUTHENTICATION
// ========================
function normalizePhone(input: unknown): string {
  if (typeof input !== 'string') return '';
  let digits = input.trim().replace(/[\s\-().]/g, '');
  if (digits.startsWith('+')) {
    digits = digits.slice(1);
  }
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

app.post('/api/auth/register', authRateLimit, (req, res) => {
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
  if (rawPassword.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }

  const existingPhone = db.prepare('SELECT id FROM users WHERE phone = ?').get(cleanPhone);
  if (existingPhone) {
    res.status(409).json({ error: 'This phone number is already registered. Please sign in.' });
    return;
  }

  const generatedUsername = generateAutoUsername(cleanFullName);
  const syntheticEmail = `${cleanPhone}@phone.aviator.et`;
  const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(syntheticEmail);
  if (existingEmail) {
    res.status(409).json({ error: 'This phone number is already registered. Please sign in.' });
    return;
  }

  const passwordHash = hashPassword(rawPassword);
  const info = db
    .prepare(
      'INSERT INTO users (email, username, full_name, phone, password_hash, role, balance) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(syntheticEmail, generatedUsername, cleanFullName, cleanPhone, passwordHash, 'user', 0.0);

  const userId = Number(info.lastInsertRowid);
  const token = signAuthToken({
    sub: userId,
    email: syntheticEmail,
    username: generatedUsername,
    role: 'user',
  });

  logAudit(
    cleanPhone,
    'USER_REGISTERED',
    'user',
    String(userId),
    `Name: ${cleanFullName} · Auto-username: ${generatedUsername}`,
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
      role: 'user',
      balance: 0,
    },
  });
});

app.post('/api/auth/login', authRateLimit, (req, res) => {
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

  const user = db
    .prepare(
      'SELECT id, email, username, full_name, phone, password_hash, role, balance, is_frozen FROM users WHERE (phone != \'\' AND phone = ?) OR LOWER(email) = ? OR LOWER(username) = ?'
    )
    .get(normalizedPhone, lowerId, lowerId) as
    | {
        id: number;
        email: string;
        username: string;
        full_name: string;
        phone: string;
        password_hash: string;
        role: 'user' | 'admin';
        balance: number;
        is_frozen: number;
      }
    | undefined;

  if (!user || !verifyPassword(rawPassword, user.password_hash)) {
    recordFailedLogin(lockKey, ip);
    res.status(401).json({ error: 'Invalid phone number or password.' });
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

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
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
  const user = db
    .prepare('SELECT id, email, username, full_name, phone, role, balance FROM users WHERE id = ?')
    .get(req.auth.sub as number);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user });
});

app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.auth) {
    revokeToken(req.auth.jti, req.auth.exp);
  }
  res.json({ ok: true });
});

// ========================
// HARDENED ADMIN AUTHENTICATION
// ========================
function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}

function getClaimedAdmin(): { email: string; password_hash: string } | undefined {
  return db.prepare('SELECT email, password_hash FROM admin_bootstrap WHERE id = 1').get() as
    | { email: string; password_hash: string }
    | undefined;
}

app.get('/api/admin/status', (_req, res) => {
  const envConfigured = isEnvAdminConfigured();
  const claimed = getClaimedAdmin();
  res.json({
    needsSetup: !envConfigured && !claimed,
    adminEmailHint: envConfigured ? DEFAULT_ADMIN_EMAIL : claimed?.email || DEFAULT_ADMIN_EMAIL,
  });
});

app.post('/api/admin/bootstrap', authRateLimit, (req, res) => {
  if (isEnvAdminConfigured()) {
    res.status(403).json({ error: 'Administrator credentials are already managed via server environment.' });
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

  if (cleanEmail !== DEFAULT_ADMIN_EMAIL) {
    res.status(403).json({ error: `First-run admin claim is restricted to ${DEFAULT_ADMIN_EMAIL}.` });
    return;
  }
  if (rawPassword.length < 10 || !/[A-Z]/.test(rawPassword) || !/[0-9]/.test(rawPassword) || !/[^A-Za-z0-9]/.test(rawPassword)) {
    res.status(400).json({ error: 'Admin password must be at least 10 characters with uppercase, number, and symbol.' });
    return;
  }

  const passwordHash = hashPassword(rawPassword);
  db.exec('BEGIN IMMEDIATE');
  try {
    const doubleCheck = getClaimedAdmin();
    if (doubleCheck) {
      db.exec('ROLLBACK');
      res.status(403).json({ error: 'Administrator account already claimed.' });
      return;
    }
    db.prepare('INSERT INTO admin_bootstrap (id, email, password_hash) VALUES (1, ?, ?)').run(cleanEmail, passwordHash);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to claim admin account.' });
    return;
  }

  logAudit(cleanEmail, 'ADMIN_BOOTSTRAPPED', 'admin', '1', 'Initial admin credentials hashed with scrypt', getClientIp(req));

  const token = signAuthToken(
    {
      sub: 'admin',
      email: cleanEmail,
      username: 'Administrator',
      role: 'admin',
    },
    60 * 60 * 4 // 4h admin session TTL
  );

  res.status(201).json({
    token,
    user: {
      id: 'admin',
      email: cleanEmail,
      username: 'Administrator',
      role: 'admin',
      balance: 0,
    },
  });
});

app.post('/api/admin/login', authRateLimit, (req, res) => {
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
    valid = constantTimeEqualStr(cleanEmail, DEFAULT_ADMIN_EMAIL) && constantTimeEqualStr(rawPassword, envPass);
  } else {
    const claimed = getClaimedAdmin();
    if (!claimed) {
      res.status(409).json({ error: 'Admin account not yet initialized. Complete first-run setup.' });
      return;
    }
    valid = constantTimeEqualStr(cleanEmail, claimed.email) && verifyPassword(rawPassword, claimed.password_hash);
  }

  if (!valid) {
    recordFailedLogin(lockKey, ip);
    res.status(401).json({ error: 'Invalid administrator credentials.' });
    return;
  }

  clearFailedLogins(lockKey);
  logAudit(cleanEmail, 'ADMIN_LOGIN_SUCCESS', 'admin', '1', 'Verified admin session issued', ip);

  const token = signAuthToken(
    {
      sub: 'admin',
      email: cleanEmail,
      username: 'Administrator',
      role: 'admin',
    },
    60 * 60 * 4
  );

  res.json({
    token,
    user: {
      id: 'admin',
      email: cleanEmail,
      username: 'Administrator',
      role: 'admin',
      balance: 0,
    },
  });
});

// ========================
// AVIATOR GAME & ANALYTICS API
// ========================
app.get('/api/game/state', (req, res) => {
  const token = extractBearerToken(req);
  const auth = token ? verifyAuthToken(token) : null;
  const userId = auth && typeof auth.sub === 'number' ? auth.sub : null;
  res.json(gameEngine.getPublicState(userId));
});

app.get('/api/game/my-bets', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!req.auth || typeof req.auth.sub !== 'number') {
    res.json({ bets: [] });
    return;
  }
  const bets = db
    .prepare(
      'SELECT id, round_number, panel_index, amount, auto_cashout, cashout_multiplier, payout, status, created_at FROM bets WHERE user_id = ? ORDER BY id DESC LIMIT 50'
    )
    .all(req.auth.sub);
  res.json({ bets });
});

app.get('/api/game/top-bets', (_req, res) => {
  const top = db
    .prepare(
      "SELECT id, round_number, username, amount, cashout_multiplier, payout, created_at FROM bets WHERE status = 'cashed_out' ORDER BY payout DESC LIMIT 25"
    )
    .all();
  res.json({ bets: top });
});

app.get('/api/game/analytics', (_req, res) => {
  const rounds = db
    .prepare(
      'SELECT round_number, crash_multiplier, server_seed, server_seed_hash, client_seed, nonce, started_at, crashed_at FROM rounds ORDER BY round_number DESC LIMIT 120'
    )
    .all() as Array<{
    round_number: number;
    crash_multiplier: number;
    server_seed: string;
    server_seed_hash: string;
    client_seed: string;
    nonce: number;
    started_at: string;
    crashed_at: string;
  }>;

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
      over2xRate: Number((((values.filter((v) => v >= 2.0).length / values.length) * 100)).toFixed(1)),
      over10xRate: Number((((distribution.over10 / values.length) * 100)).toFixed(1)),
      distribution,
    },
  });
});

app.post('/api/game/bet', requireAuth, betRateLimit, (req: AuthenticatedRequest, res) => {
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

app.post('/api/game/cancel-bet', requireAuth, betRateLimit, (req: AuthenticatedRequest, res) => {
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

app.post('/api/game/cashout', requireAuth, betRateLimit, (req: AuthenticatedRequest, res) => {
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

// ========================
// TELEBIRR & CBE DEPOSITS
// ========================
app.get('/api/payments/methods', (_req, res) => {
  const methods = db.prepare('SELECT method, account_number, account_name, instructions, updated_at FROM payment_settings').all();
  res.json({ methods });
});

app.get('/api/deposits/my', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!req.auth || typeof req.auth.sub !== 'number') {
    res.json({ deposits: [] });
    return;
  }
  const deposits = db
    .prepare(
      'SELECT id, method, amount, reference_id, sender_account, sender_name, status, admin_note, created_at, reviewed_at FROM deposits WHERE user_id = ? ORDER BY id DESC LIMIT 30'
    )
    .all(req.auth.sub);
  res.json({ deposits });
});

app.post(
  '/api/deposits',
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
      rawRef ||
      `${method.toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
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
      res.status(400).json({ error: 'Valid transaction reference ID is required (4-64 alphanumeric characters).' });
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

    // Magic-byte binary inspection to block disguised scripts/SVG/HTML
    const detected = detectImageMagicBytes(req.file.buffer);
    if (!detected.valid) {
      logAudit(req.auth.email, 'REJECTED_INVALID_UPLOAD', 'deposit', '', 'File failed magic-byte image inspection', getClientIp(req));
      res.status(400).json({ error: 'Invalid image file. Only genuine PNG, JPEG, or WEBP screenshots are permitted.' });
      return;
    }

    const dupRef = db.prepare('SELECT id FROM deposits WHERE reference_id = ?').get(referenceId);
    if (dupRef) {
      res.status(409).json({ error: 'This transaction reference ID has already been submitted.' });
      return;
    }

    const safeFilename = `${crypto.randomUUID()}.${detected.ext}`;
    const targetPath = resolveSafeUploadPath(safeFilename);
    if (!targetPath) {
      res.status(500).json({ error: 'Internal upload path error.' });
      return;
    }

    fs.writeFileSync(targetPath, req.file.buffer);

    const info = db
      .prepare(
        `INSERT INTO deposits (user_id, username, user_email, method, amount, reference_id, sender_account, sender_name, screenshot_filename, screenshot_mime, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
      )
      .run(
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
      'DEPOSIT_SUBMITTED',
      'deposit',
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
        status: 'pending',
        created_at: new Date().toISOString(),
      },
    });
  }
);

// Authenticated screenshot endpoint (owner or admin only)
app.get('/api/deposits/:id/screenshot', requireAuth, (req: AuthenticatedRequest, res) => {
  const depositId = Number(req.params.id);
  if (!Number.isInteger(depositId) || depositId <= 0) {
    res.status(400).json({ error: 'Invalid deposit ID.' });
    return;
  }

  const dep = db
    .prepare('SELECT user_id, screenshot_filename, screenshot_mime FROM deposits WHERE id = ?')
    .get(depositId) as { user_id: number; screenshot_filename: string; screenshot_mime: string } | undefined;

  if (!dep) {
    res.status(404).json({ error: 'Deposit not found.' });
    return;
  }

  if (req.auth?.role !== 'admin' && req.auth?.sub !== dep.user_id) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const safePath = resolveSafeUploadPath(dep.screenshot_filename);
  if (!safePath || !fs.existsSync(safePath)) {
    res.status(404).json({ error: 'Screenshot file not found.' });
    return;
  }

  res.setHeader('Content-Type', dep.screenshot_mime);
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  fs.createReadStream(safePath).pipe(res);
});

// ========================
// ADMIN VERIFICATION PANEL API
// ========================
app.get('/api/admin/deposits', requireAdmin, (req, res) => {
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
  const rows =
    statusFilter === 'pending' || statusFilter === 'approved' || statusFilter === 'rejected'
      ? db
          .prepare(
            `SELECT d.*, u.balance as user_current_balance
             FROM deposits d
             LEFT JOIN users u ON u.id = d.user_id
             WHERE d.status = ?
             ORDER BY d.id DESC LIMIT 100`
          )
          .all(statusFilter)
      : db
          .prepare(
            `SELECT d.*, u.balance as user_current_balance
             FROM deposits d
             LEFT JOIN users u ON u.id = d.user_id
             ORDER BY CASE WHEN d.status = 'pending' THEN 0 ELSE 1 END, d.id DESC LIMIT 100`
          )
          .all();

  const stats = db
    .prepare(
      `SELECT
        COUNT(CASE WHEN status = 'pending' THEN 1 END) as pendingCount,
        COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0) as pendingVolume,
        COUNT(CASE WHEN status = 'approved' THEN 1 END) as approvedCount,
        COALESCE(SUM(CASE WHEN status = 'approved' THEN amount ELSE 0 END), 0) as approvedVolume,
        COUNT(CASE WHEN status = 'rejected' THEN 1 END) as rejectedCount
       FROM deposits`
    )
    .get();

  res.json({ deposits: rows, stats });
});

app.post('/api/admin/deposits/:id/approve', requireAdmin, (req: AuthenticatedRequest, res) => {
  const depositId = Number(req.params.id);
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : 'Verified and approved';
  if (!Number.isInteger(depositId) || depositId <= 0) {
    res.status(400).json({ error: 'Invalid deposit ID.' });
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const dep = db
      .prepare("SELECT id, user_id, amount, method, reference_id, status FROM deposits WHERE id = ?")
      .get(depositId) as
      | { id: number; user_id: number; amount: number; method: string; reference_id: string; status: string }
      | undefined;

    if (!dep) {
      db.exec('ROLLBACK');
      res.status(404).json({ error: 'Deposit not found.' });
      return;
    }
    if (dep.status !== 'pending') {
      db.exec('ROLLBACK');
      res.status(409).json({ error: `Deposit is already ${dep.status}.` });
      return;
    }

    const updated = db
      .prepare(
        "UPDATE deposits SET status = 'approved', admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ? AND status = 'pending'"
      )
      .run(note, req.auth!.email, depositId);

    if (updated.changes !== 1) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'Deposit could not be approved.' });
      return;
    }

    db.prepare('UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?').run(dep.amount, dep.user_id);
    const userRow = db.prepare('SELECT balance FROM users WHERE id = ?').get(dep.user_id) as { balance: number };
    db.exec('COMMIT');

    logAudit(
      req.auth!.email,
      'DEPOSIT_APPROVED',
      'deposit',
      String(depositId),
      `Credited ${dep.amount} ETB (${dep.method.toUpperCase()} Ref:${dep.reference_id})`,
      getClientIp(req)
    );

    gameEngine.sendToUser(dep.user_id, 'wallet:updated', { balance: userRow.balance });
    gameEngine.sendToUser(dep.user_id, 'deposit:updated', {
      id: depositId,
      status: 'approved',
      amount: dep.amount,
      adminNote: note,
    });

    res.json({ ok: true, newUserBalance: userRow.balance });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('approve error:', err);
    res.status(500).json({ error: 'Failed to approve deposit.' });
  }
});

app.post('/api/admin/deposits/:id/reject', requireAdmin, (req: AuthenticatedRequest, res) => {
  const depositId = Number(req.params.id);
  const note = typeof req.body?.note === 'string' && req.body.note.trim() ? req.body.note.trim().slice(0, 200) : 'Receipt could not be verified';
  if (!Number.isInteger(depositId) || depositId <= 0) {
    res.status(400).json({ error: 'Invalid deposit ID.' });
    return;
  }

  const dep = db.prepare('SELECT id, user_id, amount, reference_id, status FROM deposits WHERE id = ?').get(depositId) as
    | { id: number; user_id: number; amount: number; reference_id: string; status: string }
    | undefined;

  if (!dep) {
    res.status(404).json({ error: 'Deposit not found.' });
    return;
  }
  if (dep.status !== 'pending') {
    res.status(409).json({ error: `Deposit is already ${dep.status}.` });
    return;
  }

  db.prepare(
    "UPDATE deposits SET status = 'rejected', admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ? AND status = 'pending'"
  ).run(note, req.auth!.email, depositId);

  logAudit(
    req.auth!.email,
    'DEPOSIT_REJECTED',
    'deposit',
    String(depositId),
    `Rejected ${dep.amount} ETB Ref:${dep.reference_id}. Reason: ${note}`,
    getClientIp(req)
  );

  gameEngine.sendToUser(dep.user_id, 'deposit:updated', {
    id: depositId,
    status: 'rejected',
    amount: dep.amount,
    adminNote: note,
  });

  res.json({ ok: true });
});

app.put('/api/admin/payment-settings', requireAdmin, (req: AuthenticatedRequest, res) => {
  const method = req.body?.method === 'cbe' ? 'cbe' : req.body?.method === 'telebirr' ? 'telebirr' : '';
  const accountNumber = typeof req.body?.accountNumber === 'string' ? req.body.accountNumber.trim() : '';
  const accountName = typeof req.body?.accountName === 'string' ? req.body.accountName.trim() : '';
  const instructions = typeof req.body?.instructions === 'string' ? req.body.instructions.trim() : '';

  if (!method || accountNumber.length < 4 || accountName.length < 2) {
    res.status(400).json({ error: 'Valid method, account number, and account name are required.' });
    return;
  }

  db.prepare(
    "UPDATE payment_settings SET account_number = ?, account_name = ?, instructions = ?, updated_at = datetime('now') WHERE method = ?"
  ).run(accountNumber, accountName, instructions, method);

  logAudit(
    req.auth!.email,
    'PAYMENT_SETTINGS_UPDATED',
    'payment_settings',
    method,
    `${accountName} (${accountNumber})`,
    getClientIp(req)
  );

  res.json({ ok: true });
});

app.get('/api/admin/users', requireAdmin, (_req, res) => {
  const users = db
    .prepare(
      `SELECT u.id, u.email, u.username, u.full_name, u.phone, u.balance, u.is_frozen, u.created_at,
        COALESCE((SELECT SUM(amount) FROM bets WHERE user_id = u.id), 0) as total_wagered,
        COALESCE((SELECT SUM(payout) FROM bets WHERE user_id = u.id), 0) as total_won
       FROM users u
       ORDER BY u.id DESC LIMIT 100`
    )
    .all();
  res.json({ users });
});

app.post('/api/admin/users/:id/toggle-freeze', requireAdmin, (req: AuthenticatedRequest, res) => {
  const userId = Number(req.params.id);
  const user = db.prepare('SELECT id, email, is_frozen FROM users WHERE id = ?').get(userId) as
    | { id: number; email: string; is_frozen: number }
    | undefined;
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const nextFrozen = user.is_frozen ? 0 : 1;
  db.prepare('UPDATE users SET is_frozen = ? WHERE id = ?').run(nextFrozen, userId);

  logAudit(
    req.auth!.email,
    nextFrozen ? 'USER_FROZEN' : 'USER_UNFROZEN',
    'user',
    String(userId),
    `User: ${user.email}`,
    getClientIp(req)
  );

  res.json({ ok: true, is_frozen: nextFrozen });
});

app.get('/api/admin/audit-logs', requireAdmin, (_req, res) => {
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100').all();
  res.json({ logs });
});

// Multer error handler
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
    res.status(400).json({ error: 'Screenshot file size must not exceed 5 MB.' });
    return;
  }
  next(err);
});

async function startServer() {
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const conn: ClientConnection = { ws, userId: null, role: null };
    gameEngine.registerClient(conn);

    // Send initial game snapshot immediately
    ws.send(JSON.stringify({ event: 'init', data: gameEngine.getPublicState(null) }));

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
        if (msg.type === 'auth' && typeof msg.token === 'string') {
          const auth = verifyAuthToken(msg.token);
          if (auth) {
            conn.userId = typeof auth.sub === 'number' ? auth.sub : null;
            conn.role = auth.role;
            ws.send(JSON.stringify({ event: 'init', data: gameEngine.getPublicState(conn.userId) }));
          }
        } else if (msg.type === 'logout') {
          conn.userId = null;
          conn.role = null;
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      gameEngine.unregisterClient(conn);
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Aviator Ethiopia server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
