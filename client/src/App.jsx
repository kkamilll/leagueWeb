import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, formatDatePL, IS_DEMO, relativeDayLabel, setToken } from './api';
import TeamCrest from './components/TeamCrest';
import MatchCard from './components/MatchCard';
import { AccountModal, ApplyTeamModal, AuthModal, PlayerModal, TeamModal } from './components/Modals';
import MvpPage from './pages/MvpPage';
import PlayoffPage from './pages/PlayoffPage';
import AdminPage from './pages/AdminPage';
import { downloadMatchGraphic, downloadStandingsCsv, downloadStandingsGraphic } from './utils/shareCard';
import { inkFor, pressable, todayLocal } from './utils/ui';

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

// Tab id -> address, e.g. #/tabela. The hash works on any static hosting.
const TAB_PATHS = {
  start: '',
  standings: 'tabela',
  schedule: 'terminarz',
  playoffs: 'play-off',
  mvp: 'mvp',
  teams: 'druzyny',
  players: 'zawodnicy',
  admin: 'panel'
};

function tabFromHash() {
  const path = window.location.hash.replace(/^#\/?/, '');
  return Object.keys(TAB_PATHS).find((id) => TAB_PATHS[id] === path) || 'start';
}

export default function App() {
  const [data, setData] = useState(null);
  const [user, setUser] = useState(null);
  const [isProd, setIsProd] = useState(false);
  const [loading, setLoading] = useState(true);

  const [tab, setTabState] = useState(tabFromHash);
  const setTab = useCallback((next) => {
    setTabState(next);
    if (tabFromHash() !== next) window.location.hash = `/${TAB_PATHS[next]}`;
  }, []);
  const [selectedSeasonId, setSelectedSeasonId] = useState(null);
  const [activeDivisionId, setActiveDivisionId] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme);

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
  const [adminSection, setAdminSection] = useState('overview');

  // Modals & Toast
  const [modalTeamId, setModalTeamId] = useState(null);
  const [modalPlayerId, setModalPlayerId] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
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

  // Back/forward buttons and links to a tab
  useEffect(() => {
    const onHashChange = () => setTabState(tabFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // The panel address opened without organiser rights
  useEffect(() => {
    if (!loading && tab === 'admin' && user?.role !== 'admin') {
      setTab('start');
      setAuthModalOpen(true);
    }
  }, [loading, tab, user, setTab]);

  // Apply theme & dynamic brand colors from DB
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!data?.league) return;
    document.title = `${data.league.name} | liga siatkarska`;
    if (data.league.primary_color) {
      document.documentElement.style.setProperty('--primary', data.league.primary_color);
      document.documentElement.style.setProperty('--primary-ink', inkFor(data.league.primary_color));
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
    () =>
      data?.standingsByDivision && activeDivisionId
        ? (data.standingsByDivision[activeDivisionId] || []).map((r) => ({
            ...r,
            team: teamsById[r.team.id] || r.team
          }))
        : [],
    [data?.standingsByDivision, activeDivisionId, teamsById]
  );
  const divAdjustments = (data?.adjustments || []).filter((a) => standings.some((r) => r.team.id === a.team_id));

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
  // League data with the rules and name of the season being viewed
  const seasonLeague = {
    ...data?.league,
    season: data?.activeSeason?.name,
    playoff_spots: data?.activeSeason?.playoff_spots
  };

  function goToTab(nextTab) {
    setMobileMenuOpen(false);
    if (nextTab === 'admin' && !isAdmin) {
      setAuthModalOpen(true);
      return;
    }
    setTab(nextTab);
    window.scrollTo(0, 0);
  }

  function openAdmin(section, matchId = null) {
    setAdminSection(section);
    setAdminEditMatchId(matchId);
    goToTab('admin');
  }

  function changeSeason(seasonId) {
    setSelectedRound('all');
    setSelectedMvpMatchId(null);
    return loadBootstrap(seasonId).catch((err) => notify(err.message, true));
  }

  async function exportFile(action, message) {
    try {
      await action();
      notify(message);
    } catch {
      notify('Nie udało się przygotować pliku.', true);
    }
  }

  function handleShareMatch(match) {
    exportFile(
      () =>
        downloadMatchGraphic({
          league: seasonLeague,
          match,
          home: teamsById[match.homeId],
          away: teamsById[match.awayId],
          mvpPlayer: match.mvpPlayerId ? playersById[match.mvpPlayerId] : null
        }),
      'Pobrano grafikę wyniku.'
    );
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

  function signOut(message) {
    setToken('');
    setUser(null);
    if (tab === 'admin') setTab('start');
    loadBootstrap().catch((err) => notify(err.message, true));
    notify(message);
  }

  if (loading) {
    return (
      <div className="app-shell app-center">
        <div className="loader" aria-hidden="true" />
        <p className="muted">Ładowanie ligi...</p>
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

  const byDate = (a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
  // Past matches without a result are not "upcoming"
  const today = todayLocal();
  const upcomingMatches = scheduledDivMatches.filter((m) => m.date >= today);
  const nextMatch = upcomingMatches[0] || [...finishedDivMatches].sort(byDate).pop() || null;
  const nextRoundNum = upcomingMatches[0]?.round || null;
  const upcomingRoundMatches = upcomingMatches.filter((m) => m.round === nextRoundNum);
  const recentMatches = [...finishedDivMatches]
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
    .slice(0, 4);

  const playoffSpots = activeSeason?.playoff_spots ?? league.playoff_spots ?? 4;
  const relegationSpots = activeSeason?.relegation_spots ?? league.relegation_spots ?? 0;
  const showRelegation = relegationSpots > 0 && standings.length > playoffSpots + relegationSpots;
  const activeDivisionName = divisions.find((d) => d.id === activeDivisionId)?.name || '';
  const openVote = (mid) => {
    setSelectedMvpMatchId(mid);
    goToTab('mvp');
  };
  const openAdminMatch = (mid) => openAdmin('results', mid);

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
      {IS_DEMO && (
        <div className="demo-bar">
          <span>Wersja demo. Zmiany zapisują się tylko w tej przeglądarce.</span>
          <button className="link-btn" onClick={() => import('./demo').then((demo) => demo.resetDemo())}>
            Przywróć dane
          </button>
        </div>
      )}

      {/* HEADER */}
      <header className="site-header">
        <div className="container header-inner">
          <button className="brand" onClick={() => goToTab('start')}>
            {league.logo ? (
              <img className="brand-logo" src={league.logo} alt="" />
            ) : (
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
            )}
            <div>
              <span className="brand-name">{league.name}</span>
              <span className="brand-season">{activeSeason?.name || league.season}</span>
            </div>
          </button>

          <nav className={`main-nav ${mobileMenuOpen ? 'open' : ''}`}>
            {[
              ['start', 'Start'],
              ['standings', 'Tabela'],
              ['schedule', 'Terminarz'],
              ['playoffs', 'Play-off'],
              ['mvp', 'MVP'],
              ['teams', 'Drużyny'],
              ['players', 'Zawodnicy']
            ].map(([id, label]) => (
              <button
                key={id}
                aria-current={tab === id ? 'page' : undefined}
                className={`nav-btn ${tab === id ? 'active' : ''}`}
                onClick={() => goToTab(id)}
              >
                {label}
              </button>
            ))}
            {(!user || isAdmin) && (
              <button
                className={`nav-btn nav-btn-accent ${tab === 'admin' ? 'active' : ''}`}
                onClick={() => openAdmin('overview')}
              >
                Panel
              </button>
            )}
          </nav>

          <div className="header-actions">
            {user ? (
              <button
                className="user-chip"
                onClick={() => setAccountModalOpen(true)}
                aria-label={`Twoje konto: ${user.name}`}
              >
                <span className="user-avatar" aria-hidden="true">
                  {(user.name || '?').trim().charAt(0).toUpperCase()}
                </span>
                <span className="user-name">{user.name}</span>
              </button>
            ) : (
              <button className="btn btn-ghost btn-sm" onClick={() => setAuthModalOpen(true)}>
                Zaloguj
              </button>
            )}

            <button
              className="icon-btn"
              onClick={() => {
                const next = theme === 'dark' ? 'light' : 'dark';
                localStorage.setItem('vpl_theme', next);
                setTheme(next);
              }}
              title={theme === 'dark' ? 'Jasny motyw' : 'Ciemny motyw'}
              aria-label="Zmień motyw"
            >
              {theme === 'dark' ? (
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                </svg>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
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
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              >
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
                    changeSeason(nextId);
                  }}
                >
                  {seasons.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.status === 'active' ? 'Aktywny' : s.status === 'archived' ? 'Archiwum' : 'Planowany'}
                      )
                    </option>
                  ))}
                </select>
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
              <div className="container hero-grid">
                <div>
                  <h1 className="hero-title">{league.name}</h1>
                  <p className="hero-subtitle">{league.subtitle}</p>
                  <div className="hero-cta">
                    <button className="btn btn-primary" onClick={() => goToTab('schedule')}>
                      Zobacz terminarz
                    </button>
                    <button className="btn btn-ghost" onClick={() => setApplyModalOpen(true)}>
                      Zgłoś drużynę
                    </button>
                  </div>
                </div>

                {nextMatch && (
                  <section
                    className="next-match"
                    aria-label={nextMatch.status === 'finished' ? 'Ostatni mecz' : 'Najbliższy mecz'}
                  >
                    <div className="next-match-head">
                      <strong>{nextMatch.status === 'finished' ? 'Ostatni mecz' : 'Najbliższy mecz'}</strong>
                      <span>
                        Kolejka {nextMatch.round}
                        {nextMatch.status !== 'finished' && ` · ${relativeDayLabel(nextMatch.date)}`}
                      </span>
                    </div>
                    <div className="next-match-teams">
                      <button className="next-match-team" onClick={() => setModalTeamId(nextMatch.homeId)}>
                        <TeamCrest team={teamsById[nextMatch.homeId]} size="xl" />
                        <span>{teamsById[nextMatch.homeId]?.name}</span>
                      </button>
                      <span className="next-match-score">
                        {nextMatch.status === 'finished'
                          ? `${nextMatch.score.home}:${nextMatch.score.away}`
                          : nextMatch.time}
                      </span>
                      <button className="next-match-team" onClick={() => setModalTeamId(nextMatch.awayId)}>
                        <TeamCrest team={teamsById[nextMatch.awayId]} size="xl" />
                        <span>{teamsById[nextMatch.awayId]?.name}</span>
                      </button>
                    </div>
                    <div className="next-match-meta">
                      <span>{formatDatePL(nextMatch.date)}</span>
                      <span>{nextMatch.hall}</span>
                    </div>
                  </section>
                )}
              </div>
            </div>

            <div className="container section-stack">
              {/* Upcoming Round */}
              <div className="card">
                <div className="card-header">
                  <div>
                    <h2>{nextRoundNum ? `Kolejka ${nextRoundNum}` : 'Nadchodzące mecze'}</h2>
                  </div>
                  <button className="link-btn" onClick={() => goToTab('schedule')}>
                    Wszystkie kolejki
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
                    <p className="muted">Nie ma zaplanowanych meczów.</p>
                  )}
                </div>
              </div>

              {/* Mini Standings + MVP Leaders */}
              <div className="overview-grid">
                <div className="card">
                  <div className="card-header">
                    <div>
                      <h2>Czołówka tabeli</h2>
                    </div>
                    <button className="link-btn" onClick={() => goToTab('standings')}>
                      Pełna tabela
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
                            {...pressable(() => setModalTeamId(row.team.id))}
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
                      <h2>Ranking MVP</h2>
                    </div>
                    <button className="link-btn" onClick={() => goToTab('mvp')}>
                      Głosuj na MVP
                    </button>
                  </div>
                  <div className="mini-mvp-list">
                    {rankedPlayers.slice(0, 4).map((p, idx) => (
                      <div key={p.id} className="mini-mvp-row" {...pressable(() => setModalPlayerId(p.id))}>
                        <div className="candidate-info">
                          <span className={`badge ${idx === 0 ? 'badge-gold' : 'badge-muted'}`}>#{idx + 1}</span>
                          <TeamCrest team={p.team} size="sm" />
                          <div>
                            <div className="candidate-name">{p.name}</div>
                            <div className="candidate-sub">
                              {[p.team?.name, p.position].filter(Boolean).join(' · ')}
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

              {/* Recent Matches */}
              <div className="card">
                <div className="card-header">
                  <div>
                    <h2>Ostatnie wyniki</h2>
                  </div>
                  <button className="link-btn" onClick={() => goToTab('schedule')}>
                    Pełny terminarz
                  </button>
                </div>
                <div className="match-grid">
                  {recentMatches.length === 0 && (
                    <p className="muted">Nie rozegrano jeszcze żadnego meczu w tej dywizji.</p>
                  )}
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

              {/* News / Announcements */}
              {news.length > 0 && (
                <div className="card">
                  <div className="card-header">
                    <div>
                      <h2>Aktualności</h2>
                    </div>
                  </div>
                  <div className="news-grid">
                    {news.slice(0, 3).map((item) => (
                      <article key={item.id} className="news-card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span className="badge badge-accent">{item.category}</span>
                          <span className="muted" style={{ fontSize: '0.75rem' }}>
                            {formatDatePL(item.created_at.slice(0, 10))}
                          </span>
                        </div>
                        <h3>{item.title}</h3>
                        <p className="muted">{item.body}</p>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              {/* Sponsors Strip */}
              {sponsors.length > 0 && (
                <div className="card">
                  <div className="card-header">
                    <div>
                      <h2>Sponsorzy i partnerzy</h2>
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
                        {sp.website && (
                          <span className="sponsor-link" aria-hidden="true">
                            ↗
                          </span>
                        )}
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {league.rules && (
                <details className="card fold">
                  <summary>Regulamin ligi</summary>
                  <div className="rules-text">{league.rules}</div>
                </details>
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
                  <h3>Gdzie gramy?</h3>
                  <p className="muted" style={{ marginTop: '0.4rem' }}>
                    {league.city ||
                      [...new Set(divTeams.map((t) => t.hall).filter(Boolean))].join(', ') ||
                      'Hale podamy wkrótce.'}
                  </p>
                </div>
                <div className="card">
                  <h3>Biuro ligi</h3>
                  {league.contact_email && (
                    <p style={{ marginTop: '0.4rem', fontSize: '0.92rem' }}>
                      <strong>E-mail:</strong>{' '}
                      <a className="text-link" href={`mailto:${league.contact_email}`}>
                        {league.contact_email}
                      </a>
                    </p>
                  )}
                  {league.contact_phone && (
                    <p style={{ marginTop: '0.25rem', fontSize: '0.92rem' }}>
                      <strong>Telefon:</strong>{' '}
                      <a className="text-link" href={`tel:${league.contact_phone.replace(/\s+/g, '')}`}>
                        {league.contact_phone}
                      </a>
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
                <h1>Tabela</h1>
              </div>
              <div className="form-actions">
                <button
                  className="btn btn-secondary"
                  onClick={() => {
                    exportFile(
                      () =>
                        downloadStandingsGraphic({
                          league: seasonLeague,
                          divisionName: activeDivisionName,
                          standings
                        }),
                      'Pobrano grafikę tabeli.'
                    );
                  }}
                >
                  Pobierz grafikę
                </button>
                <button
                  className="btn btn-ghost"
                  onClick={() => {
                    downloadStandingsCsv(activeDivisionName, standings);
                    notify('Pobrano plik CSV.');
                  }}
                >
                  Eksport CSV
                </button>
                {isAdmin && (
                  <button className="btn btn-primary" onClick={() => openAdmin('results')}>
                    Wpisz wynik meczu
                  </button>
                )}
              </div>
            </div>

            {standings.length === 0 && <p className="muted">Tabela pojawi się po dodaniu drużyn.</p>}
            <div className="card table-card" hidden={standings.length === 0}>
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
                      <th title="Stosunek setów">Stosunek</th>
                      <th>Małe punkty</th>
                      <th>Forma</th>
                    </tr>
                  </thead>
                  <tbody>
                    {standings.map((row, idx) => {
                      const pos = idx + 1;
                      const isPlayoff = pos <= playoffSpots;
                      const isRelegation = showRelegation && pos > standings.length - relegationSpots;
                      const ratio =
                        row.setsLost === 0
                          ? row.setsWon > 0
                            ? 'max'
                            : '0.00'
                          : (row.setsWon / row.setsLost).toFixed(2);
                      return (
                        <tr
                          key={row.team.id}
                          className={pos <= 3 && row.played > 0 ? `top-${pos}` : ''}
                          {...pressable(() => setModalTeamId(row.team.id))}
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
                          <td className="pts-cell">
                            {row.points}
                            {row.adjustment !== 0 && <sup>*</sup>}
                          </td>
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
                    <span className="zone-dot zone-playoff" /> Play-off
                  </span>
                )}
                {showRelegation && (
                  <span className="legend-item">
                    <span className="zone-dot zone-relegation" /> Strefa spadkowa
                  </span>
                )}
                <span className="legend-tip">Kliknij drużynę, aby zobaczyć skład i mecze.</span>
              </div>
              {divAdjustments.length > 0 && (
                <ul className="adjustment-notes">
                  {divAdjustments.map((a) => (
                    <li key={a.id}>
                      * {teamsById[a.team_id]?.name}: {a.points > 0 ? `+${a.points}` : a.points} pkt. {a.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: KOLEJKI & WYNIKI */}
        {tab === 'schedule' && (
          <div className="container section-stack">
            <div className="page-head">
              <div>
                <h1>Terminarz i wyniki</h1>
              </div>
              {isAdmin && (
                <button className="btn btn-primary" onClick={() => openAdmin('schedule')}>
                  Dodaj mecz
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
                  aria-label="Drużyna"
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
                  aria-label="Status meczu"
                  value={scheduleStatusFilter}
                  onChange={(e) => setScheduleStatusFilter(e.target.value)}
                >
                  <option value="all">Wszystkie mecze</option>
                  <option value="scheduled">Nadchodzące</option>
                  <option value="finished">Rozegrane</option>
                  <option value="postponed">Przełożone</option>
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
                      <div
                        className="card-header"
                        style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.6rem' }}
                      >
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
                <h1>Drużyny</h1>
              </div>
              <div className="form-actions">
                <button className="btn btn-secondary" onClick={() => setApplyModalOpen(true)}>
                  Zgłoś nową drużynę
                </button>
                {isAdmin && (
                  <button className="btn btn-primary" onClick={() => openAdmin('teams')}>
                    Dodaj drużynę
                  </button>
                )}
              </div>
            </div>

            {divTeams.length === 0 && <p className="muted">W tej dywizji nie ma jeszcze drużyn.</p>}
            <div className="teams-grid">
              {divTeams.map((t) => {
                const idx = standings.findIndex((r) => r.team.id === t.id);
                const st = standings[idx];
                const rosterCount = divPlayers.filter((p) => p.team_id === t.id).length;
                return (
                  <article key={t.id} className="team-card" {...pressable(() => setModalTeamId(t.id))}>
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
                <h1>Zawodnicy</h1>
              </div>
              {isAdmin && (
                <button className="btn btn-primary" onClick={() => openAdmin('teams')}>
                  Dodaj zawodnika
                </button>
              )}
            </div>

            <div className="filter-bar card">
              <input
                type="search"
                className="input-control search-input"
                placeholder="Szukaj zawodnika"
                aria-label="Szukaj zawodnika"
                value={playerSearch}
                onChange={(e) => setPlayerSearch(e.target.value)}
              />
              <div className="filter-controls">
                <select
                  className="input-control"
                  aria-label="Drużyna"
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
                  aria-label="Pozycja"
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
                  aria-label="Sortowanie"
                  value={playerSort}
                  onChange={(e) => setPlayerSort(e.target.value)}
                >
                  <option value="mvp">MVP i głosy</option>
                  <option value="points">Punkty</option>
                  <option value="aces">Asy serwisowe</option>
                  <option value="blocks">Bloki</option>
                  <option value="name">Alfabetycznie</option>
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
                      <tr key={p.id} {...pressable(() => setModalPlayerId(p.id))}>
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
                        <td>{p.position ? <span className="badge badge-muted">{p.position}</span> : '—'}</td>
                        <td>{p.height ? `${p.height} cm` : '—'}</td>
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
              {filteredPlayers.length === 0 && (
                <p className="muted empty-note">Brak zawodników spełniających kryteria.</p>
              )}
            </div>
          </div>
        )}

        {/* TAB 7: PANEL ORGANIZATORA */}
        {tab === 'admin' && isAdmin && (
          <AdminPage
            data={data}
            user={user}
            activeSeason={activeSeason}
            activeDivisionId={activeDivisionId}
            teamsById={teamsById}
            initialMatchId={adminEditMatchId}
            initialSection={adminSection}
            onSelectSeason={changeSeason}
            onNewLeague={() => {
              seasonIdRef.current = null;
              return changeSeason(null);
            }}
            onRefresh={() => loadBootstrap()}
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
              {activeSeason?.name || league.season}
              {league.city ? ` · ${league.city}` : ''}
            </div>
          </div>
          <nav className="footer-links" aria-label="Stopka">
            <button className="link-btn" onClick={() => goToTab('standings')}>
              Tabela
            </button>
            <button className="link-btn" onClick={() => goToTab('schedule')}>
              Terminarz
            </button>
            <button className="link-btn" onClick={() => goToTab('mvp')}>
              MVP
            </button>
            <button className="link-btn" onClick={() => setApplyModalOpen(true)}>
              Zgłoś drużynę
            </button>
            {league.contact_email && (
              <a className="link-btn" href={`mailto:${league.contact_email}`}>
                Kontakt
              </a>
            )}
          </nav>
          <div className="muted footer-copy">
            © {new Date().getFullYear()} {league.name}
          </div>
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
          onAuthSuccess={() => loadBootstrap().catch((err) => notify(err.message, true))}
          notify={notify}
        />
      )}

      {accountModalOpen && user && (
        <AccountModal user={user} onClose={() => setAccountModalOpen(false)} onSignOut={signOut} notify={notify} />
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
