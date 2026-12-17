const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { db } = require('./db');
const {
  IS_PROD,
  hashPassword,
  verifyPassword,
  signToken,
  attachUser,
  requireAuth,
  requireAdmin
} = require('./auth');
const { parseSets, getMatchSetScore, validateMatchSets, computeStandings } = require('./standings');

const app = express();
const PORT = Number(process.env.PORT) || 3001;

// Proxy trust: behind Nginx / Railway / Render / Fly the real client IP comes in X-Forwarded-For.
// Locally (no proxy) we must NOT trust that header, otherwise anyone could spoof their IP and bypass rate limits.
// TRUST_PROXY: number of proxy hops (default: 1 in production, 0 locally).
const trustProxyHops = process.env.TRUST_PROXY !== undefined ? Number(process.env.TRUST_PROXY) || 0 : IS_PROD ? 1 : 0;
app.set('trust proxy', trustProxyHops);
app.disable('x-powered-by');

// Security headers (allow Google Fonts & inline styles needed for team colors)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"]
      }
    },
    crossOriginEmbedderPolicy: false
  })
);

const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)
  : null;

app.use(
  cors({
    origin: allowedOrigins && allowedOrigins.length ? allowedOrigins : true
  })
);

app.use(express.json({ limit: '100kb' }));
app.use(attachUser);
app.use(refreshUserFromDb);

// Rate Limiters
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 400,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Zbyt wiele zapytań. Spróbuj ponownie za chwilę.' }
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Zbyt wiele prób logowania/rejestracji. Odczekaj 15 minut.' }
});

const voteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Zbyt wiele głosów w krótkim czasie. Spróbuj później.' }
});

const applyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Zbyt wiele zgłoszeń z tego adresu. Spróbuj później.' }
});

app.use('/api', apiLimiter);

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------
function sanitizeHttpUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
  } catch {
    return '';
  }
  return '';
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
function sanitizeColor(value, fallback) {
  const s = String(value || '').trim();
  return HEX_COLOR_RE.test(s) ? s.toLowerCase() : fallback;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function isValidEmail(email) {
  const s = String(email || '').trim();
  return s.length <= 120 && EMAIL_RE.test(s);
}

function toInt(value, fallback, min = -Infinity, max = Infinity) {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

// Short fingerprint of the password hash: changing the password invalidates every older token.
function passwordVersion(hash) {
  return crypto.createHash('sha256').update(String(hash)).digest('hex').slice(0, 16);
}

function issueToken(row) {
  return signToken({ id: row.id, email: row.email, name: row.name, role: row.role, pv: passwordVersion(row.password_hash) });
}

// Tokens only prove identity; role and account state are always re-read from the DB,
// so deleting a user, demoting an admin or changing a password takes effect immediately.
function refreshUserFromDb(req, _res, next) {
  if (!req.user) return next();
  const row = db.prepare('SELECT id, email, name, role, password_hash FROM users WHERE id = ?').get(Number(req.user.id));
  if (!row || req.user.pv !== passwordVersion(row.password_hash)) {
    req.user = null;
  } else {
    req.user = { id: row.id, email: row.email, name: row.name, role: row.role };
  }
  next();
}

function getActiveSeasonRow(requestedId = null) {
  if (requestedId) {
    const found = db.prepare('SELECT * FROM seasons WHERE id = ?').get(Number(requestedId));
    if (found) return found;
  }
  return (
    db.prepare("SELECT * FROM seasons WHERE status = 'active' ORDER BY id DESC LIMIT 1").get() ||
    db.prepare('SELECT * FROM seasons ORDER BY id DESC LIMIT 1').get()
  );
}

function formatMatchRow(m) {
  const sets = parseSets(m.sets_json);
  const score = m.status === 'finished' ? getMatchSetScore(sets) : { home: 0, away: 0, homePts: 0, awayPts: 0 };
  return {
    id: m.id,
    seasonId: m.season_id,
    divisionId: m.division_id,
    round: m.round,
    date: m.date,
    time: m.time,
    hall: m.hall,
    homeId: m.home_id,
    awayId: m.away_id,
    status: m.status,
    sets,
    score,
    mvpPlayerId: m.mvp_player_id,
    videoUrl: m.video_url || ''
  };
}

function getVoterKey(req) {
  if (req.user) return `user_${req.user.id}`;
  const headerKey = (req.headers['x-voter-id'] || '').toString().trim();
  if (headerKey) return `anon_${headerKey.slice(0, 64)}`;
  return `ip_${req.ip || 'local'}`;
}

// ---------------------------------------------------------------------------
// HEALTH CHECK (for hosting platforms)
// ---------------------------------------------------------------------------
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', env: IS_PROD ? 'production' : 'development', time: new Date().toISOString() });
});

