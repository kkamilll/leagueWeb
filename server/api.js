// League API: every route and permission check.
// No Node.js imports: the server mounts it on Express and the GitHub Pages demo runs it in the browser.
import { parseSets, getMatchSetScore, validateMatchSets, walkoverSets, computeStandings } from './standings.js';

/**
 * @param app     Express app (or the browser router with the same use/get/post/put/delete methods)
 * @param deps.db      { exec, prepare(sql) -> { get, all, run } }
 * @param deps.auth    hashPassword, verifyPassword, passwordVersion, signToken, verifyToken
 * @param deps.limits  rate limiting middleware: login, register, vote, apply
 * @param deps.backup  optional; saves a copy of the database and returns its name
 */
export function registerApi(app, { db, auth, limits, isProd, backup }) {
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

  /** Trimmed text from user input; objects and arrays become an empty string. */
  function text(value, max) {
    return typeof value === 'string' || typeof value === 'number' ? String(value).trim().slice(0, max) : '';
  }

  /** Small image sent by the panel as a data URL; anything else becomes an empty string. */
  function sanitizeLogo(value) {
    const s = typeof value === 'string' ? value : '';
    return s.length <= 70000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(s) ? s : '';
  }

  /** Height in cm; 0 means unknown. */
  function toHeight(value, fallback = 0) {
    const n = toInt(value === '' ? 0 : value, fallback, 0, 240);
    return n < 120 ? 0 : n;
  }

  /** YYYY-MM-DD that exists in the calendar (rejects 2027-02-31). */
  function isDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const d = new Date(`${value}T12:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
  }

  function isTime(value) {
    return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  }

  function addDays(isoDate, days) {
    return new Date(new Date(`${isoDate}T12:00:00Z`).getTime() + days * 86400000).toISOString().slice(0, 10);
  }

  function transaction(fn) {
    db.exec('BEGIN');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  /** Passes errors from async handlers to the error middleware (Express 4 does not). */
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  function toInt(value, fallback, min = -Infinity, max = Infinity) {
    const n = Math.trunc(Number(value));
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function publicUser(row) {
    return { id: row.id, email: row.email, name: row.name, role: row.role };
  }

  function issueToken(row) {
    return auth.signToken({ id: row.id, pv: auth.passwordVersion(row.password_hash) });
  }

  // Tokens only prove identity; role and account state are always re-read from the DB,
  // so deleting a user, demoting an admin or changing a password takes effect immediately.
  function attachUser(req, _res, next) {
    const header = String(req.headers.authorization || '');
    const claims = header.startsWith('Bearer ') ? auth.verifyToken(header.slice(7).trim()) : null;
    const row =
      claims &&
      db.prepare('SELECT id, email, name, role, password_hash FROM users WHERE id = ?').get(Number(claims.id));
    req.user =
      row && claims.pv === auth.passwordVersion(row.password_hash)
        ? { id: row.id, email: row.email, name: row.name, role: row.role }
        : null;
    next();
  }

  function requireAuth(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Wymagane logowanie.' });
    next();
  }

  function requireAdmin(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Wymagane logowanie.' });
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Brak uprawnień organizatora ligi.' });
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
      walkover: m.walkover,
      mvpPlayerId: m.mvp_player_id,
      videoUrl: m.video_url || ''
    };
  }

  const adjustmentsFor = (seasonId) =>
    db.prepare('SELECT * FROM standings_adjustments WHERE season_id = ? ORDER BY id').all(seasonId);

  /** Teams of the division, plus those that played in it this season and have moved since. */
  function standingsFor(divisionId, season, teams, seasonMatches, adjustments) {
    const matches = seasonMatches.filter((m) => m.division_id === divisionId);
    const played = new Set(matches.flatMap((m) => [m.home_id, m.away_id]));
    // A closed season keeps only its own teams, not those that joined later
    const closed = season?.status === 'archived' && played.size > 0;
    const members = teams.filter((t) => played.has(t.id) || (!closed && t.division_id === divisionId));
    return computeStandings(members, matches, season || {}, adjustments);
  }

  function getVoterKey(req) {
    if (req.user) return `user_${req.user.id}`;
    const headerKey = (req.headers['x-voter-id'] || '').toString().trim();
    if (headerKey) return `anon_${headerKey.slice(0, 64)}`;
    return `ip_${req.ip || 'local'}`;
  }

  app.use(attachUser);

  // ---------------------------------------------------------------------------
  // HEALTH CHECK (for hosting platforms)
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', env: isProd ? 'production' : 'development', time: new Date().toISOString() });
  });

  // ---------------------------------------------------------------------------
  // AUTH ROUTES
  // ---------------------------------------------------------------------------
  app.post(
    '/api/auth/register',
    limits.register,
    wrap(async (req, res) => {
      const { email, password } = req.body || {};
      const name = text(req.body?.name, 80);
      if (!name || typeof password !== 'string' || password.length < 8 || password.length > 128) {
        return res.status(400).json({ error: 'Podaj imię, e-mail oraz hasło (8–128 znaków).' });
      }
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'Podaj poprawny adres e-mail.' });
      }
      const normEmail = String(email).trim().toLowerCase();
      const passwordHash = await auth.hashPassword(password);
      const info = db
        .prepare(
          "INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, 'fan') ON CONFLICT(email) DO NOTHING"
        )
        .run(normEmail, name, passwordHash);
      if (!Number(info.changes)) {
        return res.status(409).json({ error: 'Konto z tym adresem e-mail już istnieje.' });
      }
      const row = db.prepare('SELECT * FROM users WHERE email = ?').get(normEmail);
      res.status(201).json({ user: publicUser(row), token: issueToken(row) });
    })
  );

  app.post(
    '/api/auth/login',
    limits.login,
    wrap(async (req, res) => {
      const { email, password } = req.body || {};
      if (typeof email !== 'string' || typeof password !== 'string' || !email || !password || password.length > 128) {
        return res.status(400).json({ error: 'Podaj e-mail i hasło.' });
      }
      const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
      const ok = await auth.verifyPassword(password, row?.password_hash);
      if (!row || !ok) {
        return res.status(401).json({ error: 'Nieprawidłowy e-mail lub hasło.' });
      }
      res.json({ user: publicUser(row), token: issueToken(row) });
    })
  );

  app.post(
    '/api/auth/change-password',
    limits.login,
    requireAuth,
    wrap(async (req, res) => {
      const { currentPassword, newPassword } = req.body || {};
      if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
        return res.status(400).json({ error: 'Nowe hasło musi mieć od 8 do 128 znaków.' });
      }
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      if (!(await auth.verifyPassword(String(currentPassword || ''), row.password_hash))) {
        return res.status(400).json({ error: 'Aktualne hasło jest nieprawidłowe.' });
      }
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
        await auth.hashPassword(newPassword),
        req.user.id
      );
      const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      // Old tokens (other devices) stop working; this session gets a fresh one.
      res.json({ ok: true, token: issueToken(fresh) });
    })
  );

  app.post(
    '/api/auth/delete-account',
    limits.login,
    requireAuth,
    wrap(async (req, res) => {
      if (req.user.role === 'admin') {
        return res.status(400).json({ error: 'Konta organizatora nie można usunąć.' });
      }
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      if (!(await auth.verifyPassword(String(req.body?.password || ''), row.password_hash))) {
        return res.status(400).json({ error: 'Hasło jest nieprawidłowe.' });
      }
      transaction(() => {
        db.prepare('DELETE FROM mvp_votes WHERE voter_key = ?').run(`user_${row.id}`);
        db.prepare('DELETE FROM users WHERE id = ?').run(row.id);
      });
      res.json({ ok: true });
    })
  );

  app.get('/api/auth/me', (req, res) => {
    res.json({ user: req.user || null, isProd: isProd });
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
    const isAdmin = req.user?.role === 'admin';
    const teams = db
      .prepare('SELECT * FROM teams ORDER BY name ASC')
      .all()
      // Captains' contact details are only for the organiser
      .map(({ contact_email, contact_phone, ...team }) => (isAdmin ? { ...team, contact_email, contact_phone } : team));
    const rawMatches = db
      .prepare('SELECT * FROM matches WHERE season_id = ? ORDER BY round ASC, date ASC, time ASC')
      .all(seasonId);
    const matches = rawMatches.map(formatMatchRow);
    // Player totals: the numbers typed in by hand plus the statistics of this season's matches
    const matchStats = {};
    const totals = {};
    for (const s of db
      .prepare(
        'SELECT s.* FROM player_match_stats s JOIN matches m ON m.id = s.match_id WHERE m.season_id = ? ORDER BY s.player_id'
      )
      .all(seasonId)) {
      (matchStats[s.match_id] ||= {})[s.player_id] = { points: s.points, aces: s.aces, blocks: s.blocks };
      const sum = (totals[s.player_id] ||= { points: 0, aces: 0, blocks: 0 });
      for (const key of ['points', 'aces', 'blocks']) sum[key] += s[key];
    }
    const players = db
      .prepare('SELECT * FROM players ORDER BY number ASC, name ASC')
      .all()
      .map((p) => ({
        ...p,
        base: { points: p.points, aces: p.aces, blocks: p.blocks },
        points: p.points + (totals[p.id]?.points || 0),
        aces: p.aces + (totals[p.id]?.aces || 0),
        blocks: p.blocks + (totals[p.id]?.blocks || 0)
      }));
    const news = db.prepare('SELECT * FROM news ORDER BY id DESC LIMIT ?').all(isAdmin ? 200 : 12);
    const adjustments = adjustmentsFor(seasonId);
    const sponsors = db.prepare('SELECT * FROM sponsors ORDER BY id ASC').all();
    const playoffs = db
      .prepare('SELECT * FROM playoff_matches WHERE season_id = ? ORDER BY division_id ASC, id ASC')
      .all(seasonId);

    // Applications visible ONLY to authenticated admin (protects captain emails/phones)
    const applications = isAdmin ? db.prepare('SELECT * FROM team_applications ORDER BY id DESC').all() : [];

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
    const myVoteRows = db.prepare('SELECT match_id, player_id FROM mvp_votes WHERE voter_key = ?').all(voterKey);
    const userVotes = {};
    for (const r of myVoteRows) {
      if (matchIds.has(r.match_id)) userVotes[r.match_id] = r.player_id;
    }

    const standingsByDivision = {};
    for (const div of divisions) {
      standingsByDivision[div.id] = standingsFor(div.id, activeSeason, teams, rawMatches, adjustments).map((row) => ({
        ...row,
        team: { id: row.team.id, name: row.team.name }
      }));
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
      matchStats,
      adjustments,
      standingsByDivision
    });
  });

  // ---------------------------------------------------------------------------
  // SEASONS (CONFIGURABLE RULES PER SEASON)
  // ---------------------------------------------------------------------------
  app.post('/api/seasons', requireAdmin, (req, res) => {
    const b = req.body || {};
    const name = text(b.name, 60);
    if (!name) return res.status(400).json({ error: 'Podaj nazwę sezonu (np. Sezon Wiosna 2027).' });

    const matchFormat = ['bo5', 'bo3', 'fixed3'].includes(b.match_format) ? b.match_format : 'bo5';
    const scoringMode = ['fivb', 'win3', 'win2', 'per_set'].includes(b.scoring_mode) ? b.scoring_mode : 'fivb';
    const roundsPerPair = Number(b.rounds_per_pair) === 2 ? 2 : 1;
    const playoffSpots = toInt(b.playoff_spots, 4, 0, 16);
    const relegationSpots = toInt(b.relegation_spots, 0, 0, 16);
    const setAsActive = b.setAsActive !== false;

    const info = transaction(() => {
      if (setAsActive) {
        db.prepare("UPDATE seasons SET status = 'archived' WHERE status = 'active'").run();
      }

      const inserted = db
        .prepare(
          `
      INSERT INTO seasons (name, status, match_format, scoring_mode, rounds_per_pair, playoff_spots, relegation_spots)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `
        )
        .run(
          name,
          setAsActive ? 'active' : 'planned',
          matchFormat,
          scoringMode,
          roundsPerPair,
          playoffSpots,
          relegationSpots
        );

      if (setAsActive) {
        db.prepare('UPDATE league_settings SET season = ?, playoff_spots = ?, relegation_spots = ? WHERE id = 1').run(
          name,
          playoffSpots,
          relegationSpots
        );
      }
      return inserted;
    });

    res.status(201).json(db.prepare('SELECT * FROM seasons WHERE id = ?').get(info.lastInsertRowid));
  });

  app.put('/api/seasons/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM seasons WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Nie znaleziono sezonu.' });

    const b = req.body || {};
    const nextStatus = ['active', 'planned', 'archived'].includes(b.status) ? b.status : existing.status;
    if (existing.status === 'active' && nextStatus !== 'active') {
      return res.status(400).json({ error: 'Liga musi mieć aktywny sezon. Ustaw inny jako aktywny.' });
    }

    const nextName = text(b.name, 60) || existing.name;
    const nextFormat = ['bo5', 'bo3', 'fixed3'].includes(b.match_format) ? b.match_format : existing.match_format;
    if (
      nextFormat !== existing.match_format &&
      db.prepare("SELECT COUNT(*) AS c FROM matches WHERE season_id = ? AND status = 'finished'").get(id).c > 0
    ) {
      return res.status(400).json({ error: 'Format meczu można zmienić tylko przed pierwszym wynikiem w sezonie.' });
    }
    const nextScoring = ['fivb', 'win3', 'win2', 'per_set'].includes(b.scoring_mode)
      ? b.scoring_mode
      : existing.scoring_mode;
    const nextRounds =
      b.rounds_per_pair !== undefined ? (Number(b.rounds_per_pair) === 2 ? 2 : 1) : existing.rounds_per_pair;
    const nextPlayoff =
      b.playoff_spots !== undefined ? toInt(b.playoff_spots, existing.playoff_spots, 0, 16) : existing.playoff_spots;
    const nextRel =
      b.relegation_spots !== undefined
        ? toInt(b.relegation_spots, existing.relegation_spots, 0, 16)
        : existing.relegation_spots;

    transaction(() => {
      if (nextStatus === 'active' && existing.status !== 'active') {
        db.prepare("UPDATE seasons SET status = 'archived' WHERE status = 'active' AND id != ?").run(id);
      }
      db.prepare(
        `
    UPDATE seasons
    SET name = ?, status = ?, match_format = ?, scoring_mode = ?, rounds_per_pair = ?, playoff_spots = ?, relegation_spots = ?
    WHERE id = ?
  `
      ).run(nextName, nextStatus, nextFormat, nextScoring, nextRounds, nextPlayoff, nextRel, id);

      if (nextStatus === 'active') {
        db.prepare('UPDATE league_settings SET season = ?, playoff_spots = ?, relegation_spots = ? WHERE id = 1').run(
          nextName,
          nextPlayoff,
          nextRel
        );
      }
    });

    res.json(db.prepare('SELECT * FROM seasons WHERE id = ?').get(id));
  });

  app.delete('/api/seasons/:id', requireAdmin, (req, res) => {
    const season = db.prepare('SELECT * FROM seasons WHERE id = ?').get(Number(req.params.id));
    if (!season) return res.status(404).json({ error: 'Nie znaleziono sezonu.' });
    if (season.status === 'active' || db.prepare('SELECT COUNT(*) AS c FROM seasons').get().c <= 1) {
      return res.status(400).json({ error: 'Nie można usunąć aktywnego sezonu. Najpierw ustaw inny jako aktywny.' });
    }
    db.prepare('DELETE FROM seasons WHERE id = ?').run(season.id);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // LEAGUE SETTINGS & DIVISIONS (ADMIN)
  // ---------------------------------------------------------------------------
  app.put('/api/league', requireAdmin, (req, res) => {
    const b = req.body || {};
    const current = db.prepare('SELECT * FROM league_settings WHERE id = 1').get();
    db.prepare(
      `
    UPDATE league_settings
    SET name = ?, subtitle = ?, season = ?, city = ?, contact_email = ?, contact_phone = ?,
        primary_color = ?, accent_color = ?, playoff_spots = ?, relegation_spots = ?, require_login_to_vote = ?,
        logo = ?, rules = ?
    WHERE id = 1
  `
    ).run(
      String(b.name || 'VOLLEY PRO LEAGUE')
        .trim()
        .slice(0, 80),
      text(b.subtitle, 400),
      String(b.season || 'Sezon')
        .trim()
        .slice(0, 40),
      text(b.city, 120),
      text(b.contact_email, 120),
      text(b.contact_phone, 40),
      sanitizeColor(b.primary_color, current.primary_color),
      sanitizeColor(b.accent_color, current.accent_color),
      toInt(b.playoff_spots, 4, 0, 16),
      toInt(b.relegation_spots, 2, 0, 16),
      b.require_login_to_vote ? 1 : 0,
      b.logo !== undefined ? sanitizeLogo(b.logo) : current.logo,
      b.rules !== undefined ? text(b.rules, 10000) : current.rules
    );
    res.json(db.prepare('SELECT * FROM league_settings WHERE id = 1').get());
  });

  // Start a new league: removes all league data, keeps user accounts and colours.
  app.post('/api/league/reset', requireAdmin, (req, res) => {
    const b = req.body || {};
    const name = text(b.name, 80);
    const seasonName = text(b.season, 60);
    const divisions = (Array.isArray(b.divisions) ? b.divisions : [])
      .map((d) => text(d, 60))
      .filter(Boolean)
      .slice(0, 20);
    if (b.confirm !== 'USUŃ') return res.status(400).json({ error: 'Aby potwierdzić, wpisz słowo USUŃ.' });
    if (!name || !seasonName || !divisions.length) {
      return res.status(400).json({ error: 'Podaj nazwę ligi, sezon i co najmniej jedną dywizję.' });
    }
    const copy = backup?.() || null;
    transaction(() => {
      for (const table of ['seasons', 'divisions', 'news', 'sponsors']) db.exec(`DELETE FROM ${table}`);
      db.prepare(
        `
      UPDATE league_settings
      SET name = ?, subtitle = '', season = ?, city = '', contact_email = '', contact_phone = '', logo = '', rules = '',
          playoff_spots = 4, relegation_spots = 0
      WHERE id = 1
    `
      ).run(name, seasonName);
      db.prepare(
        `
      INSERT INTO seasons (name, status, match_format, scoring_mode, rounds_per_pair, playoff_spots, relegation_spots)
      VALUES (?, 'active', ?, ?, ?, 4, 0)
    `
      ).run(
        seasonName,
        ['bo5', 'bo3', 'fixed3'].includes(b.match_format) ? b.match_format : 'bo5',
        ['fivb', 'win3', 'win2', 'per_set'].includes(b.scoring_mode) ? b.scoring_mode : 'fivb',
        Number(b.rounds_per_pair) === 2 ? 2 : 1
      );
      const insert = db.prepare('INSERT INTO divisions (name, short_name, sort_order) VALUES (?, ?, ?)');
      divisions.forEach((d, i) => insert.run(d, d.slice(0, 20), i + 1));
    });
    res.status(201).json({ ok: true, backup: copy });
  });

  // ---------------------------------------------------------------------------
  // USER ACCOUNTS (ADMIN)
  // ---------------------------------------------------------------------------
  const validPassword = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 128;

  app.get('/api/users', requireAdmin, (_req, res) => {
    res.json(db.prepare('SELECT id, email, name, role, created_at FROM users ORDER BY role, name').all());
  });

  app.post(
    '/api/users',
    requireAdmin,
    wrap(async (req, res) => {
      const b = req.body || {};
      const name = text(b.name, 80);
      if (!name || !isValidEmail(b.email) || !validPassword(b.password)) {
        return res.status(400).json({ error: 'Podaj imię, poprawny e-mail i hasło (8–128 znaków).' });
      }
      const info = db
        .prepare(
          'INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?) ON CONFLICT(email) DO NOTHING'
        )
        .run(
          String(b.email).trim().toLowerCase(),
          name,
          await auth.hashPassword(b.password),
          b.role === 'admin' ? 'admin' : 'fan'
        );
      if (!Number(info.changes)) return res.status(409).json({ error: 'Konto z tym adresem e-mail już istnieje.' });
      res.status(201).json({ ok: true });
    })
  );

  // Organisers cannot change their own role or delete themselves, so the league always keeps at least one.
  app.put(
    '/api/users/:id',
    requireAdmin,
    wrap(async (req, res) => {
      const b = req.body || {};
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
      if (!row) return res.status(404).json({ error: 'Nie znaleziono konta.' });
      if (row.id === req.user.id) {
        return res.status(400).json({ error: 'Swoje hasło zmienisz po kliknięciu imienia w nagłówku.' });
      }
      if (b.password && !validPassword(b.password)) {
        return res.status(400).json({ error: 'Hasło musi mieć od 8 do 128 znaków.' });
      }
      const hash = b.password ? await auth.hashPassword(b.password) : row.password_hash;
      const role = ['admin', 'fan'].includes(b.role) ? b.role : row.role;
      db.prepare('UPDATE users SET role = ?, password_hash = ? WHERE id = ?').run(role, hash, row.id);
      res.json({ ok: true });
    })
  );

  app.delete('/api/users/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (id === req.user.id) return res.status(400).json({ error: 'Nie możesz usunąć własnego konta organizatora.' });
    transaction(() => {
      db.prepare('DELETE FROM mvp_votes WHERE voter_key = ?').run(`user_${id}`);
      db.prepare('DELETE FROM users WHERE id = ?').run(id);
    });
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // POINT ADJUSTMENTS (ADMIN)
  // ---------------------------------------------------------------------------
  app.post('/api/adjustments', requireAdmin, (req, res) => {
    const b = req.body || {};
    const points = toInt(b.points, 0, -100, 100);
    const season = getActiveSeasonRow(b.season_id);
    if (!points || !text(b.reason, 200)) {
      return res.status(400).json({ error: 'Podaj liczbę punktów (np. -3) i powód.' });
    }
    if (!db.prepare('SELECT id FROM teams WHERE id = ?').get(Number(b.team_id))) {
      return res.status(400).json({ error: 'Wybrana drużyna nie istnieje.' });
    }
    db.prepare('INSERT INTO standings_adjustments (season_id, team_id, points, reason) VALUES (?, ?, ?, ?)').run(
      season.id,
      Number(b.team_id),
      points,
      text(b.reason, 200)
    );
    res.status(201).json({ ok: true });
  });

  app.delete('/api/adjustments/:id', requireAdmin, (req, res) => {
    db.prepare('DELETE FROM standings_adjustments WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/divisions', requireAdmin, (req, res) => {
    const name = text(req.body?.name, 60);
    const shortName = text(req.body?.short_name, 20) || name.slice(0, 20);
    if (!name) return res.status(400).json({ error: 'Podaj nazwę dywizji.' });
    const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM divisions').get().m;
    const info = db
      .prepare('INSERT INTO divisions (name, short_name, sort_order) VALUES (?, ?, ?)')
      .run(name, shortName, Number(maxOrder) + 1);
    res.status(201).json(db.prepare('SELECT * FROM divisions WHERE id = ?').get(info.lastInsertRowid));
  });

  app.put('/api/divisions/:id', requireAdmin, (req, res) => {
    const name = text(req.body?.name, 60);
    if (!name) return res.status(400).json({ error: 'Podaj nazwę dywizji.' });
    const info = db
      .prepare('UPDATE divisions SET name = ?, short_name = ? WHERE id = ?')
      .run(name, name.slice(0, 20), Number(req.params.id));
    if (!Number(info.changes)) return res.status(404).json({ error: 'Nie znaleziono dywizji.' });
    res.json({ ok: true });
  });

  app.delete('/api/divisions/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (db.prepare('SELECT COUNT(*) AS c FROM teams WHERE division_id = ?').get(id).c > 0) {
      return res.status(400).json({ error: 'Najpierw usuń drużyny z tej dywizji.' });
    }
    if (db.prepare('SELECT COUNT(*) AS c FROM divisions').get().c <= 1) {
      return res.status(400).json({ error: 'Liga musi mieć co najmniej jedną dywizję.' });
    }
    db.prepare('DELETE FROM divisions WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // TEAMS & PLAYERS (ADMIN CRUD)
  // ---------------------------------------------------------------------------
  app.post('/api/teams', requireAdmin, (req, res) => {
    const b = req.body || {};
    if (!text(b.name, 60) || !text(b.short, 4) || !b.division_id) {
      return res.status(400).json({ error: 'Podaj nazwę, skrót i dywizję drużyny.' });
    }
    if (!db.prepare('SELECT id FROM divisions WHERE id = ?').get(Number(b.division_id))) {
      return res.status(400).json({ error: 'Wybrana dywizja nie istnieje.' });
    }
    const info = db
      .prepare(
        `
      INSERT INTO teams (division_id, name, short, color, coach, hall, founded, motto, logo, contact_email, contact_phone)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
      )
      .run(
        Number(b.division_id),
        text(b.name, 60),
        String(b.short).trim().toUpperCase().slice(0, 4),
        sanitizeColor(b.color, '#2f6f9f'),
        text(b.coach, 60),
        text(b.hall, 100),
        toInt(b.founded, new Date().getFullYear(), 1900, 2100),
        text(b.motto, 140),
        sanitizeLogo(b.logo),
        text(b.contact_email, 120),
        text(b.contact_phone, 40)
      );
    res.status(201).json(db.prepare('SELECT * FROM teams WHERE id = ?').get(info.lastInsertRowid));
  });

  const TEAM_COLORS = ['#2f6f9f', '#d9912b', '#2f8a5b', '#b8322a', '#6b4a86', '#b5476c', '#3b4a7a', '#3f8c88'];

  // Many teams at once: rows of { name, short, coach, hall }
  app.post('/api/teams/import', requireAdmin, (req, res) => {
    const divisionId = Number(req.body?.division_id);
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (!db.prepare('SELECT id FROM divisions WHERE id = ?').get(divisionId)) {
      return res.status(400).json({ error: 'Wybrana dywizja nie istnieje.' });
    }
    if (!rows.length || rows.length > 64) return res.status(400).json({ error: 'Podaj od 1 do 64 drużyn.' });
    const bad = rows.findIndex((r) => !text(r?.name, 60));
    if (bad >= 0) return res.status(400).json({ error: `Wiersz ${bad + 1}: brakuje nazwy drużyny.` });
    transaction(() => {
      const insert = db.prepare(
        'INSERT INTO teams (division_id, name, short, color, coach, hall, founded) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      rows.forEach((r, i) =>
        insert.run(
          divisionId,
          text(r.name, 60),
          (text(r.short, 4) || text(r.name, 60).replace(/\s+/g, '').slice(0, 3)).toUpperCase(),
          TEAM_COLORS[i % TEAM_COLORS.length],
          text(r.coach, 60),
          text(r.hall, 100),
          new Date().getFullYear()
        )
      );
    });
    res.status(201).json({ created: rows.length });
  });

  app.put('/api/teams/:id', requireAdmin, (req, res) => {
    const b = req.body || {};
    const team = db.prepare('SELECT * FROM teams WHERE id = ?').get(Number(req.params.id));
    if (!team) return res.status(404).json({ error: 'Nie znaleziono drużyny.' });
    const divisionId = b.division_id !== undefined ? Number(b.division_id) : team.division_id;
    if (divisionId !== team.division_id) {
      if (!db.prepare('SELECT id FROM divisions WHERE id = ?').get(divisionId)) {
        return res.status(400).json({ error: 'Wybrana dywizja nie istnieje.' });
      }
      const open = db
        .prepare(
          `
        SELECT COUNT(*) AS c FROM matches m JOIN seasons s ON s.id = m.season_id
        WHERE s.status != 'archived' AND (m.home_id = ? OR m.away_id = ?)
      `
        )
        .get(team.id, team.id).c;
      if (open > 0) {
        return res.status(400).json({
          error: 'Drużyna ma mecze w trwającym sezonie. Zmień dywizję po jego zamknięciu albo usuń te mecze.'
        });
      }
    }
    const keep = (key, max) => (b[key] !== undefined ? text(b[key], max) : team[key]);
    db.prepare(
      `
    UPDATE teams
    SET name = ?, short = ?, color = ?, coach = ?, hall = ?, division_id = ?, founded = ?, motto = ?, logo = ?,
        contact_email = ?, contact_phone = ?
    WHERE id = ?
  `
    ).run(
      text(b.name, 60) || team.name,
      text(b.short, 4).toUpperCase() || team.short,
      sanitizeColor(b.color, team.color),
      keep('coach', 60),
      keep('hall', 100),
      divisionId,
      toInt(b.founded, team.founded, 1900, 2100),
      keep('motto', 140),
      b.logo !== undefined ? sanitizeLogo(b.logo) : team.logo,
      keep('contact_email', 120),
      keep('contact_phone', 40),
      team.id
    );
    res.json(db.prepare('SELECT * FROM teams WHERE id = ?').get(team.id));
  });

  app.delete('/api/teams/:id', requireAdmin, (req, res) => {
    db.prepare('DELETE FROM teams WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/players', requireAdmin, (req, res) => {
    const b = req.body || {};
    if (!text(b.name, 80) || !b.team_id) {
      return res.status(400).json({ error: 'Podaj imię i nazwisko oraz drużynę zawodnika.' });
    }
    if (!db.prepare('SELECT id FROM teams WHERE id = ?').get(Number(b.team_id))) {
      return res.status(400).json({ error: 'Wybrana drużyna nie istnieje.' });
    }
    const info = db
      .prepare(
        `
      INSERT INTO players (team_id, number, name, position, height, points, aces, blocks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `
      )
      .run(
        Number(b.team_id),
        toInt(b.number, 1, 0, 99),
        text(b.name, 80),
        text(b.position, 30),
        toHeight(b.height),
        toInt(b.points, 0, 0, 100000),
        toInt(b.aces, 0, 0, 100000),
        toInt(b.blocks, 0, 0, 100000)
      );
    res.status(201).json(db.prepare('SELECT * FROM players WHERE id = ?').get(info.lastInsertRowid));
  });

  // A whole roster at once: rows of { number, name, position, height }
  app.post('/api/players/import', requireAdmin, (req, res) => {
    const teamId = Number(req.body?.team_id);
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (!db.prepare('SELECT id FROM teams WHERE id = ?').get(teamId)) {
      return res.status(400).json({ error: 'Wybrana drużyna nie istnieje.' });
    }
    if (!rows.length || rows.length > 60) return res.status(400).json({ error: 'Podaj od 1 do 60 zawodników.' });
    const bad = rows.findIndex((r) => !text(r?.name, 80));
    if (bad >= 0) return res.status(400).json({ error: `Wiersz ${bad + 1}: brakuje imienia i nazwiska.` });
    transaction(() => {
      const insert = db.prepare('INSERT INTO players (team_id, number, name, position, height) VALUES (?, ?, ?, ?, ?)');
      rows.forEach((r, i) =>
        insert.run(teamId, toInt(r.number, i + 1, 0, 99), text(r.name, 80), text(r.position, 30), toHeight(r.height))
      );
    });
    res.status(201).json({ created: rows.length });
  });

  app.put('/api/players/:id', requireAdmin, (req, res) => {
    const b = req.body || {};
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM players WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Nie znaleziono zawodnika.' });
    const teamId = b.team_id !== undefined ? Number(b.team_id) : existing.team_id;
    if (!db.prepare('SELECT id FROM teams WHERE id = ?').get(teamId)) {
      return res.status(400).json({ error: 'Wybrana drużyna nie istnieje.' });
    }
    db.prepare(
      `
    UPDATE players
    SET team_id = ?, number = ?, name = ?, position = ?, height = ?, points = ?, aces = ?, blocks = ?
    WHERE id = ?
  `
    ).run(
      teamId,
      toInt(b.number, existing.number, 0, 99),
      text(b.name, 80) || existing.name,
      b.position !== undefined ? text(b.position, 30) : existing.position,
      b.height !== undefined ? toHeight(b.height, existing.height) : existing.height,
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
    if (!isDate(b.date) || !isTime(b.time)) {
      return res.status(400).json({ error: 'Niepoprawny format daty lub godziny.' });
    }
    const inDivision = db
      .prepare('SELECT COUNT(*) AS c FROM teams WHERE division_id = ? AND id IN (?, ?)')
      .get(Number(b.division_id), Number(b.home_id), Number(b.away_id)).c;
    if (inDivision !== 2) {
      return res.status(400).json({ error: 'Obie drużyny muszą należeć do wybranej dywizji.' });
    }
    const season = getActiveSeasonRow(b.season_id);
    const info = db
      .prepare(
        `
      INSERT INTO matches (season_id, division_id, round, date, time, hall, home_id, away_id, status, sets_json, mvp_player_id, video_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', '[]', NULL, ?)
    `
      )
      .run(
        season.id,
        Number(b.division_id),
        toInt(b.round, 1, 1, 200),
        String(b.date),
        String(b.time),
        text(b.hall, 100),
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
    const status = ['scheduled', 'postponed'].includes(b.status) ? b.status : 'finished';
    const finished = status === 'finished';
    const walkover = finished && ['home', 'away'].includes(b.walkover) ? b.walkover : '';
    let sets = [];

    const homeId = b.home_id !== undefined ? Number(b.home_id) : existing.home_id;
    const awayId = b.away_id !== undefined ? Number(b.away_id) : existing.away_id;
    const teamsChanged = homeId !== existing.home_id || awayId !== existing.away_id;
    if (teamsChanged) {
      const known = db
        .prepare('SELECT COUNT(*) AS c FROM teams WHERE division_id = ? AND id IN (?, ?)')
        .get(existing.division_id, homeId, awayId).c;
      if (homeId === awayId || known !== 2) {
        return res.status(400).json({ error: 'Wybierz dwie różne drużyny z dywizji tego meczu.' });
      }
    }

    if (walkover) {
      sets = walkoverSets(walkover, season?.match_format);
    } else if (finished) {
      sets = (Array.isArray(b.sets) ? b.sets : [])
        .slice(0, 5)
        .map((pair) => (Array.isArray(pair) ? [toInt(pair[0], 0, 0, 99), toInt(pair[1], 0, 0, 99)] : [0, 0]));
      const errMsg = validateMatchSets(sets, season?.match_format || 'bo5');
      if (errMsg) return res.status(400).json({ error: errMsg });
    }

    // Players of both teams, plus those already recorded in this match who have changed team since
    const eligible = new Set(
      db
        .prepare('SELECT id FROM players WHERE team_id IN (?, ?)')
        .all(homeId, awayId)
        .map((p) => p.id)
    );
    if (!teamsChanged) {
      if (existing.mvp_player_id) eligible.add(existing.mvp_player_id);
      for (const s of db.prepare('SELECT player_id FROM player_match_stats WHERE match_id = ?').all(id)) {
        eligible.add(s.player_id);
      }
    }
    const mvpId = b.mvpPlayerId !== undefined ? Number(b.mvpPlayerId) : existing.mvp_player_id;

    transaction(() => {
      if (teamsChanged) {
        db.prepare('DELETE FROM mvp_votes WHERE match_id = ?').run(id);
      }
      if (teamsChanged || !finished || walkover || Array.isArray(b.stats)) {
        db.prepare('DELETE FROM player_match_stats WHERE match_id = ?').run(id);
      }
      if (finished && !walkover && Array.isArray(b.stats)) {
        const insert = db.prepare(
          'INSERT OR REPLACE INTO player_match_stats (match_id, player_id, points, aces, blocks) VALUES (?, ?, ?, ?, ?)'
        );
        for (const s of b.stats.slice(0, 120)) {
          const row = [s?.points, s?.aces, s?.blocks].map((v) => toInt(v, 0, 0, 200));
          if (eligible.has(Number(s?.player_id)) && row.some(Boolean)) insert.run(id, Number(s.player_id), ...row);
        }
      }
      db.prepare(
        `
    UPDATE matches
    SET round = ?, date = ?, time = ?, hall = ?, status = ?, sets_json = ?, mvp_player_id = ?, video_url = ?,
        home_id = ?, away_id = ?, walkover = ?
    WHERE id = ?
  `
      ).run(
        b.round !== undefined ? toInt(b.round, existing.round, 1, 200) : existing.round,
        isDate(b.date) ? String(b.date) : existing.date,
        isTime(b.time) ? String(b.time) : existing.time,
        b.hall !== undefined ? text(b.hall, 100) : existing.hall,
        status,
        JSON.stringify(sets),
        finished && !walkover && eligible.has(mvpId) ? mvpId : null,
        b.videoUrl !== undefined ? sanitizeHttpUrl(b.videoUrl) : existing.video_url,
        homeId,
        awayId,
        walkover,
        id
      );
    });

    res.json(formatMatchRow(db.prepare('SELECT * FROM matches WHERE id = ?').get(id)));
  });

  app.delete('/api/matches/:id', requireAdmin, (req, res) => {
    db.prepare('DELETE FROM matches WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  // Removes the matches of a division that have no result yet (all of them or one round)
  app.post('/api/matches/clear', requireAdmin, (req, res) => {
    const season = getActiveSeasonRow(req.body?.season_id);
    const round = toInt(req.body?.round, 0, 0, 200);
    const info = db
      .prepare(
        "DELETE FROM matches WHERE season_id = ? AND division_id = ? AND status != 'finished' AND (? = 0 OR round = ?)"
      )
      .run(season.id, Number(req.body?.division_id), round, round);
    res.json({ deleted: Number(info.changes) });
  });

  // Moves the unplayed matches of one round to another day
  app.post('/api/matches/move-round', requireAdmin, (req, res) => {
    const b = req.body || {};
    if (!isDate(b.date)) return res.status(400).json({ error: 'Podaj poprawną datę.' });
    const info = db
      .prepare(
        "UPDATE matches SET date = ?, status = 'scheduled' WHERE season_id = ? AND division_id = ? AND round = ? AND status != 'finished'"
      )
      .run(b.date, getActiveSeasonRow(b.season_id).id, Number(b.division_id), Number(b.round));
    if (!Number(info.changes)) return res.status(400).json({ error: 'W tej kolejce nie ma meczów do przełożenia.' });
    res.json({ moved: Number(info.changes) });
  });

  app.post('/api/matches/generate', requireAdmin, (req, res) => {
    const { season_id, division_id, start_date, start_round, default_hall, first_time } = req.body || {};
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
    const baseDate = new Date(`${isDate(start_date) ? start_date : new Date().toISOString().slice(0, 10)}T12:00:00Z`);
    const firstRound = toInt(start_round, 1, 1, 200);
    const intervalDays = toInt(req.body?.interval_days, 7, 1, 60);
    const matchMinutes = toInt(req.body?.match_minutes, 105, 15, 300);
    const [firstHour, firstMinute] = (isTime(first_time) ? first_time : '17:00').split(':').map(Number);
    const slotTime = (index) => {
      const total = Math.min(23 * 60 + 59, firstHour * 60 + firstMinute + index * matchMinutes);
      return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    };

    const insert = db.prepare(`
    INSERT INTO matches (season_id, division_id, round, date, time, hall, home_id, away_id, status, sets_json, mvp_player_id, video_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', '[]', NULL, '')
  `);

    let createdCount = 0;
    transaction(() => {
      for (let leg = 0; leg < legs; leg++) {
        const legList = [...list];
        for (let r = 0; r < singleLegRounds; r++) {
          const totalRoundIdx = leg * singleLegRounds + r;
          const roundDate = new Date(baseDate.getTime() + totalRoundIdx * intervalDays * 86400000);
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
                slotTime(slotIdx),
                String(default_hall || home.hall || 'Hala Główna')
                  .trim()
                  .slice(0, 100),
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
    });

    res.status(201).json({ created: createdCount, rounds: singleLegRounds * legs, legs });
  });

  // ---------------------------------------------------------------------------
  // PLAY-OFF BRACKET (TOP 4 -> SF1, SF2 -> 3RD PLACE & FINAL)
  // ---------------------------------------------------------------------------
  app.post('/api/playoffs/generate', requireAdmin, (req, res) => {
    const season = getActiveSeasonRow(req.body?.season_id);
    const divId = Number(req.body?.division_id);
    const divTeams = db.prepare('SELECT * FROM teams').all();
    const divMatches = db
      .prepare('SELECT * FROM matches WHERE division_id = ? AND season_id = ?')
      .all(divId, season.id);
    const standings = standingsFor(divId, season, divTeams, divMatches, adjustmentsFor(season.id));

    if (season.playoff_spots === 0) {
      return res
        .status(400)
        .json({ error: 'Ten sezon nie przewiduje fazy Play-off (zmień to w ustawieniach sezonu).' });
    }
    if (standings.length < 4) {
      return res.status(400).json({ error: 'Drabinka Play-off wymaga co najmniej 4 drużyn w dywizji.' });
    }

    const [t1, t2, t3, t4] = standings.slice(0, 4).map((r) => r.team);
    // Semi-finals start a week after the last league match (or a week from now), finals a week later.
    const today = new Date().toISOString().slice(0, 10);
    const lastDate = divMatches.reduce((max, m) => (m.date > max ? m.date : max), today);
    const semiDate = addDays(lastDate, 7);
    const finalDate = addDays(lastDate, 14);

    transaction(() => {
      db.prepare('DELETE FROM playoff_matches WHERE division_id = ? AND season_id = ?').run(divId, season.id);

      const ins = db.prepare(`
    INSERT INTO playoff_matches (season_id, division_id, stage, label, date, time, hall, home_id, away_id, home_score, away_score, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'scheduled')
  `);
      ins.run(
        season.id,
        divId,
        'sf1',
        'Półfinał 1 (#1 vs #4)',
        semiDate,
        '17:00',
        t1.hall || 'Arena Główna',
        t1.id,
        t4.id
      );
      ins.run(
        season.id,
        divId,
        'sf2',
        'Półfinał 2 (#2 vs #3)',
        semiDate,
        '19:00',
        t2.hall || 'Arena Główna',
        t2.id,
        t3.id
      );
      ins.run(season.id, divId, 'third', 'Mecz o 3. miejsce', finalDate, '17:00', 'Arena Główna', null, null);
      ins.run(season.id, divId, 'final', 'Wielki Finał', finalDate, '19:00', 'Arena Główna', null, null);
    });

    res.status(201).json({ ok: true });
  });

  app.post('/api/playoffs/clear', requireAdmin, (req, res) => {
    const season = getActiveSeasonRow(req.body?.season_id);
    db.prepare('DELETE FROM playoff_matches WHERE division_id = ? AND season_id = ?').run(
      Number(req.body?.division_id),
      season.id
    );
    res.json({ ok: true });
  });

  app.put('/api/playoffs/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const pm = db.prepare('SELECT * FROM playoff_matches WHERE id = ?').get(id);
    if (!pm) return res.status(404).json({ error: 'Nie znaleziono meczu Play-off.' });

    const body = req.body || {};
    const date = isDate(body.date) ? body.date : pm.date;
    const time = isTime(body.time) ? body.time : pm.time;
    const hall = body.hall !== undefined ? text(body.hall, 100) : pm.hall;

    // Without a score only the date, time and hall change.
    if (body.home_score === undefined && body.away_score === undefined) {
      db.prepare('UPDATE playoff_matches SET date = ?, time = ?, hall = ? WHERE id = ?').run(date, time, hall, id);
      return res.json({ ok: true });
    }

    if (!pm.home_id || !pm.away_id) {
      return res
        .status(400)
        .json({ error: 'Para tego meczu nie jest jeszcze znana — najpierw wpisz wyniki półfinałów.' });
    }

    const season = getActiveSeasonRow(pm.season_id);
    const format = season?.match_format || 'bo5';
    const h = Number(body.home_score);
    const a = Number(body.away_score);
    const valid =
      Number.isInteger(h) &&
      Number.isInteger(a) &&
      h >= 0 &&
      a >= 0 &&
      h !== a &&
      (format === 'fixed3'
        ? h + a === 3
        : Math.max(h, a) === (format === 'bo3' ? 2 : 3) && Math.min(h, a) < (format === 'bo3' ? 2 : 3));
    if (!valid) {
      const hint = format === 'bo5' ? '3:0, 3:1 lub 3:2' : format === 'bo3' ? '2:0 lub 2:1' : '3:0 lub 2:1';
      return res.status(400).json({ error: `Niepoprawny wynik w setach — dozwolone: ${hint}.` });
    }

    transaction(() => {
      db.prepare(
        `
      UPDATE playoff_matches
      SET home_score = ?, away_score = ?, status = 'finished', date = ?, time = ?, hall = ?
      WHERE id = ?
    `
      ).run(h, a, date, time, hall, id);

      if (pm.stage !== 'sf1' && pm.stage !== 'sf2') return;
      const col = pm.stage === 'sf1' ? 'home_id' : 'away_id';
      // A corrected semi-final can change who plays next; a result entered for the old pair is then void.
      const promote = (stage, teamId) =>
        db
          .prepare(
            `
        UPDATE playoff_matches
        SET ${col} = ?, home_score = NULL, away_score = NULL, status = 'scheduled'
        WHERE season_id = ? AND division_id = ? AND stage = ? AND ${col} IS NOT ?
      `
          )
          .run(teamId, pm.season_id, pm.division_id, stage, teamId);
      promote('final', h > a ? pm.home_id : pm.away_id);
      promote('third', h > a ? pm.away_id : pm.home_id);
    });

    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // MVP VOTING
  // ---------------------------------------------------------------------------
  app.post('/api/mvp/vote', limits.vote, (req, res) => {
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

    if (match.walkover) return res.status(400).json({ error: 'Ten mecz zakończył się walkowerem.' });

    const player = db.prepare('SELECT * FROM players WHERE id = ?').get(pId);
    if (!player || (player.team_id !== match.home_id && player.team_id !== match.away_id)) {
      return res.status(400).json({ error: 'Wybrany zawodnik nie grał w tym meczu.' });
    }

    const voterKey = getVoterKey(req);
    db.prepare(
      `
    INSERT INTO mvp_votes (match_id, player_id, voter_key)
    VALUES (?, ?, ?)
    ON CONFLICT(match_id, voter_key) DO UPDATE SET player_id = excluded.player_id, created_at = datetime('now')
  `
    ).run(mId, pId, voterKey);

    res.json({ ok: true, matchId: mId, playerId: pId });
  });

  // ---------------------------------------------------------------------------
  // SPONSORS, NEWS & TEAM APPLICATIONS
  // ---------------------------------------------------------------------------
  app.post('/api/sponsors', requireAdmin, (req, res) => {
    const { name, tier, website, color } = req.body || {};
    if (!text(name, 60)) return res.status(400).json({ error: 'Podaj nazwę sponsora.' });
    const info = db.prepare('INSERT INTO sponsors (name, tier, website, color) VALUES (?, ?, ?, ?)').run(
      text(name, 60),
      String(tier || 'Partner')
        .trim()
        .slice(0, 40),
      sanitizeHttpUrl(website),
      sanitizeColor(color, '#2f6f9f')
    );
    res.status(201).json(db.prepare('SELECT * FROM sponsors WHERE id = ?').get(info.lastInsertRowid));
  });

  app.put('/api/sponsors/:id', requireAdmin, (req, res) => {
    const b = req.body || {};
    const row = db.prepare('SELECT * FROM sponsors WHERE id = ?').get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'Nie znaleziono sponsora.' });
    db.prepare('UPDATE sponsors SET name = ?, tier = ?, website = ?, color = ? WHERE id = ?').run(
      text(b.name, 60) || row.name,
      text(b.tier, 40) || row.tier,
      b.website !== undefined ? sanitizeHttpUrl(b.website) : row.website,
      sanitizeColor(b.color, row.color),
      row.id
    );
    res.json({ ok: true });
  });

  app.delete('/api/sponsors/:id', requireAdmin, (req, res) => {
    db.prepare('DELETE FROM sponsors WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/applications', limits.apply, (req, res) => {
    const b = req.body || {};
    if (!text(b.team_name, 60) || !text(b.captain_name, 60) || !b.contact_email || !b.division_id) {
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
      .prepare(
        `
      INSERT INTO team_applications (division_id, team_name, short_name, captain_name, contact_email, contact_phone, note)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `
      )
      .run(
        Number(b.division_id),
        text(b.team_name, 60),
        String(b.short_name || String(b.team_name).slice(0, 3))
          .trim()
          .toUpperCase()
          .slice(0, 4),
        text(b.captain_name, 60),
        text(b.contact_email, 120),
        text(b.contact_phone, 30),
        text(b.note, 300)
      );
    res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
  });

  app.post('/api/applications/:id/approve', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const appRow = db.prepare('SELECT * FROM team_applications WHERE id = ?').get(id);
    if (!appRow) return res.status(404).json({ error: 'Nie znaleziono zgłoszenia.' });
    if (appRow.status === 'approved') return res.status(409).json({ error: 'To zgłoszenie zostało już zatwierdzone.' });

    transaction(() => {
      db.prepare(
        `
    INSERT INTO teams (division_id, name, short, color, coach, founded, contact_email, contact_phone)
    VALUES (?, ?, ?, '#2f6f9f', ?, ?, ?, ?)
  `
      ).run(
        appRow.division_id,
        appRow.team_name,
        appRow.short_name,
        appRow.captain_name,
        new Date().getFullYear(),
        appRow.contact_email,
        appRow.contact_phone
      );

      db.prepare("UPDATE team_applications SET status = 'approved' WHERE id = ?").run(id);
    });
    res.json({ ok: true });
  });

  app.delete('/api/applications/:id', requireAdmin, (req, res) => {
    db.prepare('DELETE FROM team_applications WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/news', requireAdmin, (req, res) => {
    const { title, body, category } = req.body || {};
    if (!text(title, 120) || !text(body, 1000)) {
      return res.status(400).json({ error: 'Podaj tytuł i treść komunikatu.' });
    }
    const info = db.prepare('INSERT INTO news (title, body, category, author_name) VALUES (?, ?, ?, ?)').run(
      text(title, 120),
      text(body, 1000),
      String(category || 'Komunikat')
        .trim()
        .slice(0, 30),
      req.user.name || 'Biuro Ligi'
    );
    res.status(201).json(db.prepare('SELECT * FROM news WHERE id = ?').get(info.lastInsertRowid));
  });

  app.put('/api/news/:id', requireAdmin, (req, res) => {
    const b = req.body || {};
    const row = db.prepare('SELECT * FROM news WHERE id = ?').get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'Nie znaleziono komunikatu.' });
    db.prepare('UPDATE news SET title = ?, body = ?, category = ? WHERE id = ?').run(
      text(b.title, 120) || row.title,
      text(b.body, 1000) || row.body,
      text(b.category, 30) || row.category,
      row.id
    );
    res.json({ ok: true });
  });

  app.delete('/api/news/:id', requireAdmin, (req, res) => {
    db.prepare('DELETE FROM news WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Nie znaleziono zasobu API.' });
  });
}
