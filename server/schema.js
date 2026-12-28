// Schema and first-run data. No Node.js imports: the browser demo runs this file too.

const LEAGUE_COLORS = { primary: '#f59e0b', accent: '#38bdf8' };

export function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS league_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      season TEXT NOT NULL,
      city TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      primary_color TEXT NOT NULL DEFAULT '#f59e0b',
      accent_color TEXT NOT NULL DEFAULT '#38bdf8',
      playoff_spots INTEGER NOT NULL DEFAULT 4,
      relegation_spots INTEGER NOT NULL DEFAULT 2
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'fan',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS divisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      division_id INTEGER NOT NULL REFERENCES divisions(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      short TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#38bdf8',
      coach TEXT NOT NULL DEFAULT '',
      hall TEXT NOT NULL DEFAULT '',
      founded INTEGER NOT NULL DEFAULT 2020,
      motto TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      number INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL,
      position TEXT NOT NULL DEFAULT 'Przyjmujący',
      height INTEGER NOT NULL DEFAULT 190,
      points INTEGER NOT NULL DEFAULT 0,
      aces INTEGER NOT NULL DEFAULT 0,
      blocks INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      division_id INTEGER NOT NULL REFERENCES divisions(id) ON DELETE CASCADE,
      round INTEGER NOT NULL,
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      hall TEXT NOT NULL DEFAULT '',
      home_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      away_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'scheduled',
      sets_json TEXT NOT NULL DEFAULT '[]',
      mvp_player_id INTEGER REFERENCES players(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS mvp_votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      voter_key TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(match_id, voter_key)
    );

    CREATE TABLE IF NOT EXISTS news (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Komunikat',
      author_name TEXT NOT NULL DEFAULT 'Biuro Ligi',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sponsors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'Partner',
      website TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#38bdf8'
    );

    CREATE TABLE IF NOT EXISTS team_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      division_id INTEGER NOT NULL REFERENCES divisions(id) ON DELETE CASCADE,
      team_name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      captain_name TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      contact_phone TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS seasons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      match_format TEXT NOT NULL DEFAULT 'bo5',
      scoring_mode TEXT NOT NULL DEFAULT 'fivb',
      rounds_per_pair INTEGER NOT NULL DEFAULT 1,
      playoff_spots INTEGER NOT NULL DEFAULT 4,
      relegation_spots INTEGER NOT NULL DEFAULT 2,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS playoff_matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_id INTEGER REFERENCES seasons(id) ON DELETE CASCADE,
      division_id INTEGER NOT NULL REFERENCES divisions(id) ON DELETE CASCADE,
      stage TEXT NOT NULL,
      label TEXT NOT NULL,
      date TEXT NOT NULL DEFAULT '',
      time TEXT NOT NULL DEFAULT '18:00',
      hall TEXT NOT NULL DEFAULT '',
      home_id INTEGER REFERENCES teams(id) ON DELETE SET NULL,
      away_id INTEGER REFERENCES teams(id) ON DELETE SET NULL,
      home_score INTEGER,
      away_score INTEGER,
      status TEXT NOT NULL DEFAULT 'scheduled'
    );

    CREATE TABLE IF NOT EXISTS player_match_stats (
      match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      points INTEGER NOT NULL DEFAULT 0,
      aces INTEGER NOT NULL DEFAULT 0,
      blocks INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (match_id, player_id)
    );

    CREATE TABLE IF NOT EXISTS standings_adjustments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      points INTEGER NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe migrations for existing DB files
  const leagueCols = db
    .prepare('PRAGMA table_info(league_settings)')
    .all()
    .map((c) => c.name);
  if (!leagueCols.includes('require_login_to_vote')) {
    db.exec('ALTER TABLE league_settings ADD COLUMN require_login_to_vote INTEGER NOT NULL DEFAULT 0');
  }
  const matchCols = db
    .prepare('PRAGMA table_info(matches)')
    .all()
    .map((c) => c.name);
  if (!matchCols.includes('video_url')) {
    db.exec("ALTER TABLE matches ADD COLUMN video_url TEXT NOT NULL DEFAULT ''");
  }
  if (!matchCols.includes('season_id')) {
    db.exec('ALTER TABLE matches ADD COLUMN season_id INTEGER REFERENCES seasons(id) ON DELETE CASCADE');
  }
  if (!matchCols.includes('walkover')) {
    // '' | 'home' | 'away': the side that won without playing
    db.exec("ALTER TABLE matches ADD COLUMN walkover TEXT NOT NULL DEFAULT ''");
  }
  for (const column of ['logo', 'rules']) {
    if (!leagueCols.includes(column)) {
      db.exec(`ALTER TABLE league_settings ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);
    }
  }
  const teamCols = db
    .prepare('PRAGMA table_info(teams)')
    .all()
    .map((c) => c.name);
  for (const column of ['logo', 'contact_email', 'contact_phone']) {
    if (!teamCols.includes(column)) db.exec(`ALTER TABLE teams ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);
  }
  const playoffCols = db
    .prepare('PRAGMA table_info(playoff_matches)')
    .all()
    .map((c) => c.name);
  if (!playoffCols.includes('season_id')) {
    db.exec('ALTER TABLE playoff_matches ADD COLUMN season_id INTEGER REFERENCES seasons(id) ON DELETE CASCADE');
  }

  // Once: leagues that still use an earlier default colour pair get the current one
  if (db.prepare('PRAGMA user_version').get().user_version < 3) {
    db.prepare(
      `
      UPDATE league_settings SET primary_color = ?, accent_color = ?
      WHERE (primary_color = '#7d1f2f' AND accent_color = '#e3a72f')
         OR (primary_color = '#1d5fbf' AND accent_color = '#1d5fbf')
    `
    ).run(LEAGUE_COLORS.primary, LEAGUE_COLORS.accent);
    db.exec('PRAGMA user_version = 3');
  }
}

