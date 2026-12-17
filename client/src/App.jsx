import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, formatDatePL, relativeDayLabel, setToken } from './api';
import TeamCrest from './components/TeamCrest';
import MatchCard from './components/MatchCard';
import { ApplyTeamModal, AuthModal, PlayerModal, TeamModal } from './components/Modals';
import MvpPage from './pages/MvpPage';
import PlayoffPage from './pages/PlayoffPage';
import AdminPage from './pages/AdminPage';
import { downloadMatchGraphic, downloadStandingsCsv, downloadStandingsGraphic } from './utils/shareCard';

const FORMAT_LABELS = {
  bo5: 'Do 3 wygranych setów (Bo5)',
  bo3: 'Do 2 wygranych setów (Bo3)',
  fixed3: 'Stałe 3 sety'
};

const SCORING_LABELS = {
  fivb: 'Punktacja FIVB (3/2/1/0)',
  win3: '3 pkt za wygraną / 0 za porażkę',
  win2: '2 pkt za wygraną / 0 za porażkę',
  per_set: '1 pkt za każdego wygranego seta'
};

export default function App() {
  const [data, setData] = useState(null);
  const [user, setUser] = useState(null);
  const [isProd, setIsProd] = useState(false);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState('start');
  const [selectedSeasonId, setSelectedSeasonId] = useState(null);
  const [activeDivisionId, setActiveDivisionId] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem('vpl_theme') || 'dark');

  // Schedule filters
  const [selectedRound, setSelectedRound] = useState('all');
  const [scheduleTeamFilter, setScheduleTeamFilter] = useState('all');
  const [scheduleStatusFilter, setScheduleStatusFilter] = useState('all');

  // Players filters
  const [playerSearch, setPlayerSearch] = useState('');
  const [playerTeamFilter, setPlayerTeamFilter] = useState('all');
  const [playerPosFilter, setPlayerPosFilter] = useState('all');
  const [playerSort, setPlayerSort] = useState('mvp');

  // MVP & Admin deep-link state
  const [selectedMvpMatchId, setSelectedMvpMatchId] = useState(null);
  const [adminEditMatchId, setAdminEditMatchId] = useState(null);

  // Modals & Toast
  const [modalTeamId, setModalTeamId] = useState(null);
  const [modalPlayerId, setModalPlayerId] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const [toasts, setToasts] = useState([]);

  const notify = useCallback((msg, isError = false) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, msg, isError }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  // Ref keeps loadBootstrap stable, so changing the season does not trigger a second fetch.
  const seasonIdRef = useRef(null);
  useEffect(() => {
    seasonIdRef.current = selectedSeasonId;
  }, [selectedSeasonId]);

  const loadBootstrap = useCallback(async (overrideSeasonId = null) => {
    const sid = overrideSeasonId ?? seasonIdRef.current;
    const url = sid ? `/api/bootstrap?seasonId=${sid}` : '/api/bootstrap';
    const [boot, me] = await Promise.all([api(url), api('/api/auth/me')]);
    setData(boot);
    setUser(me.user || null);
    setIsProd(Boolean(me.isProd));
    if (boot.activeSeason) {
      seasonIdRef.current = boot.activeSeason.id;
      setSelectedSeasonId(boot.activeSeason.id);
    }
    setActiveDivisionId((prev) => {
      if (prev && boot.divisions.some((d) => d.id === prev)) return prev;
      return boot.divisions[0]?.id ?? null;
    });
  }, []);

  useEffect(() => {
    loadBootstrap()
      .catch((err) => notify(err.message, true))
      .finally(() => setLoading(false));
  }, [loadBootstrap, notify]);

  // Apply theme & dynamic brand colors from DB
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('vpl_theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!data?.league) return;
    document.title = `${data.league.name} — Portal Ligi Siatkarskiej`;
    if (data.league.primary_color) {
      document.documentElement.style.setProperty('--primary', data.league.primary_color);
    }
    if (data.league.accent_color) {
      document.documentElement.style.setProperty('--accent', data.league.accent_color);
    }
  }, [data?.league]);

  // Lookup maps
  const teamsById = useMemo(() => {
    const map = {};
    (data?.teams || []).forEach((t) => (map[t.id] = t));
    return map;
  }, [data?.teams]);

  const playersById = useMemo(() => {
    const map = {};
    (data?.players || []).forEach((p) => (map[p.id] = p));
    return map;
  }, [data?.players]);

  // Division-scoped slices
  const divTeams = useMemo(
    () => (data?.teams || []).filter((t) => t.division_id === activeDivisionId),
    [data?.teams, activeDivisionId]
  );

  const divTeamIds = useMemo(() => new Set(divTeams.map((t) => t.id)), [divTeams]);

  const divPlayers = useMemo(
    () => (data?.players || []).filter((p) => divTeamIds.has(p.team_id)),
    [data?.players, divTeamIds]
  );

  const divMatches = useMemo(
    () => (data?.matches || []).filter((m) => m.divisionId === activeDivisionId),
    [data?.matches, activeDivisionId]
  );

  const standings = useMemo(
    () => (data?.standingsByDivision && activeDivisionId ? data.standingsByDivision[activeDivisionId] || [] : []),
    [data?.standingsByDivision, activeDivisionId]
  );

  // Player MVP + Fan Vote stats
  const rankedPlayers = useMemo(() => {
    if (!data) return [];
    const awards = {};
    const votes = {};
    data.matches.forEach((m) => {
      if (m.status === 'finished' && m.mvpPlayerId) {
        awards[m.mvpPlayerId] = (awards[m.mvpPlayerId] || 0) + 1;
      }
    });
    Object.values(data.mvpVotes || {}).forEach((mv) => {
      Object.entries(mv).forEach(([pid, cnt]) => {
        votes[Number(pid)] = (votes[Number(pid)] || 0) + Number(cnt || 0);
      });
    });

    return divPlayers
      .map((p) => ({
        ...p,
        team: teamsById[p.team_id],
        mvpAwards: awards[p.id] || 0,
        fanVotes: votes[p.id] || 0
      }))
      .sort((a, b) => {
        if (b.mvpAwards !== a.mvpAwards) return b.mvpAwards - a.mvpAwards;
        if (b.fanVotes !== a.fanVotes) return b.fanVotes - a.fanVotes;
        return b.points - a.points;
      });
  }, [data, divPlayers, teamsById]);

  const isAdmin = user?.role === 'admin';

  function goToTab(nextTab) {
    if (nextTab === 'admin' && !isAdmin) {
      setAuthModalOpen(true);
      notify(
        isProd
          ? 'Zaloguj się jako Organizator, aby otworzyć Panel Ligi.'
          : 'Zaloguj się jako Organizator (admin@liga.pl / admin123), aby otworzyć Panel Ligi.'
      );
      return;
    }
    setTab(nextTab);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleShareMatch(match) {
    downloadMatchGraphic({
      league: data.league,
      match,
      home: teamsById[match.homeId],
      away: teamsById[match.awayId],
      mvpPlayer: match.mvpPlayerId ? playersById[match.mvpPlayerId] : null
    });
    notify('Wygenerowano i pobrano grafikę wyniku PNG (1080×1080)!');
  }

  async function handleCastVote(matchId, playerId) {
    try {
      await api('/api/mvp/vote', { method: 'POST', body: { matchId, playerId } });
      await loadBootstrap();
      const p = playersById[playerId];
      notify(`Oddano głos na MVP: ${p ? p.name : ''}!`);
    } catch (err) {
      notify(err.message, true);
      if (err.status === 401) setAuthModalOpen(true);
    }
  }

  function handleLogout() {
    setToken('');
    setUser(null);
    if (tab === 'admin') setTab('start');
    loadBootstrap();
    notify('Wylogowano.');
  }

  if (loading) {
    return (
      <div className="app-shell app-center">
        <div className="loader" aria-hidden="true" />
        <p className="muted">Ładowanie portalu ligi...</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="app-shell app-center" style={{ padding: '2rem' }}>
        <div className="card" style={{ maxWidth: 460, textAlign: 'center' }}>
          <h2>Nie udało się połączyć z serwerem</h2>
          <p className="muted" style={{ marginTop: '0.5rem' }}>
            Serwer ligi jest chwilowo niedostępny. Spróbuj ponownie za moment.
          </p>
          <button className="btn btn-primary" style={{ marginTop: '1rem' }} onClick={() => window.location.reload()}>
            Odśwież stronę
          </button>
        </div>
      </div>
    );
  }

  const {
    league,
    seasons = [],
    activeSeason = null,
    divisions,
    news,
    sponsors = [],
    playoffs = [],
    applications = [],
    mvpVotes,
    userVotes
  } = data;
  const finishedDivMatches = divMatches.filter((m) => m.status === 'finished');
  const scheduledDivMatches = divMatches
    .filter((m) => m.status === 'scheduled')
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  const nextMatch = scheduledDivMatches[0] || finishedDivMatches[finishedDivMatches.length - 1] || null;
  const nextRoundNum = scheduledDivMatches[0]?.round || null;
  const upcomingRoundMatches = nextRoundNum ? scheduledDivMatches.filter((m) => m.round === nextRoundNum) : [];
  const recentMatches = [...finishedDivMatches]
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
    .slice(0, 4);

  const playoffSpots = activeSeason?.playoff_spots ?? league.playoff_spots ?? 4;
  const relegationSpots = activeSeason?.relegation_spots ?? league.relegation_spots ?? 0;
  const activeDivisionName = divisions.find((d) => d.id === activeDivisionId)?.name || '';
  const openVote = (mid) => {
    setSelectedMvpMatchId(mid);
    goToTab('mvp');
  };
  const openAdminMatch = (mid) => {
    setAdminEditMatchId(mid);
    goToTab('admin');
  };

  const totalVotesAll = Object.values(mvpVotes || {}).reduce(
    (sum, mv) => sum + Object.values(mv).reduce((s, c) => s + Number(c || 0), 0),
    0
  );

  // Schedule filtering
  const rounds = [...new Set(divMatches.map((m) => m.round))].sort((a, b) => a - b);
  const filteredScheduleMatches = divMatches.filter((m) => {
    if (selectedRound !== 'all' && String(m.round) !== String(selectedRound)) return false;
    if (
      scheduleTeamFilter !== 'all' &&
      String(m.homeId) !== String(scheduleTeamFilter) &&
      String(m.awayId) !== String(scheduleTeamFilter)
    ) {
      return false;
    }
    if (scheduleStatusFilter !== 'all' && m.status !== scheduleStatusFilter) return false;
    return true;
  });

  const groupedSchedule = {};
  filteredScheduleMatches.forEach((m) => {
    if (!groupedSchedule[m.round]) groupedSchedule[m.round] = [];
    groupedSchedule[m.round].push(m);
  });

  // Players filtering
  const filteredPlayers = rankedPlayers
    .filter((p) => {
      if (playerTeamFilter !== 'all' && String(p.team_id) !== String(playerTeamFilter)) return false;
      if (playerPosFilter !== 'all' && p.position !== playerPosFilter) return false;
      if (playerSearch.trim() && !p.name.toLowerCase().includes(playerSearch.trim().toLowerCase())) return false;
      return true;
    })
    .sort((a, b) => {
      if (playerSort === 'points') return b.points - a.points;
      if (playerSort === 'aces') return b.aces - a.aces;
      if (playerSort === 'blocks') return b.blocks - a.blocks;
      if (playerSort === 'name') return a.name.localeCompare(b.name, 'pl');
      return 0;
    });

  // Modal data
  const activeModalTeam = modalTeamId ? teamsById[modalTeamId] : null;
  const activeModalTeamRankIdx = modalTeamId ? standings.findIndex((r) => r.team.id === modalTeamId) : -1;
  const activeModalPlayer = modalPlayerId ? rankedPlayers.find((p) => p.id === modalPlayerId) || null : null;

  return (
    <div className="app-shell">
      {/* HEADER */}
      <header className="site-header">
        <div className="container header-inner">
          <button className="brand" onClick={() => goToTab('start')}>
            <div className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 36 36" fill="none">
                <circle cx="18" cy="18" r="16" stroke="currentColor" strokeWidth="2.5" />
                <path
                  d="M5.5 11.5C11 15 16 15 22 10.5M4 21C11 19 18 20.5 24 27M18 2C17 9 20 16.5 31 20.5"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div>
              <span className="brand-name">{league.name}</span>
              <span className="brand-season">{league.season}</span>
            </div>
          </button>

          <nav className={`main-nav ${mobileMenuOpen ? 'open' : ''}`}>
            {[
              ['start', 'Wizytówka'],
              ['standings', 'Tabela'],
              ['schedule', 'Kolejki & Wyniki'],
              ['playoffs', 'Play-off'],
              ['mvp', 'Głosowanie MVP'],
              ['teams', 'Drużyny'],
              ['players', 'Zawodnicy']
            ].map(([id, label]) => (
              <button key={id} className={`nav-btn ${tab === id ? 'active' : ''}`} onClick={() => goToTab(id)}>
                {label}
              </button>
            ))}
            <button
              className={`nav-btn nav-btn-accent ${tab === 'admin' ? 'active' : ''}`}
              onClick={() => goToTab('admin')}
            >
              Panel Ligi
            </button>
          </nav>

          <div className="header-actions">
            {user ? (
              <div className="user-chip">
                <span className="user-avatar" aria-hidden="true">
                  {(user.name || '?').trim().charAt(0).toUpperCase()}
                </span>
                <span className="user-name">
                  {user.name}
                  {user.role === 'admin' && <span className="user-role">Organizator</span>}
                </span>
                <button className="link-btn" style={{ fontSize: '0.76rem' }} onClick={handleLogout}>
                  Wyloguj
                </button>
              </div>
            ) : (
              <button className="btn btn-ghost btn-sm" onClick={() => setAuthModalOpen(true)}>
                Zaloguj
              </button>
            )}

            <button
              className="icon-btn"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              title={theme === 'dark' ? 'Jasny motyw' : 'Ciemny motyw'}
              aria-label="Zmień motyw"
            >
              {theme === 'dark' ? (
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
                </svg>
              )}
            </button>

            <button
              className="icon-btn mobile-menu-btn"
              onClick={() => setMobileMenuOpen((o) => !o)}
              aria-label={mobileMenuOpen ? 'Zamknij menu' : 'Otwórz menu'}
              aria-expanded={mobileMenuOpen}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                {mobileMenuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
          </div>
        </div>
      </header>

      {/* DIVISION & SEASON SWITCHER BAR */}
      {divisions.length > 0 && (
        <div className="division-bar">
          <div className="container division-bar-inner">
            <div className="division-tabs">
              <span className="division-label">Rozgrywki:</span>
              {divisions.map((d) => (
                <button
                  key={d.id}
                  className={`pill-btn ${activeDivisionId === d.id ? 'active' : ''}`}
                  onClick={() => {
                    setActiveDivisionId(d.id);
                    setSelectedRound('all');
                    setScheduleTeamFilter('all');
                    setPlayerTeamFilter('all');
                    setSelectedMvpMatchId(null);
                  }}
                >
                  {d.name}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              {seasons.length > 0 && (
                <select
                  className="input-control"
                  style={{ width: 'auto', padding: '0.32rem 0.65rem', fontSize: '0.82rem' }}
                  aria-label="Wybierz sezon"
                  value={activeSeason?.id || ''}
                  onChange={(e) => {
                    const nextId = Number(e.target.value);
                    setSelectedSeasonId(nextId);
                    setSelectedRound('all');
                    loadBootstrap(nextId);
                  }}
                >
                  {seasons.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.status === 'active' ? 'Aktywny' : s.status === 'archived' ? 'Archiwum' : 'Planowany'})
                    </option>
                  ))}
                </select>
              )}
              {activeSeason && (
                <span className="badge badge-muted">
                  {activeSeason.match_format.toUpperCase()} · {activeSeason.rounds_per_pair === 2 ? '2 rundy' : '1 runda'}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MAIN CONTENT */}
      <main className="main-content">
        {/* TAB 1: WIZYTÓWKA */}
        {tab === 'start' && (
          <>
            <div className="hero">
              <div className="hero-court-bg" aria-hidden="true" />
              <div className="container hero-grid">
                <div>
                  <div className="hero-eyebrow">
                    <span className="live-dot" />
                    <span>
                      {league.season} · {activeDivisionName}
                    </span>
                  </div>
                  <h1 className="hero-title">{league.name}</h1>
                  <p className="hero-subtitle">{league.subtitle}</p>
                  <div className="hero-cta">
                    <button className="btn btn-primary" onClick={() => goToTab('schedule')}>
                      Sprawdź terminarz
                    </button>
                    <button className="btn btn-secondary" onClick={() => goToTab('mvp')}>
                      Głosuj na MVP
                    </button>
                    <button className="btn btn-ghost" onClick={() => setApplyModalOpen(true)}>
                      Zgłoś drużynę
                    </button>
                  </div>
                  <div className="hero-stats">
                    <div className="stat-pill">
                      <div className="stat-pill-value">{data.teams.length}</div>
                      <div className="stat-pill-label">Drużyn w lidze</div>
                    </div>
                    <div className="stat-pill">
                      <div className="stat-pill-value">
                        {finishedDivMatches.length}/{divMatches.length}
                      </div>
                      <div className="stat-pill-label">Mecze w dywizji</div>
                    </div>
                    <div className="stat-pill">
                      <div className="stat-pill-value">{data.players.length}</div>
                      <div className="stat-pill-label">Zawodników</div>
                    </div>
                    <div className="stat-pill">
                      <div className="stat-pill-value">{totalVotesAll}</div>
                      <div className="stat-pill-label">Głosów na MVP</div>
                    </div>
                  </div>
                </div>

                <div className="hero-spotlight">
                  {nextMatch ? (
                    <>
                      <div className="spotlight-top">
                        <span className="badge badge-gold">
                          {nextMatch.status === 'finished' ? 'Ostatni hit kolejki' : 'Hit najbliższej kolejki'}
                        </span>
                        <span className="badge badge-accent">
                          Kolejka {nextMatch.round}
                          {nextMatch.status !== 'finished' && relativeDayLabel(nextMatch.date)
                            ? ` · ${relativeDayLabel(nextMatch.date)}`
                            : ''}
                        </span>
                      </div>
                      <div className="spotlight-teams">
                        <div className="spotlight-team" onClick={() => setModalTeamId(nextMatch.homeId)}>
                          <TeamCrest team={teamsById[nextMatch.homeId]} size="xl" />
                          <div className="spotlight-team-name">{teamsById[nextMatch.homeId]?.name}</div>
                        </div>
                        <div className={`spotlight-vs ${nextMatch.status === 'finished' ? 'is-score' : ''}`}>
                          {nextMatch.status === 'finished'
                            ? `${nextMatch.score.home} : ${nextMatch.score.away}`
                            : 'VS'}
                        </div>
                        <div className="spotlight-team" onClick={() => setModalTeamId(nextMatch.awayId)}>
                          <TeamCrest team={teamsById[nextMatch.awayId]} size="xl" />
                          <div className="spotlight-team-name">{teamsById[nextMatch.awayId]?.name}</div>
                        </div>
                      </div>
                      <div className="spotlight-meta">
                        <div>
                          Data i godzina
                          <strong>
                            {formatDatePL(nextMatch.date)} · {nextMatch.time}
                          </strong>
                        </div>
                        <div>
                          Hala / Boisko
                          <strong>{nextMatch.hall}</strong>
                        </div>
                      </div>
                    </>
                  ) : (
                    <p className="muted">Brak zaplanowanych meczów w tej dywizji.</p>
                  )}
                </div>
              </div>
            </div>

            <div className="container section-stack">
              {/* Mini Standings + MVP Leaders */}
              <div className="overview-grid">
                <div className="card">
                  <div className="card-header">
                    <div>
                      <span className="kicker">Klasyfikacja</span>
                      <h2>Czołówka Tabeli</h2>
                    </div>
                    <button className="link-btn" onClick={() => goToTab('standings')}>
                      Pełna tabela &rarr;
                    </button>
                  </div>
                  <div className="table-responsive">
                    <table className="simple-table clickable-rows">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Drużyna</th>
                          <th>M</th>
                          <th>Pkt</th>
                          <th>Sety</th>
                        </tr>
                      </thead>
                      <tbody>
                        {standings.slice(0, 5).map((row, idx) => (
                          <tr
                            key={row.team.id}
                            className={idx < 3 && row.played > 0 ? `top-${idx + 1}` : ''}
                            onClick={() => setModalTeamId(row.team.id)}
                          >
                            <td className="pos-cell">{idx + 1}</td>
                            <td>
                              <div className="team-cell">
                                <TeamCrest team={row.team} size="sm" />
                                <span>{row.team.name}</span>
                              </div>
                            </td>
                            <td>{row.played}</td>
                            <td className="pts-cell">{row.points}</td>
                            <td>
                              {row.setsWon}:{row.setsLost}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="card">
                  <div className="card-header">
                    <div>
                      <span className="kicker">Najlepsi na parkiecie</span>
                      <h2>Liderzy Rankingu MVP</h2>
                    </div>
                    <button className="link-btn" onClick={() => goToTab('mvp')}>
                      Głosuj na MVP &rarr;
                    </button>
                  </div>
                  <div className="mini-mvp-list">
                    {rankedPlayers.slice(0, 4).map((p, idx) => (
                      <div key={p.id} className="mini-mvp-row" onClick={() => setModalPlayerId(p.id)}>
                        <div className="candidate-info">
                          <span className={`badge ${idx === 0 ? 'badge-gold' : 'badge-muted'}`}>#{idx + 1}</span>
                          <TeamCrest team={p.team} size="sm" />
                          <div>
                            <div className="candidate-name">{p.name}</div>
                            <div className="candidate-sub">
                              {p.team?.name} · {p.position}
                            </div>
                          </div>
                        </div>
                        <div className="vote-stats">
                          <div className="vote-pct">{p.mvpAwards} MVP</div>
                          <div className="vote-cnt">{p.fanVotes} gł.</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* News / Announcements */}
              {news.length > 0 && (
                <div className="card">
                  <div className="card-header">
                    <div>
                      <span className="kicker">Komunikaty Biura Ligi</span>
                      <h2>Aktualności</h2>
                    </div>
                  </div>
                  <div className="news-grid">
                    {news.slice(0, 3).map((item) => (
                      <article key={item.id} className="news-card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span className="badge badge-accent">{item.category}</span>
                          <span className="muted" style={{ fontSize: '0.75rem' }}>
                            {item.author_name}
                          </span>
                        </div>
                        <h3>{item.title}</h3>
                        <p className="muted">{item.body}</p>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              {/* Upcoming Round */}
              <div className="card">
                <div className="card-header">
                  <div>
                    <span className="kicker">Nadchodzące spotkania</span>
                    <h2>{nextRoundNum ? `Najbliższa Kolejka — Kolejka ${nextRoundNum}` : 'Nadchodzące mecze'}</h2>
                  </div>
                  <button className="link-btn" onClick={() => goToTab('schedule')}>
                    Wszystkie kolejki &rarr;
                  </button>
                </div>
                <div className="match-grid">
                  {upcomingRoundMatches.length > 0 ? (
                    upcomingRoundMatches.map((m) => (
                      <MatchCard
                        key={m.id}
                        match={m}
                        teamsById={teamsById}
                        playersById={playersById}
                        isAdmin={isAdmin}
                        onOpenTeam={setModalTeamId}
                        onOpenPlayer={setModalPlayerId}
                        onVoteMatch={openVote}
                        onEditMatch={openAdminMatch}
                      />
                    ))
                  ) : (
                    <p className="muted">Wszystkie zaplanowane mecze zostały już rozegrane.</p>
                  )}
                </div>
              </div>

              {/* Recent Matches */}
              <div className="card">
                <div className="card-header">
                  <div>
                    <span className="kicker">Ostatnio rozegrane</span>
                    <h2>Ostatnie Wyniki i MVP</h2>
                  </div>
                  <button className="link-btn" onClick={() => goToTab('schedule')}>
                    Pełny terminarz &rarr;
                  </button>
                </div>
                <div className="match-grid">
                  {recentMatches.length === 0 && <p className="muted">Nie rozegrano jeszcze żadnego meczu w tej dywizji.</p>}
                  {recentMatches.map((m) => (
                    <MatchCard
                      key={m.id}
                      match={m}
                      teamsById={teamsById}
                      playersById={playersById}
                      isAdmin={isAdmin}
                      onOpenTeam={setModalTeamId}
                      onOpenPlayer={setModalPlayerId}
                      onVoteMatch={openVote}
                      onEditMatch={openAdminMatch}
                      onShareMatch={handleShareMatch}
                    />
                  ))}
                </div>
              </div>

              {/* Sponsors Strip */}
              {sponsors.length > 0 && (
                <div className="card">
                  <div className="card-header">
                    <div>
                      <span className="kicker">Wspierają rozgrywki</span>
                      <h2>Sponsorzy i Partnerzy Ligi</h2>
                    </div>
                  </div>
                  <div className="info-banner-grid">
                    {sponsors.map((sp) => (
                      <a
                        key={sp.id}
                        href={sp.website || '#'}
                        target={sp.website ? '_blank' : undefined}
                        rel={sp.website ? 'noopener noreferrer' : undefined}
                        className="sponsor-card"
                        style={{ '--sponsor': sp.color || 'var(--primary)' }}
                      >
                        <span className="sponsor-mark" aria-hidden="true">
                          {sp.name.trim().charAt(0).toUpperCase()}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div className="candidate-name">{sp.name}</div>
                          <div className="candidate-sub">{sp.tier}</div>
                        </div>
                        {sp.website && <span className="sponsor-link" aria-hidden="true">↗</span>}
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* League Showcase Info */}
              <div className="info-banner-grid">
                <div className="card">
                  <span className="kicker">Regulamin sezonu: {activeSeason?.name || league.season}</span>
                  <h3>{FORMAT_LABELS[activeSeason?.match_format || 'bo5']}</h3>
                  <ul className="rules-list">
                    <li>
                      <strong>Punktacja:</strong> {SCORING_LABELS[activeSeason?.scoring_mode || 'fivb']}
                    </li>
                    <li>
                      <strong>System:</strong>{' '}
                      {activeSeason?.rounds_per_pair === 2 ? 'Mecz i rewanż (2 rundy)' : 'Każdy z każdym (1 runda)'}
                    </li>
                    <li>
                      <strong>Faza Play-off:</strong>{' '}
                      {(activeSeason?.playoff_spots ?? league.playoff_spots) > 0
                        ? `Top ${activeSeason?.playoff_spots ?? league.playoff_spots} z tabeli`
                        : 'Brak (decyduje tabela)'}
                    </li>
                  </ul>
                </div>
                <div className="card">
                  <span className="kicker">Obiekty i terminy</span>
                  <h3>Gdzie gramy?</h3>
                  <p className="muted" style={{ marginTop: '0.4rem' }}>
                    {league.city}
                  </p>
                  <p className="muted" style={{ marginTop: '0.4rem' }}>
                    Mecze rozgrywane są w weekendy (sobota i niedziela). Wstęp dla kibiców jest bezpłatny.
                  </p>
                </div>
                <div className="card">
                  <span className="kicker">Kontakt i zgłoszenia</span>
                  <h3>Biuro Ligi</h3>
                  {league.contact_email && (
                    <p style={{ marginTop: '0.4rem', fontSize: '0.92rem' }}>
                      <strong>E-mail:</strong> <a className="text-link" href={`mailto:${league.contact_email}`}>{league.contact_email}</a>
                    </p>
                  )}
                  {league.contact_phone && (
                    <p style={{ marginTop: '0.25rem', fontSize: '0.92rem' }}>
                      <strong>Telefon:</strong>{' '}
                      <a className="text-link" href={`tel:${league.contact_phone.replace(/\s+/g, '')}`}>{league.contact_phone}</a>
                    </p>
                  )}
                  <p className="muted" style={{ marginTop: '0.4rem' }}>
                    Zgłoszenia drużyn, transfery i pytania o terminarz.
                  </p>
                </div>
              </div>
            </div>
          </>
        )}

        {/* TAB 2: TABELA */}
        {tab === 'standings' && (
          <div className="container section-stack">
            <div className="page-head">
              <div>
                <span className="kicker">Klasyfikacja ogólna</span>
                <h1>Tabela Ligowa — {activeDivisionName}</h1>
                <p className="muted">
                  Tabela przelicza się automatycznie na serwerze po każdym zapisanym wyniku meczu.
                </p>
              </div>
              <div className="form-actions">
                <button
                  className="btn btn-secondary"
                  onClick={() => {
                    downloadStandingsGraphic({
                      league,
                      divisionName: activeDivisionName,
                      standings
                    });
                    notify('Pobrano grafikę tabeli PNG (1080×1080)!');
                  }}
                >
                  Grafika IG (PNG)
                </button>
                <button
                  className="btn btn-ghost"
                  onClick={() => {
                    downloadStandingsCsv(activeDivisionName, standings);
                    notify('Wyeksportowano tabelę do pliku CSV.');
                  }}
                >
                  Eksport CSV
                </button>
                {isAdmin && (
                  <button className="btn btn-primary" onClick={() => goToTab('admin')}>
                    + Wpisz wynik meczu
                  </button>
                )}
              </div>
            </div>

            <div className="card table-card">
              <div className="table-responsive">
                <table className="standings-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Drużyna</th>
                      <th>M</th>
                      <th>Pkt</th>
                      <th>Z</th>
                      <th>P</th>
                      <th>Sety</th>
                      <th>Ratio</th>
                      <th>Małe pkt</th>
                      <th>Forma</th>
                    </tr>
                  </thead>
                  <tbody>
                    {standings.map((row, idx) => {
                      const pos = idx + 1;
                      const isPlayoff = pos <= playoffSpots;
                      const isRelegation = relegationSpots > 0 && pos > standings.length - relegationSpots && standings.length > 4;
                      const ratio =
                        row.setsLost === 0 ? (row.setsWon > 0 ? 'MAX' : '0.00') : (row.setsWon / row.setsLost).toFixed(2);
                      return (
                        <tr
                          key={row.team.id}
                          className={pos <= 3 && row.played > 0 ? `top-${pos}` : ''}
                          onClick={() => setModalTeamId(row.team.id)}
                        >
                          <td className="pos-cell">
                            {isPlayoff && <span className="zone-bar zone-playoff" />}
                            {!isPlayoff && isRelegation && <span className="zone-bar zone-relegation" />}
                            {pos}
                          </td>
                          <td>
                            <div className="team-cell">
                              <TeamCrest team={row.team} />
                              <span>{row.team.name}</span>
                            </div>
                          </td>
                          <td>{row.played}</td>
                          <td className="pts-cell">{row.points}</td>
                          <td>{row.wins}</td>
                          <td>{row.losses}</td>
                          <td>
                            {row.setsWon}:{row.setsLost}
                          </td>
                          <td>{ratio}</td>
                          <td>
                            {row.ptsWon}:{row.ptsLost}
                          </td>
                          <td>
                            <div className="form-pills">
                              {row.form.slice(-5).map((f, i) => (
                                <span key={i} className={`form-pill ${f === 'W' ? 'form-w' : 'form-l'}`}>
                                  {f === 'W' ? 'Z' : 'P'}
                                </span>
                              ))}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="table-legend">
                {playoffSpots > 0 && (
                  <span className="legend-item">
                    <span className="zone-dot zone-playoff" /> Strefa Play-off (Top {playoffSpots})
                  </span>
                )}
                {relegationSpots > 0 && (
                  <span className="legend-item">
                    <span className="zone-dot zone-relegation" /> Strefa spadkowa / baraże
                  </span>
                )}
                <span className="legend-tip">Kliknij dowolną drużynę, aby zobaczyć jej skład i mecze.</span>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: KOLEJKI & WYNIKI */}
        {tab === 'schedule' && (
          <div className="container section-stack">
            <div className="page-head">
              <div>
                <span className="kicker">Terminarz rozgrywek</span>
                <h1>Kolejki, Godziny i Wyniki</h1>
                <p className="muted">Sprawdź godziny spotkań, hale, wyniki set po secie oraz nagrodzonych MVP.</p>
              </div>
              {isAdmin && (
                <button className="btn btn-primary" onClick={() => goToTab('admin')}>
                  + Dodaj mecz / Wpisz wynik
                </button>
              )}
            </div>

            <div className="filter-bar card">
              <div className="round-pills">
                <button
                  className={`pill-btn ${selectedRound === 'all' ? 'active' : ''}`}
                  onClick={() => setSelectedRound('all')}
                >
                  Wszystkie kolejki
                </button>
                {rounds.map((r) => (
                  <button
                    key={r}
                    className={`pill-btn ${String(selectedRound) === String(r) ? 'active' : ''}`}
                    onClick={() => setSelectedRound(String(r))}
                  >
                    Kolejka {r}
                  </button>
                ))}
              </div>
              <div className="filter-controls">
                <select
                  className="input-control"
                  value={scheduleTeamFilter}
                  onChange={(e) => setScheduleTeamFilter(e.target.value)}
                >
                  <option value="all">Wszystkie drużyny</option>
                  {divTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <select
                  className="input-control"
                  value={scheduleStatusFilter}
                  onChange={(e) => setScheduleStatusFilter(e.target.value)}
                >
                  <option value="all">Wszystkie mecze</option>
                  <option value="scheduled">Nadchodzące</option>
                  <option value="finished">Rozegrane</option>
                </select>
              </div>
            </div>

            {Object.keys(groupedSchedule).length === 0 ? (
              <div className="card">
                <p className="muted">Brak meczów spełniających wybrane kryteria.</p>
              </div>
            ) : (
              Object.keys(groupedSchedule)
                .map(Number)
                .sort((a, b) => a - b)
                .map((r) => {
                  const list = groupedSchedule[r];
                  const doneCount = list.filter((m) => m.status === 'finished').length;
                  return (
                    <div className="card" key={r}>
                      <div className="card-header" style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.6rem' }}>
                        <h2>Kolejka {r}</h2>
                        <span className={`badge ${doneCount === list.length ? 'badge-win' : 'badge-accent'}`}>
                          {doneCount === list.length ? 'Zakończona' : `${doneCount}/${list.length} rozegranych`}
                        </span>
                      </div>
                      <div className="match-grid">
                        {list.map((m) => (
                          <MatchCard
                            key={m.id}
                            match={m}
                            teamsById={teamsById}
                            playersById={playersById}
                            isAdmin={isAdmin}
                            onOpenTeam={setModalTeamId}
                            onOpenPlayer={setModalPlayerId}
                            onVoteMatch={openVote}
                            onEditMatch={openAdminMatch}
                            onShareMatch={handleShareMatch}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        )}

        {/* TAB 3.5: PLAY-OFF */}
        {tab === 'playoffs' && (
          <PlayoffPage
            seasonId={activeSeason?.id}
            divisionId={activeDivisionId}
            divisionName={activeDivisionName}
            playoffs={playoffs}
            teamsById={teamsById}
            isAdmin={isAdmin}
            onRefresh={() => loadBootstrap(activeSeason?.id)}
            notify={notify}
          />
        )}

        {/* TAB 4: MVP */}
        {tab === 'mvp' && (
          <MvpPage
            matches={divMatches}
            players={divPlayers}
            teamsById={teamsById}
            playersById={playersById}
            mvpVotes={mvpVotes}
            userVotes={userVotes}
            rankedPlayers={rankedPlayers}
            selectedMatchId={selectedMvpMatchId}
            onSelectMatch={setSelectedMvpMatchId}
            onCastVote={handleCastVote}
            onOpenPlayer={setModalPlayerId}
          />
        )}

        {/* TAB 5: DRUŻYNY */}
        {tab === 'teams' && (
          <div className="container section-stack">
            <div className="page-head">
              <div>
                <span className="kicker">Uczestnicy rozgrywek</span>
                <h1>Drużyny — {activeDivisionName}</h1>
                <p className="muted">Kliknij kartę drużyny, aby zobaczyć pełny skład, bilans i terminarz.</p>
              </div>
              <div className="form-actions">
                <button className="btn btn-secondary" onClick={() => setApplyModalOpen(true)}>
                  Zgłoś nową drużynę
                </button>
                {isAdmin && (
                  <button className="btn btn-primary" onClick={() => goToTab('admin')}>
                    + Dodaj drużynę (Admin)
                  </button>
                )}
              </div>
            </div>

            <div className="teams-grid">
              {divTeams.map((t) => {
                const idx = standings.findIndex((r) => r.team.id === t.id);
                const st = standings[idx];
                const rosterCount = divPlayers.filter((p) => p.team_id === t.id).length;
                return (
                  <article key={t.id} className="team-card" onClick={() => setModalTeamId(t.id)}>
                    <div className="team-card-head">
                      <TeamCrest team={t} size="lg" />
                      <div>
                        <h3>{t.name}</h3>
                        <div className="muted" style={{ fontSize: '0.82rem' }}>
                          Trener: {t.coach || '—'}
                        </div>
                      </div>
                    </div>
                    <div className="team-card-stats">
                      <div>
                        <div className="team-stat-val">#{idx >= 0 ? idx + 1 : '-'}</div>
                        <div className="team-stat-lbl">Miejsce</div>
                      </div>
                      <div>
                        <div className="team-stat-val">{st?.points ?? 0}</div>
                        <div className="team-stat-lbl">Punktów</div>
                      </div>
                      <div>
                        <div className="team-stat-val">
                          {st?.wins ?? 0}-{st?.losses ?? 0}
                        </div>
                        <div className="team-stat-lbl">Bilans Z-P</div>
                      </div>
                    </div>
                    <div className="muted" style={{ fontSize: '0.82rem' }}>
                      <div>
                        <strong>Hala:</strong> {t.hall || '—'}
                      </div>
                      <div>
                        <strong>Skład:</strong> {rosterCount} zawodników
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 6: ZAWODNICY */}
        {tab === 'players' && (
          <div className="container section-stack">
            <div className="page-head">
              <div>
                <span className="kicker">Baza graczy</span>
                <h1>Zawodnicy i Statystyki</h1>
                <p className="muted">Wyszukaj zawodnika po nazwisku, filtruj po drużynie lub pozycji na boisku.</p>
              </div>
              {isAdmin && (
                <button className="btn btn-primary" onClick={() => goToTab('admin')}>
                  + Dodaj zawodnika
                </button>
              )}
            </div>

            <div className="filter-bar card">
              <input
                type="search"
                className="input-control search-input"
                placeholder="Szukaj zawodnika (np. Wiśniewski)..."
                value={playerSearch}
                onChange={(e) => setPlayerSearch(e.target.value)}
              />
              <div className="filter-controls">
                <select
                  className="input-control"
                  value={playerTeamFilter}
                  onChange={(e) => setPlayerTeamFilter(e.target.value)}
                >
                  <option value="all">Wszystkie drużyny</option>
                  {divTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <select
                  className="input-control"
                  value={playerPosFilter}
                  onChange={(e) => setPlayerPosFilter(e.target.value)}
                >
                  <option value="all">Wszystkie pozycje</option>
                  <option value="Atakujący">Atakujący</option>
                  <option value="Przyjmujący">Przyjmujący</option>
                  <option value="Środkowy">Środkowy</option>
                  <option value="Rozgrywający">Rozgrywający</option>
                  <option value="Libero">Libero</option>
                </select>
                <select
                  className="input-control"
                  value={playerSort}
                  onChange={(e) => setPlayerSort(e.target.value)}
                >
                  <option value="mvp">Sortuj: MVP & Głosy</option>
                  <option value="points">Sortuj: Punkty</option>
                  <option value="aces">Sortuj: Asy serwisowe</option>
                  <option value="blocks">Sortuj: Bloki</option>
                  <option value="name">Sortuj: Alfabetycznie</option>
                </select>
              </div>
            </div>

            <div className="card table-card">
              <div className="table-responsive">
                <table className="simple-table clickable-rows">
                  <thead>
                    <tr>
                      <th>Nr</th>
                      <th>Zawodnik</th>
                      <th>Drużyna</th>
                      <th>Pozycja</th>
                      <th>Wzrost</th>
                      <th>Pkt</th>
                      <th>Asy</th>
                      <th>Bloki</th>
                      <th>MVP</th>
                      <th>Głosy</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPlayers.map((p) => (
                      <tr key={p.id} onClick={() => setModalPlayerId(p.id)}>
                        <td>
                          <strong>#{p.number}</strong>
                        </td>
                        <td>
                          <strong>{p.name}</strong>
                        </td>
                        <td>
                          <div className="team-cell">
                            <TeamCrest team={p.team} size="sm" />
                            <span>{p.team?.name}</span>
                          </div>
                        </td>
                        <td>
                          <span className="badge badge-muted">{p.position}</span>
                        </td>
                        <td>{p.height} cm</td>
                        <td>
                          <strong>{p.points}</strong>
                        </td>
                        <td>{p.aces}</td>
                        <td>{p.blocks}</td>
                        <td>{p.mvpAwards > 0 ? <span className="badge badge-gold">★ {p.mvpAwards}</span> : '0'}</td>
                        <td>{p.fanVotes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 7: PANEL ORGANIZATORA */}
        {tab === 'admin' && isAdmin && (
          <AdminPage
            league={league}
            seasons={seasons}
            activeSeason={activeSeason}
            divisions={divisions}
            activeDivisionId={activeDivisionId}
            teams={data.teams}
            players={data.players}
            matches={data.matches}
            news={news}
            sponsors={sponsors}
            applications={applications}
            teamsById={teamsById}
            initialMatchId={adminEditMatchId}
            onSelectSeason={(sid) => {
              setSelectedSeasonId(sid);
              loadBootstrap(sid);
            }}
            onRefresh={(sid) => loadBootstrap(sid ?? activeSeason?.id)}
            notify={notify}
          />
        )}
      </main>

      {/* FOOTER */}
      <footer className="site-footer">
        <div className="container footer-inner">
          <div>
            <div className="footer-brand">{league.name}</div>
            <div className="muted">
              {league.season}
              {league.city ? ` · ${league.city}` : ''}
            </div>
          </div>
          <nav className="footer-links" aria-label="Stopka">
            <button className="link-btn" onClick={() => goToTab('standings')}>Tabela</button>
            <button className="link-btn" onClick={() => goToTab('schedule')}>Terminarz</button>
            <button className="link-btn" onClick={() => goToTab('mvp')}>MVP</button>
            <button className="link-btn" onClick={() => setApplyModalOpen(true)}>Zgłoś drużynę</button>
            {league.contact_email && (
              <a className="link-btn" href={`mailto:${league.contact_email}`}>Kontakt</a>
            )}
          </nav>
          <div className="muted footer-copy">© {new Date().getFullYear()} {league.name}</div>
        </div>
      </footer>

      {/* MODALS */}
      {activeModalTeam && (
        <TeamModal
          team={activeModalTeam}
          standingsRow={activeModalTeamRankIdx >= 0 ? standings[activeModalTeamRankIdx] : null}
          rank={activeModalTeamRankIdx >= 0 ? activeModalTeamRankIdx + 1 : null}
          roster={data.players.filter((p) => p.team_id === activeModalTeam.id)}
          matches={data.matches.filter((m) => m.homeId === activeModalTeam.id || m.awayId === activeModalTeam.id)}
          teamsById={teamsById}
          onClose={() => setModalTeamId(null)}
          onOpenPlayer={(pid) => {
            setModalTeamId(null);
            setModalPlayerId(pid);
          }}
        />
      )}

      {activeModalPlayer && (
        <PlayerModal
          player={activeModalPlayer}
          onClose={() => setModalPlayerId(null)}
          onOpenTeam={(tid) => {
            setModalPlayerId(null);
            setModalTeamId(tid);
          }}
        />
      )}

      {authModalOpen && (
        <AuthModal
          isProd={isProd}
          onClose={() => setAuthModalOpen(false)}
          onAuthSuccess={(u) => {
            setUser(u);
            loadBootstrap();
          }}
          notify={notify}
        />
      )}

      {applyModalOpen && (
        <ApplyTeamModal
          divisions={divisions}
          activeDivisionId={activeDivisionId}
          onClose={() => setApplyModalOpen(false)}
          notify={notify}
        />
      )}

      {/* TOASTS */}
      <div className="toast-container" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.isError ? 'toast-error' : ''}`}>
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}
