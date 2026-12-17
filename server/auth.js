const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Lightweight zero-dependency .env loader (does not overwrite existing env vars)
(function loadDotEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
})();

const IS_PROD = process.env.NODE_ENV === 'production';
const DEV_FALLBACK_SECRET = 'volley-pro-league-local-dev-secret-2026';
const SECRET = process.env.JWT_SECRET || DEV_FALLBACK_SECRET;

if (IS_PROD && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24 || process.env.JWT_SECRET === DEV_FALLBACK_SECRET)) {
  console.error('[SECURITY] Błąd: W trybie NODE_ENV=production musisz ustawić bezpieczny JWT_SECRET (min. 24 znaki) w zmiennych środowiskowych!');
  process.exit(1);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function base64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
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

function extractToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

function attachUser(req, _res, next) {
  const token = extractToken(req);
  req.user = token ? verifyToken(token) : null;
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Wymagane logowanie.' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Wymagane logowanie.' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Brak uprawnień organizatora ligi.' });
  }
  next();
}

module.exports = {
  IS_PROD,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  attachUser,
  requireAuth,
  requireAdmin
};