function seedSeasonsAndBackfill(db) {
  let firstSeason = db.prepare('SELECT id FROM seasons ORDER BY id ASC LIMIT 1').get();
  if (!firstSeason) {
    const league = db.prepare('SELECT season, playoff_spots, relegation_spots FROM league_settings WHERE id = 1').get();
    const info = db
      .prepare(
        `
        INSERT INTO seasons (name, status, match_format, scoring_mode, rounds_per_pair, playoff_spots, relegation_spots)
        VALUES (?, 'active', 'bo5', 'fivb', 1, ?, ?)
      `
      )
      .run(league.season, league.playoff_spots, league.relegation_spots);
    firstSeason = { id: Number(info.lastInsertRowid) };
  }
  db.prepare('UPDATE matches SET season_id = ? WHERE season_id IS NULL').run(firstSeason.id);
  db.prepare('UPDATE playoff_matches SET season_id = ? WHERE season_id IS NULL').run(firstSeason.id);
}

function seedSponsors(db) {
  const ins = db.prepare('INSERT INTO sponsors (name, tier, website, color) VALUES (?, ?, ?, ?)');
  ins.run('SportArena Pro', 'Sponsor Główny', 'https://example.com', '#f59e0b');
  ins.run('VolleyGear Polska', 'Partner Techniczny', 'https://example.com', '#38bdf8');
  ins.run('FizjoPunkt', 'Partner Medyczny', 'https://example.com', '#10b981');
}

const isoDay = (date) => date.toISOString().slice(0, 10);

/**
 * Fills an empty database. `accounts` is a list of { email, name, passwordHash, role }.
 * With `demoData` it also adds sample teams, matches and news; without it the organiser starts from a clean league.
 */