// ---------------------------------------------------------------------------
// AUTH ROUTES
// ---------------------------------------------------------------------------
app.post('/api/auth/register', authLimiter, (req, res) => {
  const { email, name, password } = req.body || {};
  if (!email || !name || !String(name).trim() || !password || String(password).length < 8 || String(password).length > 128) {
    return res.status(400).json({ error: 'Podaj imię, e-mail oraz hasło (8–128 znaków).' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Podaj poprawny adres e-mail.' });
  }
  const normEmail = String(email).trim().toLowerCase();
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(normEmail);
  if (exists) {
    return res.status(409).json({ error: 'Konto z tym adresem e-mail już istnieje.' });
  }
  const info = db
    .prepare('INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(normEmail, String(name).trim().slice(0, 80), hashPassword(password), 'fan');

  const row = db.prepare('SELECT id, email, name, role, password_hash FROM users WHERE id = ?').get(Number(info.lastInsertRowid));
  const user = { id: row.id, email: row.email, name: row.name, role: row.role };
  res.status(201).json({ user, token: issueToken(row) });
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password || String(password).length > 128) {
    return res.status(400).json({ error: 'Podaj e-mail i hasło.' });
  }
  const row = db
    .prepare('SELECT id, email, name, password_hash, role FROM users WHERE email = ?')
    .get(String(email).trim().toLowerCase());
  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'Nieprawidłowy e-mail lub hasło.' });
  }
  const user = { id: row.id, email: row.email, name: row.name, role: row.role };
  res.json({ user, token: issueToken(row) });
});

app.post('/api/auth/change-password', authLimiter, requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword || String(newPassword).length < 8 || String(newPassword).length > 128) {
    return res.status(400).json({ error: 'Nowe hasło musi mieć od 8 do 128 znaków.' });
  }
  const row = db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    return res.status(401).json({ error: 'Aktualne hasło jest nieprawidłowe.' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.user.id);
  const fresh = db.prepare('SELECT id, email, name, role, password_hash FROM users WHERE id = ?').get(req.user.id);
  // Old tokens (other devices) stop working; this session gets a fresh one.
  res.json({ ok: true, token: issueToken(fresh) });
});

app.get('/api/auth/me', (req, res) => {
  res.json({ user: req.user || null, isProd: IS_PROD });
});

// ---------------------------------------------------------------------------
// BOOTSTRAP
// ---------------------------------------------------------------------------
app.get('/api/bootstrap', (req, res) => {
  const league = db.prepare('SELECT * FROM league_settings WHERE id = 1').get();
  const seasons = db.prepare('SELECT * FROM seasons ORDER BY id DESC').all();
  const activeSeason = getActiveSeasonRow(req.query.seasonId);
  const seasonId = activeSeason ? activeSeason.id : 1;

  const divisions = db.prepare('SELECT * FROM divisions ORDER BY sort_order ASC, id ASC').all();
  const teams = db.prepare('SELECT * FROM teams ORDER BY name ASC').all();
  const players = db.prepare('SELECT * FROM players ORDER BY number ASC, name ASC').all();
  const rawMatches = db
    .prepare('SELECT * FROM matches WHERE season_id = ? ORDER BY round ASC, date ASC, time ASC')
    .all(seasonId);
  const matches = rawMatches.map(formatMatchRow);
  const news = db.prepare('SELECT * FROM news ORDER BY id DESC LIMIT 12').all();
  const sponsors = db.prepare('SELECT * FROM sponsors ORDER BY id ASC').all();
  const playoffs = db
    .prepare('SELECT * FROM playoff_matches WHERE season_id = ? ORDER BY division_id ASC, id ASC')
    .all(seasonId);

  // Applications visible ONLY to authenticated admin (protects captain emails/phones)
  const applications =
    req.user && req.user.role === 'admin'
      ? db.prepare('SELECT * FROM team_applications ORDER BY id DESC').all()
      : [];

  const matchIds = new Set(rawMatches.map((m) => m.id));
  const voteRows = db
    .prepare('SELECT match_id, player_id, COUNT(*) as cnt FROM mvp_votes GROUP BY match_id, player_id')
    .all();
  const mvpVotes = {};
  for (const r of voteRows) {
    if (!matchIds.has(r.match_id)) continue;
    if (!mvpVotes[r.match_id]) mvpVotes[r.match_id] = {};
    mvpVotes[r.match_id][r.player_id] = Number(r.cnt);
  }

  const voterKey = getVoterKey(req);
  const myVoteRows = db
    .prepare('SELECT match_id, player_id FROM mvp_votes WHERE voter_key = ?')
    .all(voterKey);
  const userVotes = {};
  for (const r of myVoteRows) {
    if (matchIds.has(r.match_id)) userVotes[r.match_id] = r.player_id;
  }

  const standingsByDivision = {};
  for (const div of divisions) {
    const divTeams = teams.filter((t) => t.division_id === div.id);
    const divMatches = rawMatches.filter((m) => m.division_id === div.id);
    standingsByDivision[div.id] = computeStandings(divTeams, divMatches, activeSeason || {});
  }

  res.json({
    league,
    seasons,
    activeSeason,
    divisions,
    teams,
    players,
    matches,
    news,
    sponsors,
    playoffs,
    applications,
    mvpVotes,
    userVotes,
    standingsByDivision
  });
});

