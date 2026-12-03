import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { DATA_DIR, db, logAudit, UPLOAD_DIR } from './db';

function resolveSigningKey(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  const keyFile = path.join(DATA_DIR, '.session_secret');
  try {
    if (fs.existsSync(keyFile)) {
      const existing = fs.readFileSync(keyFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(keyFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SIGNING_KEY = resolveSigningKey();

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

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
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
    // Perform dummy comparison to keep timing uniform
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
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
  const sig = crypto
    .createHmac('sha256', SIGNING_KEY)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');
  return `${headerB64}.${payloadB64}.${sig}`;
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SIGNING_KEY)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');

  if (!constantTimeEqualStr(sigB64, expectedSig)) return null;

  try {
    const payload = JSON.parse(base64UrlDecode(payloadB64)) as AuthTokenPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp < now) return null;
    if (!payload.jti || !payload.role || !payload.email) return null;

    // Check revocation list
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
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim();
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
    const user = db.prepare('SELECT is_frozen FROM users WHERE id = ?').get(payload.sub) as { is_frozen: number } | undefined;
    if (!user || user.is_frozen) {
      res.status(403).json({ error: 'Account is suspended. Contact support.' });
      return;
    }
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

// Sliding-window rate limiter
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

// Brute-force login lockout tracker (5 failures -> 15 min lock)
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

// Strict magic-byte inspection for uploaded payment screenshots (PNG, JPEG, WEBP only)
export function detectImageMagicBytes(buf: Buffer): { valid: boolean; ext: string; mime: string } {
  if (!buf || buf.length < 12) {
    return { valid: false, ext: '', mime: '' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { valid: true, ext: 'png', mime: 'image/png' };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { valid: true, ext: 'jpg', mime: 'image/jpeg' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { valid: true, ext: 'webp', mime: 'image/webp' };
  }
  return { valid: false, ext: '', mime: '' };
}

export function resolveSafeUploadPath(filename: string): string | null {
  const base = path.basename(filename);
  if (!/^[a-f0-9-]{36}\.(png|jpg|webp)$/i.test(base)) {
    return null;
  }
  const resolved = path.resolve(UPLOAD_DIR, base);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
    return null;
  }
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