export function seedIfEmpty(db, { accounts, demoData, requireLoginToVote = false, now = new Date() }) {
  if (!db.prepare('SELECT id FROM league_settings WHERE id = 1').get()) {
    db.exec('BEGIN');
    try {
      seedLeague(db, { accounts, demoData, requireLoginToVote, now });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
  seedSeasonsAndBackfill(db);
}

function seedLeague(db, { accounts, demoData, requireLoginToVote, now }) {
  const seasonStart = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  db.prepare(
    `
    INSERT INTO league_settings (id, name, subtitle, season, city, contact_email, contact_phone, primary_color, accent_color, playoff_spots, relegation_spots, require_login_to_vote)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, 4, 2, ?)
  `
  ).run(
    'VOLLEY PRO LEAGUE',
    'Tabela, terminarz i wyniki set po secie. Po meczu wybierz MVP razem z innymi kibicami.',
    `Sezon ${seasonStart}/${String(seasonStart + 1).slice(2)}`,
    demoData ? 'Arena Miejska i hale OSiR' : '',
    demoData ? 'biuro@example.com' : '',
    demoData ? '+48 000 000 000' : '',
    LEAGUE_COLORS.primary,
    LEAGUE_COLORS.accent,
    requireLoginToVote ? 1 : 0
  );

  const insertUser = db.prepare('INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)');
  for (const u of accounts) insertUser.run(u.email, u.name, u.passwordHash, u.role);

  if (demoData) {
    seedDemoData(db, now);
    seedSponsors(db);
  } else {
    db.prepare('INSERT INTO divisions (name, short_name, sort_order) VALUES (?, ?, ?)').run('1. Liga', '1. Liga', 1);
  }
}

function seedDemoData(db, now) {
  // Dates are relative to the first start, so the demo always has past and upcoming rounds.
  const saturday = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 12));
  saturday.setUTCDate(saturday.getUTCDate() + ((6 - saturday.getUTCDay() + 7) % 7 || 7));
  const day = (weeks, offset = 0) => isoDay(new Date(saturday.getTime() + (weeks * 7 + offset) * 86400000));

  // Divisions
  const insertDiv = db.prepare('INSERT INTO divisions (name, short_name, sort_order) VALUES (?, ?, ?)');
  const div1 = Number(insertDiv.run('1. Liga Mężczyzn', '1. Liga', 1).lastInsertRowid);
  const div2 = Number(insertDiv.run('Liga Mikstów', 'Miksty', 2).lastInsertRowid);

  // Teams
  const insertTeam = db.prepare(`
    INSERT INTO teams (division_id, name, short, color, coach, hall, founded, motto)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const t1 = Number(
    insertTeam.run(
      div1,
      'Błyskawica Północ',
      'BŁY',
      '#38bdf8',
      'Marek Kowalczyk',
      'Hala OSiR Centrum, Boisko A',
      2019,
      'Szybka gra, zero kompromisów'
    ).lastInsertRowid
  );
  const t2 = Number(
    insertTeam.run(
      div1,
      'Tytani Południe',
      'TYT',
      '#f59e0b',
      'Tomasz Zieliński',
      'Arena Południe, Boisko 1',
      2018,
      'Ściana nie do przejścia'
    ).lastInsertRowid
  );
  const t3 = Number(
    insertTeam.run(
      div1,
      'Sokół Volley',
      'SOK',
      '#10b981',
      'Piotr Nowakowski',
      'Hala Sportowa ZSP nr 4',
      2021,
      'Wysoko nad siatką'
    ).lastInsertRowid
  );
  const t4 = Number(
    insertTeam.run(
      div1,
      'Wulkan Team',
      'WUL',
      '#ef4444',
      'Andrzej Wójcik',
      'Hala OSiR Centrum, Boisko B',
      2020,
      'Energia w każdym secie'
    ).lastInsertRowid
  );
  const t5 = Number(
    insertTeam.run(
      div1,
      'KS Gwiazda',
      'GWI',
      '#a855f7',
      'Katarzyna Mazur',
      'Hala Akademicka AZS',
      2017,
      'Precyzja i zespół'
    ).lastInsertRowid
  );
  const t6 = Number(
    insertTeam.run(
      div1,
      'Huragan Wschód',
      'HUR',
      '#ec4899',
      'Rafał Kaczmarek',
      'Hala Miejska Wschód',
      2022,
      'Mocna zagrywka od pierwszej piłki'
    ).lastInsertRowid
  );
  const t7 = Number(
    insertTeam.run(
      div1,
      'Stalowi Siatkarze',
      'STA',
      '#6366f1',
      'Grzegorz Dąbrowski',
      'Arena Południe, Boisko 2',
      2020,
      'Walczymy o każdą piłkę'
    ).lastInsertRowid
  );
  const t8 = Number(
    insertTeam.run(
      div1,
      'Orły Parkietu',
      'ORŁ',
      '#14b8a6',
      'Łukasz Piotrowski',
      'Hala Sportowa ZSP nr 4',
      2023,
      'Młodość i ambicja'
    ).lastInsertRowid
  );

  // Division 2 (Miksty) Teams
  const m1 = Number(
    insertTeam.run(
      div2,
      'Mix Volley Stars',
      'MVS',
      '#f97316',
      'Anna Kamińska',
      'Hala Akademicka AZS',
      2021,
      'Gramy z uśmiechem i mocą'
    ).lastInsertRowid
  );
  const m2 = Number(
    insertTeam.run(
      div2,
      'Siatkarska Ekipa',
      'SIA',
      '#06b6d4',
      'Paweł Dudek',
      'Hala OSiR Centrum, Boisko B',
      2020,
      'Zgranie ponad wszystko'
    ).lastInsertRowid
  );
  const m3 = Number(
    insertTeam.run(
      div2,
      'Blok & As',
      'B&A',
      '#84cc16',
      'Ewa Nowicka',
      'Arena Południe, Boisko 2',
      2022,
      'Każda piłka się liczy'
    ).lastInsertRowid
  );
  const m4 = Number(
    insertTeam.run(
      div2,
      'Piąty Set',
      'P5S',
      '#e879f9',
      'Michał Krawczyk',
      'Hala Miejska Wschód',
      2023,
      'Zawsze do końca'
    ).lastInsertRowid
  );

  // Players
  const insertPlayer = db.prepare(`
    INSERT INTO players (team_id, number, name, position, height, points, aces, blocks)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const p = {};
  const addP = (key, teamId, num, name, pos, h, pts, aces, blk) => {
    p[key] = Number(insertPlayer.run(teamId, num, name, pos, h, pts, aces, blk).lastInsertRowid);
  };

  addP('p1', t1, 7, 'Kamil Wiśniewski', 'Atakujący', 196, 68, 11, 9);
  addP('p2', t1, 11, 'Michał Kamiński', 'Przyjmujący', 192, 54, 8, 6);
  addP('p3', t1, 4, 'Jakub Lewandowski', 'Rozgrywający', 187, 14, 6, 5);
  addP('p4', t1, 15, 'Bartosz Szymański', 'Środkowy', 201, 39, 4, 16);
  addP('p5', t1, 2, 'Filip Woźniak', 'Libero', 181, 0, 0, 0);

  addP('p6', t2, 9, 'Dawid Kozłowski', 'Atakujący', 198, 72, 13, 8);
  addP('p7', t2, 14, 'Szymon Jankowski', 'Środkowy', 203, 45, 5, 19);
  addP('p8', t2, 6, 'Mateusz Wojciechowski', 'Przyjmujący', 191, 51, 7, 5);
  addP('p9', t2, 1, 'Patryk Kwiatkowski', 'Rozgrywający', 186, 12, 5, 4);
  addP('p10', t2, 18, 'Oskar Krawczyk', 'Libero', 179, 0, 0, 0);

  addP('p11', t3, 10, 'Krzysztof Grabowski', 'Przyjmujący', 194, 61, 9, 7);
  addP('p12', t3, 12, 'Adam Pawłowski', 'Atakujący', 195, 58, 10, 6);
  addP('p13', t3, 5, 'Maciej Michalski', 'Rozgrywający', 188, 15, 4, 5);
  addP('p14', t3, 17, 'Dominik Król', 'Środkowy', 200, 36, 3, 14);

  addP('p15', t4, 8, 'Sebastian Wieczorek', 'Atakujący', 197, 64, 12, 7);
  addP('p16', t4, 3, 'Wojciech Jabłoński', 'Przyjmujący', 190, 49, 6, 4);
  addP('p17', t4, 16, 'Karol Majewski', 'Środkowy', 202, 38, 3, 15);
  addP('p18', t4, 13, 'Adrian Olszewski', 'Rozgrywający', 185, 11, 5, 3);

  addP('p19', t5, 11, 'Natalia Stępień', 'Przyjmujący', 184, 56, 11, 6);
  addP('p20', t5, 7, 'Janusz Malinowski', 'Atakujący', 193, 52, 7, 5);
  addP('p21', t5, 20, 'Paweł Górski', 'Środkowy', 199, 34, 2, 13);
  addP('p22', t5, 4, 'Maja Adamczyk', 'Libero', 174, 0, 0, 0);

  addP('p23', t6, 9, 'Damian Dudek', 'Atakujący', 194, 55, 10, 6);
  addP('p24', t6, 14, 'Igor Nowicki', 'Przyjmujący', 191, 43, 6, 4);
  addP('p25', t6, 6, 'Artur Pawlak', 'Środkowy', 198, 31, 3, 11);

  addP('p26', t7, 12, 'Konrad Sikora', 'Atakujący', 195, 48, 8, 5);
  addP('p27', t7, 5, 'Robert Walczak', 'Rozgrywający', 186, 10, 4, 4);
  addP('p28', t7, 19, 'Tomasz Baran', 'Środkowy', 201, 32, 2, 12);

  addP('p29', t8, 10, 'Wiktor Rutkowski', 'Przyjmujący', 189, 44, 7, 4);
  addP('p30', t8, 15, 'Kacper Michalak', 'Atakujący', 193, 46, 6, 5);
  addP('p31', t8, 2, 'Hubert Szewczyk', 'Libero', 178, 0, 0, 0);

  // Miksty Players
  addP('mp1', m1, 7, 'Karolina Wójcik', 'Przyjmujący', 178, 41, 9, 4);
  addP('mp2', m1, 12, 'Marek Nowak', 'Atakujący', 192, 47, 7, 6);
  addP('mp3', m2, 5, 'Zuzanna Lis', 'Rozgrywający', 174, 15, 6, 2);
  addP('mp4', m2, 10, 'Piotr Kaczmarczyk', 'Środkowy', 196, 35, 4, 11);
  addP('mp5', m3, 8, 'Aleksandra Król', 'Atakujący', 181, 38, 8, 5);
  addP('mp6', m3, 14, 'Tomasz Bąk', 'Przyjmujący', 189, 32, 5, 4);
  addP('mp7', m4, 3, 'Julia Mazurek', 'Libero', 169, 0, 0, 0);
  addP('mp8', m4, 9, 'Kamil Zając', 'Atakujący', 191, 39, 6, 5);

  // Matches
  const insertMatch = db.prepare(`
    INSERT INTO matches (division_id, round, date, time, hall, home_id, away_id, status, sets_json, mvp_player_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const addM = (divId, round, date, time, hall, home, away, status, sets, mvp) =>
    Number(
      insertMatch.run(divId, round, date, time, hall, home, away, status, JSON.stringify(sets), mvp || null)
        .lastInsertRowid
    );

  // 1. Liga - Round 1
  addM(
    div1,
    1,
    day(-3),
    '17:00',
    'Hala OSiR Centrum, Boisko A',
    t1,
    t8,
    'finished',
    [
      [25, 18],
      [25, 20],
      [25, 16]
    ],
    p.p1
  );
  addM(
    div1,
    1,
    day(-3),
    '18:45',
    'Arena Południe, Boisko 1',
    t2,
    t7,
    'finished',
    [
      [25, 19],
      [22, 25],
      [25, 18],
      [25, 21]
    ],
    p.p6
  );
  addM(
    div1,
    1,
    day(-3, 1),
    '17:30',
    'Hala Sportowa ZSP nr 4',
    t3,
    t6,
    'finished',
    [
      [25, 23],
      [21, 25],
      [25, 22],
      [19, 25],
      [15, 11]
    ],
    p.p11
  );
  addM(
    div1,
    1,
    day(-3, 1),
    '19:30',
    'Hala OSiR Centrum, Boisko B',
    t4,
    t5,
    'finished',
    [
      [25, 21],
      [25, 23],
      [22, 25],
      [25, 19]
    ],
    p.p15
  );

  // 1. Liga - Round 2
  const m5Id = addM(
    div1,
    2,
    day(-2),
    '17:00',
    'Arena Południe, Boisko 1',
    t2,
    t1,
    'finished',
    [
      [25, 22],
      [23, 25],
      [25, 20],
      [21, 25],
      [15, 13]
    ],
    p.p7
  );
  addM(
    div1,
    2,
    day(-2),
    '19:00',
    'Hala Akademicka AZS',
    t5,
    t3,
    'finished',
    [
      [25, 19],
      [25, 22],
      [25, 20]
    ],
    p.p19
  );
  addM(
    div1,
    2,
    day(-2, 1),
    '17:30',
    'Hala Miejska Wschód',
    t6,
    t4,
    'finished',
    [
      [19, 25],
      [25, 23],
      [21, 25],
      [22, 25]
    ],
    p.p15
  );
  addM(
    div1,
    2,
    day(-2, 1),
    '19:30',
    'Hala Sportowa ZSP nr 4',
    t8,
    t7,
    'finished',
    [
      [25, 23],
      [18, 25],
      [25, 22],
      [20, 25],
      [12, 15]
    ],
    p.p26
  );

  // 1. Liga - Round 3
  const m9Id = addM(
    div1,
    3,
    day(-1),
    '17:00',
    'Hala OSiR Centrum, Boisko A',
    t1,
    t4,
    'finished',
    [
      [25, 20],
      [25, 18],
      [25, 22]
    ],
    p.p1
  );
  const m10Id = addM(
    div1,
    3,
    day(-1),
    '18:45',
    'Hala Sportowa ZSP nr 4',
    t3,
    t2,
    'finished',
    [
      [22, 25],
      [25, 23],
      [20, 25],
      [21, 25]
    ],
    p.p6
  );
  const m11Id = addM(
    div1,
    3,
    day(-1, 1),
    '17:30',
    'Arena Południe, Boisko 2',
    t7,
    t5,
    'finished',
    [
      [20, 25],
      [25, 21],
      [18, 25],
      [22, 25]
    ],
    p.p19
  );
  addM(
    div1,
    3,
    day(-1, 1),
    '19:30',
    'Hala Miejska Wschód',
    t6,
    t8,
    'finished',
    [
      [25, 17],
      [25, 21],
      [25, 19]
    ],
    p.p23
  );

  // 1. Liga - Round 4 (Upcoming)
  addM(div1, 4, day(0), '17:00', 'Hala OSiR Centrum, Boisko A', t1, t3, 'scheduled', [], null);
  addM(div1, 4, day(0), '18:45', 'Arena Południe, Boisko 1', t2, t4, 'scheduled', [], null);
  addM(div1, 4, day(0, 1), '17:30', 'Hala Akademicka AZS', t5, t8, 'scheduled', [], null);
  addM(div1, 4, day(0, 1), '19:30', 'Arena Południe, Boisko 2', t7, t6, 'scheduled', [], null);

  // 1. Liga - Round 5 (Upcoming)
  addM(div1, 5, day(1), '17:00', 'Hala OSiR Centrum, Boisko B', t4, t8, 'scheduled', [], null);
  addM(div1, 5, day(1), '18:45', 'Hala Akademicka AZS', t5, t1, 'scheduled', [], null);
  addM(div1, 5, day(1, 1), '17:30', 'Hala Miejska Wschód', t6, t2, 'scheduled', [], null);
  addM(div1, 5, day(1, 1), '19:30', 'Hala Sportowa ZSP nr 4', t3, t7, 'scheduled', [], null);

  // Miksty Matches
  const mx1 = addM(
    div2,
    1,
    day(-1),
    '16:00',
    'Hala Akademicka AZS',
    m1,
    m2,
    'finished',
    [
      [25, 20],
      [22, 25],
      [25, 19],
      [25, 23]
    ],
    p.mp1
  );
  addM(
    div2,
    1,
    day(-1),
    '18:00',
    'Arena Południe, Boisko 2',
    m3,
    m4,
    'finished',
    [
      [25, 21],
      [25, 18],
      [25, 22]
    ],
    p.mp5
  );
  addM(div2, 2, day(0), '16:00', 'Hala OSiR Centrum, Boisko B', m2, m3, 'scheduled', [], null);
  addM(div2, 2, day(0), '17:45', 'Hala Miejska Wschód', m4, m1, 'scheduled', [], null);

  // Seed MVP Fan Votes
  const insertVote = db.prepare('INSERT INTO mvp_votes (match_id, player_id, voter_key) VALUES (?, ?, ?)');
  const seedVotes = (matchId, counts) => {
    let idx = 1;
    for (const [playerId, count] of counts) {
      for (let i = 0; i < count; i++) {
        insertVote.run(matchId, playerId, `seed_${matchId}_${idx++}`);
      }
    }
  };
  seedVotes(m9Id, [
    [p.p1, 24],
    [p.p2, 11],
    [p.p15, 14],
    [p.p4, 7]
  ]);
  seedVotes(m10Id, [
    [p.p6, 31],
    [p.p7, 13],
    [p.p11, 18],
    [p.p12, 9]
  ]);
  seedVotes(m11Id, [
    [p.p19, 27],
    [p.p20, 9],
    [p.p26, 12]
  ]);
  seedVotes(m5Id, [
    [p.p7, 21],
    [p.p6, 17],
    [p.p1, 19]
  ]);
  seedVotes(mx1, [
    [p.mp1, 16],
    [p.mp2, 9],
    [p.mp4, 11]
  ]);

  // News / Announcements
  const insertNews = db.prepare('INSERT INTO news (title, body, category, author_name) VALUES (?, ?, ?, ?)');
  insertNews.run(
    'Hit 4. kolejki: Błyskawica Północ podejmuje Sokół Volley!',
    'W najbliższą sobotę o 17:00 na Hali OSiR Centrum (Boisko A) zespół Błyskawicy zmierzy się z groźnym Sokołem. Wstęp na trybuny jest bezpłatny — zapraszamy kibiców!',
    'Zapowiedź',
    'Biuro Ligi'
  );
  insertNews.run(
    'Głosowanie kibiców na MVP 3. kolejki otwarte',
    'Wszystkie wyniki 3. kolejki zostały już zatwierdzone w protokołach. Wejdź do zakładki MVP i wybierz najlepszego zawodnika swojego ulubionego meczu.',
    'MVP',
    'Redakcja'
  );
  insertNews.run(
    'Nowe godziny otwarcia szatni w Arenie Południe',
    'Przypominamy kapitanom drużyn, że rozgrzewka na boisku głównym rozpoczyna się 25 minut przed oficjalną godziną meczu podaną w terminarzu.',
    'Komunikat',
    'Organizator Ligi'
  );
}
