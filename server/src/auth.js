import crypto from 'node:crypto';

const SCRYPT_KEYLEN = 64;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_COOKIE = 'rc_session';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const [algo, salt, hash] = stored.split('$');
  if (algo !== 'scrypt' || !salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(hash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(store, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  store.run(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    hashToken(token),
    userId,
    new Date(now).toISOString(),
    new Date(now + SESSION_TTL_MS).toISOString()
  );
  return { token, maxAge: SESSION_TTL_MS / 1000 };
}

export function destroySession(store, token) {
  if (!token) return;
  store.run('DELETE FROM sessions WHERE token_hash = ?', hashToken(token));
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    out[key] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

export function sessionUser(store, token) {
  if (!token) return null;
  const row = store.get(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.is_active = 1`,
    hashToken(token),
    new Date().toISOString()
  );
  return row || null;
}

export function cookieHeader(token, maxAge) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

export function clearCookieHeader() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

// Простейший анти-брутфорс: не более 10 неудачных попыток на логин за 10 минут.
const attempts = new Map();
export function tooManyAttempts(login) {
  const rec = attempts.get(login);
  if (!rec) return false;
  if (Date.now() - rec.first > 10 * 60 * 1000) {
    attempts.delete(login);
    return false;
  }
  return rec.count >= 10;
}
export function registerFailedAttempt(login) {
  const rec = attempts.get(login);
  if (!rec || Date.now() - rec.first > 10 * 60 * 1000) {
    attempts.set(login, { count: 1, first: Date.now() });
  } else {
    rec.count += 1;
  }
}
export function clearAttempts(login) {
  attempts.delete(login);
}