// ---------------------------------------------------------------------------
// SEASONS (CONFIGURABLE RULES PER SEASON)
// ---------------------------------------------------------------------------
app.post('/api/seasons', requireAdmin, (req, res) => {
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: 'Podaj nazwę sezonu (np. Sezon Wiosna 2027).' });

  const matchFormat = ['bo5', 'bo3', 'fixed3'].includes(b.match_format) ? b.match_format : 'bo5';
  const scoringMode = ['fivb', 'win3', 'win2', 'per_set'].includes(b.scoring_mode) ? b.scoring_mode : 'fivb';
  const roundsPerPair = Number(b.rounds_per_pair) === 2 ? 2 : 1;
  const playoffSpots = toInt(b.playoff_spots, 4, 0, 16);
  const relegationSpots = toInt(b.relegation_spots, 0, 0, 16);
  const setAsActive = b.setAsActive !== false;

  if (setAsActive) {
    db.prepare("UPDATE seasons SET status = 'archived' WHERE status = 'active'").run();
  }

  const info = db
    .prepare(`
      INSERT INTO seasons (name, status, match_format, scoring_mode, rounds_per_pair, playoff_spots, relegation_spots)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      String(b.name).trim().slice(0, 60),
      setAsActive ? 'active' : 'planned',
      matchFormat,
      scoringMode,
      roundsPerPair,
      playoffSpots,
      relegationSpots
    );

  if (setAsActive) {
    db.prepare('UPDATE league_settings SET season = ?, playoff_spots = ?, relegation_spots = ? WHERE id = 1').run(
      String(b.name).trim().slice(0, 60),
      playoffSpots,
      relegationSpots
    );
  }

  res.status(201).json(db.prepare('SELECT * FROM seasons WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/seasons/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM seasons WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Nie znaleziono sezonu.' });

  const b = req.body || {};
  const nextStatus = ['active', 'planned', 'archived'].includes(b.status) ? b.status : existing.status;
  if (nextStatus === 'active' && existing.status !== 'active') {
    db.prepare("UPDATE seasons SET status = 'archived' WHERE status = 'active' AND id != ?").run(id);
  }

  const nextName = b.name ? String(b.name).trim().slice(0, 60) : existing.name;
  const nextFormat = ['bo5', 'bo3', 'fixed3'].includes(b.match_format) ? b.match_format : existing.match_format;
  const nextScoring = ['fivb', 'win3', 'win2', 'per_set'].includes(b.scoring_mode) ? b.scoring_mode : existing.scoring_mode;
  const nextRounds = b.rounds_per_pair !== undefined ? (Number(b.rounds_per_pair) === 2 ? 2 : 1) : existing.rounds_per_pair;
  const nextPlayoff = b.playoff_spots !== undefined ? toInt(b.playoff_spots, existing.playoff_spots, 0, 16) : existing.playoff_spots;
  const nextRel = b.relegation_spots !== undefined ? toInt(b.relegation_spots, existing.relegation_spots, 0, 16) : existing.relegation_spots;

  db.prepare(`
    UPDATE seasons
    SET name = ?, status = ?, match_format = ?, scoring_mode = ?, rounds_per_pair = ?, playoff_spots = ?, relegation_spots = ?
    WHERE id = ?
  `).run(nextName, nextStatus, nextFormat, nextScoring, nextRounds, nextPlayoff, nextRel, id);

  if (nextStatus === 'active') {
    db.prepare('UPDATE league_settings SET season = ?, playoff_spots = ?, relegation_spots = ? WHERE id = 1').run(
      nextName,
      nextPlayoff,
      nextRel
    );
  }

  res.json(db.prepare('SELECT * FROM seasons WHERE id = ?').get(id));
});

// ---------------------------------------------------------------------------
// LEAGUE SETTINGS & DIVISIONS (ADMIN)
// ---------------------------------------------------------------------------
app.put('/api/league', requireAdmin, (req, res) => {
  const b = req.body || {};
  db.prepare(`
    UPDATE league_settings
    SET name = ?, subtitle = ?, season = ?, city = ?, contact_email = ?, contact_phone = ?,
        primary_color = ?, accent_color = ?, playoff_spots = ?, relegation_spots = ?, require_login_to_vote = ?
    WHERE id = 1
  `).run(
    String(b.name || 'VOLLEY PRO LEAGUE').trim().slice(0, 80),
    String(b.subtitle || '').trim().slice(0, 400),
    String(b.season || 'Sezon 2026/27').trim().slice(0, 40),
    String(b.city || '').trim().slice(0, 120),
    String(b.contact_email || '').trim().slice(0, 120),
    String(b.contact_phone || '').trim().slice(0, 40),
    sanitizeColor(b.primary_color, '#f59e0b'),
    sanitizeColor(b.accent_color, '#38bdf8'),
    toInt(b.playoff_spots, 4, 0, 16),
    toInt(b.relegation_spots, 2, 0, 16),
    b.require_login_to_vote ? 1 : 0
  );
  res.json(db.prepare('SELECT * FROM league_settings WHERE id = 1').get());
});

app.post('/api/divisions', requireAdmin, (req, res) => {
  const { name, short_name } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Podaj nazwę dywizji.' });
  const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM divisions').get().m;
  const info = db
    .prepare('INSERT INTO divisions (name, short_name, sort_order) VALUES (?, ?, ?)')
    .run(String(name).trim().slice(0, 60), String(short_name || name).trim().slice(0, 20), Number(maxOrder) + 1);
  res.status(201).json(db.prepare('SELECT * FROM divisions WHERE id = ?').get(info.lastInsertRowid));
});

// ---------------------------------------------------------------------------
// TEAMS & PLAYERS (ADMIN CRUD)
// ---------------------------------------------------------------------------
app.post('/api/teams', requireAdmin, (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.short || !b.division_id) {
    return res.status(400).json({ error: 'Podaj nazwę, skrót i dywizję drużyny.' });
  }
  if (!db.prepare('SELECT id FROM divisions WHERE id = ?').get(Number(b.division_id))) {
    return res.status(400).json({ error: 'Wybrana dywizja nie istnieje.' });
  }
  const info = db
    .prepare(`
      INSERT INTO teams (division_id, name, short, color, coach, hall, founded, motto)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      Number(b.division_id),
      String(b.name).trim().slice(0, 60),
      String(b.short).trim().toUpperCase().slice(0, 4),
      sanitizeColor(b.color, '#38bdf8'),
      String(b.coach || '').trim().slice(0, 60),
      String(b.hall || '').trim().slice(0, 100),
      toInt(b.founded, new Date().getFullYear(), 1900, 2100),
      String(b.motto || '').trim().slice(0, 140)
    );
  res.status(201).json(db.prepare('SELECT * FROM teams WHERE id = ?').get(info.lastInsertRowid));
});

