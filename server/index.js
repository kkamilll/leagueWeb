import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { db, DB_PATH } from './db.js';
import { backupDb } from './backupDb.js';
import * as auth from './auth.js';
import { registerApi } from './api.js';

const { IS_PROD } = auth;
const app = express();
const PORT = Number(process.env.PORT) || 3001;
// Local mode has public demo passwords, so by default it is reachable only from this computer.
const HOST = process.env.HOST || (IS_PROD ? '0.0.0.0' : '127.0.0.1');

// Proxy trust: behind Nginx / Railway / Render / Fly the real client IP comes in X-Forwarded-For.
// Locally (no proxy) we must NOT trust that header, otherwise anyone could spoof their IP and bypass rate limits.
// TRUST_PROXY: number of proxy hops (default: 1 in production, 0 locally).
const trustProxyHops = process.env.TRUST_PROXY !== undefined ? Number(process.env.TRUST_PROXY) || 0 : IS_PROD ? 1 : 0;
app.set('trust proxy', trustProxyHops);
app.disable('x-powered-by');

// Security headers ('unsafe-inline' styles are needed for team colors)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        // Locally the app runs over plain HTTP
        upgradeInsecureRequests: IS_PROD ? [] : null
      }
    },
    strictTransportSecurity: IS_PROD
  })
);

// By default only the same origin may call the API. CORS_ORIGIN allows a frontend hosted elsewhere.
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean);
if (allowedOrigins.length) app.use(cors({ origin: allowedOrigins }));

const limiter = (max, error, options = {}) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error },
    ...options
  });

app.use('/api', limiter(600, 'Zbyt wiele zapytań. Spróbuj ponownie za chwilę.'));
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.json({ limit: '100kb' }));

registerApi(app, {
  db,
  auth,
  isProd: IS_PROD,
  backup: () => path.basename(backupDb(db, DB_PATH)),
  limits: {
    // Only failed attempts count, so people sharing one Wi-Fi do not block each other.
    login: limiter(15, 'Zbyt wiele nieudanych prób. Odczekaj 15 minut.', { skipSuccessfulRequests: true }),
    register: limiter(10, 'Zbyt wiele rejestracji z tego adresu. Odczekaj 15 minut.'),
    vote: limiter(40, 'Zbyt wiele głosów w krótkim czasie. Spróbuj później.'),
    apply: limiter(10, 'Zbyt wiele zgłoszeń z tego adresu. Spróbuj później.')
  }
});

// Static production frontend (client/dist)
const distDir = path.join(import.meta.dirname, '..', 'client', 'dist');
if (fs.existsSync(distDir)) {
  // Hashed Vite assets can be cached forever; index.html must always be revalidated.
  app.use('/assets', express.static(path.join(distDir, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use(express.static(distDir, { index: false }));
  app.get('*', (_req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  console.warn('[VOLLEY PRO LEAGUE] Brak client/dist — uruchom "npm run build", aby serwować frontend.');
}

// Central error handler: never leak stack traces to clients
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Niepoprawny format danych (JSON).' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Przesłane dane są zbyt duże.' });
  }
  if (err && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: 'Niepoprawne żądanie.' });
  }
  console.error('[ERROR]', err);
  res.status(500).json({ error: 'Wewnętrzny błąd serwera.' });
});

const server = app.listen(PORT, HOST, () => {
  console.log(`[VOLLEY PRO LEAGUE] Server (${IS_PROD ? 'PRODUCTION' : 'DEV'}) running on http://localhost:${PORT}`);
});

function shutdown(signal) {
  console.log(`[VOLLEY PRO LEAGUE] ${signal} — zamykanie serwera...`);
  server.close(() => {
    try {
      db.close();
    } catch {
      /* already closed */
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
