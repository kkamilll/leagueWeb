import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);

// Lightweight zero-dependency .env loader (does not overwrite existing env vars)
(function loadDotEnv() {
  const envPath = path.join(import.meta.dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
})();

const IS_PROD = process.env.NODE_ENV === 'production';
const DEV_FALLBACK_SECRET = 'volley-pro-league-local-dev-secret-2026';
const SECRET = process.env.JWT_SECRET || DEV_FALLBACK_SECRET;

if (
  IS_PROD &&
  (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24 || process.env.JWT_SECRET === DEV_FALLBACK_SECRET)
) {
  console.error(
    '[SECURITY] Błąd: W trybie NODE_ENV=production musisz ustawić bezpieczny JWT_SECRET (min. 24 znaki) w zmiennych środowiskowych!'
  );
  process.exit(1);
}

// Async scrypt runs in the thread pool, so a burst of logins does not freeze the whole server.
async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await scrypt(String(password), salt, 64);
  return `${salt}:${hash.toString('hex')}`;
}

// Compared against when the account does not exist, so response time does not reveal registered e-mails.
const DUMMY_HASH = `${'0'.repeat(32)}:${'0'.repeat(128)}`;

async function verifyPassword(password, stored) {
  const [salt, key] = String(stored || DUMMY_HASH).split(':');
  const derived = await scrypt(String(password), salt, 64);
  const keyBuf = Buffer.from(key || '', 'hex');
  return derived.length === keyBuf.length && crypto.timingSafeEqual(derived, keyBuf);
}

// Short fingerprint of the password hash: changing the password invalidates every older token.
function passwordVersion(hash) {
  return crypto.createHash('sha256').update(String(hash)).digest('hex').slice(0, 16);
}

function base64url(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function signToken(payload, expiresInSeconds = 60 * 60 * 24 * 14) {
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const body = base64url(JSON.stringify({ ...payload, exp }));
  const sig = crypto
    .createHmac('sha256', SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto
    .createHmac('sha256', SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const json = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (json.exp && json.exp < Math.floor(Date.now() / 1000)) return null;
    return json;
  } catch {
    return null;
  }
}

export { IS_PROD, hashPassword, verifyPassword, passwordVersion, signToken, verifyToken };