app.delete('/api/teams/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM teams WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/players', requireAdmin, (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.team_id) {
    return res.status(400).json({ error: 'Podaj imię i nazwisko oraz drużynę zawodnika.' });
  }
  if (!db.prepare('SELECT id FROM teams WHERE id = ?').get(Number(b.team_id))) {
    return res.status(400).json({ error: 'Wybrana drużyna nie istnieje.' });
  }
  const info = db
    .prepare(`
      INSERT INTO players (team_id, number, name, position, height, points, aces, blocks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      Number(b.team_id),
      toInt(b.number, 1, 0, 99),
      String(b.name).trim().slice(0, 80),
      String(b.position || 'Przyjmujący').slice(0, 30),
      toInt(b.height, 190, 120, 240),
      toInt(b.points, 0, 0, 100000),
      toInt(b.aces, 0, 0, 100000),
      toInt(b.blocks, 0, 0, 100000)
    );
  res.status(201).json(db.prepare('SELECT * FROM players WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/players/:id', requireAdmin, (req, res) => {
  const b = req.body || {};
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM players WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Nie znaleziono zawodnika.' });
  db.prepare(`
    UPDATE players
    SET number = ?, name = ?, position = ?, height = ?, points = ?, aces = ?, blocks = ?
    WHERE id = ?
  `).run(
    toInt(b.number, existing.number, 0, 99),
    b.name ? String(b.name).trim().slice(0, 80) : existing.name,
    b.position ? String(b.position).slice(0, 30) : existing.position,
    toInt(b.height, existing.height, 120, 240),
    toInt(b.points, existing.points, 0, 100000),
    toInt(b.aces, existing.aces, 0, 100000),
    toInt(b.blocks, existing.blocks, 0, 100000),
    id
  );
  res.json(db.prepare('SELECT * FROM players WHERE id = ?').get(id));
});

app.delete('/api/players/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM players WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// MATCHES & SCHEDULE GENERATOR
// ---------------------------------------------------------------------------
app.post('/api/matches', requireAdmin, (req, res) => {
  const b = req.body || {};
  if (!b.division_id || !b.home_id || !b.away_id || !b.date || !b.time) {
    return res.status(400).json({ error: 'Uzupełnij wszystkie wymagane pola meczu.' });
  }
  if (Number(b.home_id) === Number(b.away_id)) {
    return res.status(400).json({ error: 'Gospodarz i gość muszą być różnymi drużynami.' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date)) || !/^\d{2}:\d{2}$/.test(String(b.time))) {
    return res.status(400).json({ error: 'Niepoprawny format daty lub godziny.' });
  }
  const season = getActiveSeasonRow(b.season_id);
  const info = db
    .prepare(`
      INSERT INTO matches (season_id, division_id, round, date, time, hall, home_id, away_id, status, sets_json, mvp_player_id, video_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', '[]', NULL, ?)
    `)
    .run(
      season.id,
      Number(b.division_id),
      toInt(b.round, 1, 1, 200),
      String(b.date),
      String(b.time),
      String(b.hall || '').trim().slice(0, 100),
      Number(b.home_id),
      Number(b.away_id),
      sanitizeHttpUrl(b.videoUrl)
    );
  res.status(201).json(formatMatchRow(db.prepare('SELECT * FROM matches WHERE id = ?').get(info.lastInsertRowid)));
});

app.put('/api/matches/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM matches WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Nie znaleziono meczu.' });

  const season = getActiveSeasonRow(existing.season_id);
  const b = req.body || {};
  const status = b.status === 'scheduled' ? 'scheduled' : 'finished';
  let sets = [];

  if (status === 'finished') {
    sets = (Array.isArray(b.sets) ? b.sets : [])
      .slice(0, 5)
      .map((pair) => (Array.isArray(pair) ? [toInt(pair[0], 0, 0, 99), toInt(pair[1], 0, 0, 99)] : [0, 0]));
    const errMsg = validateMatchSets(sets, season?.match_format || 'bo5');
    if (errMsg) return res.status(400).json({ error: errMsg });
  }

  db.prepare(`
    UPDATE matches
    SET round = ?, date = ?, time = ?, hall = ?, status = ?, sets_json = ?, mvp_player_id = ?, video_url = ?
    WHERE id = ?
  `).run(
    b.round !== undefined ? toInt(b.round, existing.round, 1, 200) : existing.round,
    b.date && /^\d{4}-\d{2}-\d{2}$/.test(String(b.date)) ? String(b.date) : existing.date,
    b.time && /^\d{2}:\d{2}$/.test(String(b.time)) ? String(b.time) : existing.time,
    b.hall !== undefined ? String(b.hall).trim().slice(0, 100) : existing.hall,
    status,
    JSON.stringify(status === 'finished' ? sets : []),
    status === 'finished' && b.mvpPlayerId &&
      db.prepare('SELECT id FROM players WHERE id = ? AND team_id IN (?, ?)').get(Number(b.mvpPlayerId), existing.home_id, existing.away_id)
      ? Number(b.mvpPlayerId)
      : null,
    b.videoUrl !== undefined ? sanitizeHttpUrl(b.videoUrl) : existing.video_url,
    id
  );

  res.json(formatMatchRow(db.prepare('SELECT * FROM matches WHERE id = ?').get(id)));
});

app.delete('/api/matches/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM matches WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/matches/generate', requireAdmin, (req, res) => {
  const { season_id, division_id, start_date, start_round, default_hall } = req.body || {};
  const season = getActiveSeasonRow(season_id);
  const divId = Number(division_id);
  const teams = db.prepare('SELECT * FROM teams WHERE division_id = ? ORDER BY id ASC').all(divId);
  if (teams.length < 2) {
    return res.status(400).json({ error: 'Potrzebujesz co najmniej 2 drużyn w dywizji.' });
  }

  const list = [...teams];
  if (list.length % 2 === 1) list.push(null);
  const n = list.length;
  const singleLegRounds = n - 1;
  const legs = season?.rounds_per_pair === 2 ? 2 : 1;
  const baseDate = new Date(`${/^\d{4}-\d{2}-\d{2}$/.test(String(start_date)) ? start_date : new Date().toISOString().slice(0, 10)}T12:00:00Z`);
  const firstRound = Number(start_round) || 1;
  const slots = ['17:00', '18:45', '17:30', '19:30'];

  const insert = db.prepare(`
    INSERT INTO matches (season_id, division_id, round, date, time, hall, home_id, away_id, status, sets_json, mvp_player_id, video_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', '[]', NULL, '')
  `);

  let createdCount = 0;
  db.exec('BEGIN');
  try {
    for (let leg = 0; leg < legs; leg++) {
      const legList = [...list];
      for (let r = 0; r < singleLegRounds; r++) {
        const totalRoundIdx = leg * singleLegRounds + r;
        const roundDate = new Date(baseDate.getTime() + totalRoundIdx * 7 * 86400000);
        const isoDate = roundDate.toISOString().slice(0, 10);
        let slotIdx = 0;
        for (let i = 0; i < n / 2; i++) {
          const tA = legList[i];
          const tB = legList[n - 1 - i];
          if (tA && tB) {
            const swap = (r + leg) % 2 === 1;
            const home = swap ? tB : tA;
            const away = swap ? tA : tB;
            insert.run(
              season.id,
              divId,
              firstRound + totalRoundIdx,
              isoDate,
              slots[slotIdx % slots.length],
              String(default_hall || home.hall || 'Hala Główna').trim().slice(0, 100),
              home.id,
              away.id
            );
            createdCount++;
            slotIdx++;
          }
        }
        const last = legList.pop();
        legList.splice(1, 0, last);
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.status(201).json({ created: createdCount, rounds: singleLegRounds * legs, legs });
});

// ---------------------------------------------------------------------------
// PLAY-OFF BRACKET (TOP 4 -> SF1, SF2 -> 3RD PLACE & FINAL)
// ---------------------------------------------------------------------------
app.post('/api/playoffs/generate', requireAdmin, (req, res) => {
  const season = getActiveSeasonRow(req.body?.season_id);
  const divId = Number(req.body?.division_id);
  const divTeams = db.prepare('SELECT * FROM teams WHERE division_id = ?').all(divId);
  const divMatches = db
    .prepare('SELECT * FROM matches WHERE division_id = ? AND season_id = ?')
    .all(divId, season.id);
  const standings = computeStandings(divTeams, divMatches, season);

  if (season.playoff_spots === 0) {
    return res.status(400).json({ error: 'Ten sezon nie przewiduje fazy Play-off (zmień to w ustawieniach sezonu).' });
  }
  if (standings.length < 4) {
    return res.status(400).json({ error: 'Drabinka Play-off wymaga co najmniej 4 drużyn w dywizji.' });
  }

  const [t1, t2, t3, t4] = standings.slice(0, 4).map((r) => r.team);
  db.prepare('DELETE FROM playoff_matches WHERE division_id = ? AND season_id = ?').run(divId, season.id);

  const ins = db.prepare(`
    INSERT INTO playoff_matches (season_id, division_id, stage, label, date, time, hall, home_id, away_id, home_score, away_score, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'scheduled')
  `);
  ins.run(season.id, divId, 'sf1', 'Półfinał 1 (#1 vs #4)', '2027-02-06', '17:00', t1.hall || 'Arena Główna', t1.id, t4.id);
  ins.run(season.id, divId, 'sf2', 'Półfinał 2 (#2 vs #3)', '2027-02-06', '19:00', t2.hall || 'Arena Główna', t2.id, t3.id);
  ins.run(season.id, divId, 'third', 'Mecz o 3. miejsce', '2027-02-13', '17:00', 'Arena Główna', null, null);
  ins.run(season.id, divId, 'final', 'Wielki Finał', '2027-02-13', '19:00', 'Arena Główna', null, null);

  res.status(201).json({ ok: true });
});

app.put('/api/playoffs/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const pm = db.prepare('SELECT * FROM playoff_matches WHERE id = ?').get(id);
  if (!pm) return res.status(404).json({ error: 'Nie znaleziono meczu Play-off.' });

  if (!pm.home_id || !pm.away_id) {
    return res.status(400).json({ error: 'Para tego meczu nie jest jeszcze znana — najpierw wpisz wyniki półfinałów.' });
  }

  const season = getActiveSeasonRow(pm.season_id);
  const format = season?.match_format || 'bo5';
  const h = Number(req.body?.home_score);
  const a = Number(req.body?.away_score);
  const valid =
    Number.isInteger(h) && Number.isInteger(a) && h >= 0 && a >= 0 && h !== a &&
    (format === 'fixed3'
      ? h + a === 3
      : Math.max(h, a) === (format === 'bo3' ? 2 : 3) && Math.min(h, a) < (format === 'bo3' ? 2 : 3));
  if (!valid) {
    const hint = format === 'bo5' ? '3:0, 3:1 lub 3:2' : format === 'bo3' ? '2:0 lub 2:1' : '3:0 lub 2:1';
    return res.status(400).json({ error: `Niepoprawny wynik w setach — dozwolone: ${hint}.` });
  }

  db.prepare(`
    UPDATE playoff_matches
    SET home_score = ?, away_score = ?, status = 'finished', date = ?, time = ?, hall = ?
    WHERE id = ?
  `).run(
    h,
    a,
    /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.date || '')) ? req.body.date : pm.date,
    /^\d{2}:\d{2}$/.test(String(req.body.time || '')) ? req.body.time : pm.time,
    req.body.hall !== undefined ? String(req.body.hall).trim().slice(0, 100) : pm.hall,
    id
  );

  if (pm.stage === 'sf1' || pm.stage === 'sf2') {
    const winnerId = h > a ? pm.home_id : pm.away_id;
    const loserId = h > a ? pm.away_id : pm.home_id;
    const col = pm.stage === 'sf1' ? 'home_id' : 'away_id';
    db.prepare(`UPDATE playoff_matches SET ${col} = ? WHERE season_id = ? AND division_id = ? AND stage = 'final'`).run(winnerId, pm.season_id, pm.division_id);
    db.prepare(`UPDATE playoff_matches SET ${col} = ? WHERE season_id = ? AND division_id = ? AND stage = 'third'`).run(loserId, pm.season_id, pm.division_id);
  }

  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// MVP VOTING
// ---------------------------------------------------------------------------
app.post('/api/mvp/vote', voteLimiter, (req, res) => {
  const league = db.prepare('SELECT require_login_to_vote FROM league_settings WHERE id = 1').get();
  if (league && league.require_login_to_vote && !req.user) {
    return res.status(401).json({ error: 'W tej lidze głosowanie na MVP wymaga zalogowania.' });
  }

  const mId = Number(req.body?.matchId);
  const pId = Number(req.body?.playerId);
  if (!mId || !pId) {
    return res.status(400).json({ error: 'Wybierz mecz i zawodnika.' });
  }

  const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(mId);
  if (!match || match.status !== 'finished') {
    return res.status(400).json({ error: 'Głosować można tylko na rozegrane mecze.' });
  }

  const player = db.prepare('SELECT * FROM players WHERE id = ?').get(pId);
  if (!player || (player.team_id !== match.home_id && player.team_id !== match.away_id)) {
    return res.status(400).json({ error: 'Wybrany zawodnik nie grał w tym meczu.' });
  }

  const voterKey = getVoterKey(req);
  db.prepare(`
    INSERT INTO mvp_votes (match_id, player_id, voter_key)
    VALUES (?, ?, ?)
    ON CONFLICT(match_id, voter_key) DO UPDATE SET player_id = excluded.player_id, created_at = datetime('now')
  `).run(mId, pId, voterKey);

  res.json({ ok: true, matchId: mId, playerId: pId });
});

// ---------------------------------------------------------------------------
// SPONSORS, NEWS & TEAM APPLICATIONS
// ---------------------------------------------------------------------------
app.post('/api/sponsors', requireAdmin, (req, res) => {
  const { name, tier, website, color } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Podaj nazwę sponsora.' });
  const info = db
    .prepare('INSERT INTO sponsors (name, tier, website, color) VALUES (?, ?, ?, ?)')
    .run(
      String(name).trim().slice(0, 60),
      String(tier || 'Partner').trim().slice(0, 40),
      sanitizeHttpUrl(website),
      sanitizeColor(color, '#38bdf8')
    );
  res.status(201).json(db.prepare('SELECT * FROM sponsors WHERE id = ?').get(info.lastInsertRowid));
});

app.delete('/api/sponsors/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM sponsors WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/applications', applyLimiter, (req, res) => {
  const b = req.body || {};
  if (!b.team_name || !b.captain_name || !b.contact_email || !b.division_id) {
    return res.status(400).json({ error: 'Podaj nazwę drużyny, imię kapitana, e-mail i dywizję.' });
  }
  if (!isValidEmail(b.contact_email)) {
    return res.status(400).json({ error: 'Podaj poprawny adres e-mail kapitana.' });
  }
  if (!db.prepare('SELECT id FROM divisions WHERE id = ?').get(Number(b.division_id))) {
    return res.status(400).json({ error: 'Wybrana dywizja nie istnieje.' });
  }
  const pendingCount = db.prepare("SELECT COUNT(*) AS c FROM team_applications WHERE status = 'pending'").get().c;
  if (pendingCount >= 200) {
    return res.status(429).json({ error: 'Skrzynka zgłoszeń jest pełna. Skontaktuj się z biurem ligi.' });
  }
  const info = db
    .prepare(`
      INSERT INTO team_applications (division_id, team_name, short_name, captain_name, contact_email, contact_phone, note)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      Number(b.division_id),
      String(b.team_name).trim().slice(0, 60),
      String(b.short_name || String(b.team_name).slice(0, 3)).trim().toUpperCase().slice(0, 4),
      String(b.captain_name).trim().slice(0, 60),
      String(b.contact_email).trim().slice(0, 120),
      String(b.contact_phone || '').trim().slice(0, 30),
      String(b.note || '').trim().slice(0, 300)
    );
  res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
});

app.post('/api/applications/:id/approve', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const appRow = db.prepare('SELECT * FROM team_applications WHERE id = ?').get(id);
  if (!appRow) return res.status(404).json({ error: 'Nie znaleziono zgłoszenia.' });
  if (appRow.status === 'approved') return res.status(409).json({ error: 'To zgłoszenie zostało już zatwierdzone.' });

  db.prepare(`
    INSERT INTO teams (division_id, name, short, color, coach, hall, founded, motto)
    VALUES (?, ?, ?, '#38bdf8', ?, 'Do ustalenia', ?, 'Nowa drużyna w lidze')
  `).run(appRow.division_id, appRow.team_name, appRow.short_name, appRow.captain_name, new Date().getFullYear());

  db.prepare("UPDATE team_applications SET status = 'approved' WHERE id = ?").run(id);
  res.json({ ok: true });
});

app.delete('/api/applications/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM team_applications WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/news', requireAdmin, (req, res) => {
  const { title, body, category } = req.body || {};
  if (!title || !body) {
    return res.status(400).json({ error: 'Podaj tytuł i treść komunikatu.' });
  }
  const info = db
    .prepare('INSERT INTO news (title, body, category, author_name) VALUES (?, ?, ?, ?)')
    .run(
      String(title).trim().slice(0, 120),
      String(body).trim().slice(0, 1000),
      String(category || 'Komunikat').trim().slice(0, 30),
      req.user.name || 'Biuro Ligi'
    );
  res.status(201).json(db.prepare('SELECT * FROM news WHERE id = ?').get(info.lastInsertRowid));
});

app.delete('/api/news/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM news WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// STATIC PRODUCTION FRONTEND (client/dist)
// ---------------------------------------------------------------------------
// Unknown API routes -> JSON 404 (instead of the SPA HTML)
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Nie znaleziono zasobu API.' });
});

const distDir = path.join(__dirname, '..', 'client', 'dist');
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
  console.error('[ERROR]', err);
  res.status(500).json({ error: 'Wewnętrzny błąd serwera.' });
});

const server = app.listen(PORT, () => {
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
