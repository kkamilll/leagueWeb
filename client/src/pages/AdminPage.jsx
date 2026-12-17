import { useEffect, useState } from 'react';
import { api, setToken } from '../api';
import TeamCrest from '../components/TeamCrest';

export default function AdminPage({
  league,
  seasons = [],
  activeSeason = null,
  divisions,
  activeDivisionId,
  teams,
  players,
  matches,
  news,
  sponsors = [],
  applications = [],
  teamsById,
  initialMatchId,
  onSelectSeason,
  onRefresh,
  notify
}) {
  const [subTab, setSubTab] = useState('results');

  // New Season Creator state
  const [newSeason, setNewSeason] = useState({
    name: '',
    match_format: 'bo5',
    scoring_mode: 'fivb',
    rounds_per_pair: 1,
    playoff_spots: 4,
    relegation_spots: 2,
    setAsActive: true
  });

  // Result form state
  const [selMatchId, setSelMatchId] = useState(initialMatchId || '');
  const [sets, setSets] = useState([
    ['', ''],
    ['', ''],
    ['', ''],
    ['', ''],
    ['', '']
  ]);
  const [mvpPlayerId, setMvpPlayerId] = useState('');
  const [matchStatus, setMatchStatus] = useState('finished');
  const [videoUrl, setVideoUrl] = useState('');

  // Sponsors & Password state
  const [newSponsor, setNewSponsor] = useState({ name: '', tier: 'Partner', website: '', color: '#38bdf8' });
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '' });

  const nextRoundGuess = matches.reduce((mx, m) => Math.max(mx, m.round || 0), 0) + 1;
  const todayIso = new Date().toISOString().slice(0, 10);

  // Add Match state
  const [newMatch, setNewMatch] = useState({
    division_id: activeDivisionId,
    round: nextRoundGuess,
    date: todayIso,
    time: '18:00',
    hall: 'Hala OSiR Centrum, Boisko A',
    home_id: '',
    away_id: ''
  });

  // Generator state
  const [genForm, setGenForm] = useState({
    division_id: activeDivisionId,
    start_date: todayIso,
    start_round: nextRoundGuess,
    default_hall: ''
  });

  // Add Team state
  const [newTeam, setNewTeam] = useState({
    division_id: activeDivisionId,
    name: '',
    short: '',
    color: '#38bdf8',
    coach: '',
    hall: ''
  });

  // Add Player state
  const [newPlayer, setNewPlayer] = useState({
    team_id: '',
    number: 10,
    name: '',
    position: 'Atakujący',
    height: 192
  });

  // News state
  const [newPost, setNewPost] = useState({ title: '', category: 'Komunikat', body: '' });

  // Settings state
  const [settings, setSettings] = useState({ ...league });
  const [newDivName, setNewDivName] = useState('');

  useEffect(() => {
    setSettings({ ...league });
  }, [league]);

  useEffect(() => {
    setNewMatch((p) => ({ ...p, division_id: activeDivisionId }));
    setGenForm((p) => ({ ...p, division_id: activeDivisionId }));
    setNewTeam((p) => ({ ...p, division_id: activeDivisionId }));
  }, [activeDivisionId]);

  const sortedMatches = [...matches].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'scheduled' ? -1 : 1;
    return a.round - b.round || `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
  });

  useEffect(() => {
    if (initialMatchId) {
      setSelMatchId(initialMatchId);
      setSubTab('results');
    } else if (!selMatchId && sortedMatches[0]) {
      setSelMatchId(sortedMatches[0].id);
    }
  }, [initialMatchId, matches.length]);

  const selectedMatch = matches.find((m) => m.id === Number(selMatchId)) || null;

  useEffect(() => {
    if (!selectedMatch) return;
    const filled = [0, 1, 2, 3, 4].map((i) => {
      const pair = selectedMatch.sets?.[i];
      return pair ? [String(pair[0]), String(pair[1])] : ['', ''];
    });
    setSets(filled);
    setMvpPlayerId(selectedMatch.mvpPlayerId ? String(selectedMatch.mvpPlayerId) : '');
    setMatchStatus('finished');
    setVideoUrl(selectedMatch.videoUrl || '');
  }, [selectedMatch?.id]);

  // Live preview score
  let previewHome = 0;
  let previewAway = 0;
  sets.forEach(([h, a]) => {
    if (h !== '' && a !== '') {
      if (Number(h) > Number(a)) previewHome++;
      else if (Number(a) > Number(h)) previewAway++;
    }
  });

  const matchPlayers = selectedMatch
    ? players.filter((p) => p.team_id === selectedMatch.homeId || p.team_id === selectedMatch.awayId)
    : [];

  const divTeams = teams.filter((t) => t.division_id === Number(newMatch.division_id));

  async function handleSaveResult(e) {
    e.preventDefault();
    if (!selectedMatch) return;
    try {
      const parsedSets = sets
        .filter(([h, a]) => h !== '' && a !== '')
        .map(([h, a]) => [Number(h), Number(a)]);

      await api(`/api/matches/${selectedMatch.id}`, {
        method: 'PUT',
        body: {
          status: matchStatus,
          sets: parsedSets,
          mvpPlayerId: mvpPlayerId ? Number(mvpPlayerId) : null,
          videoUrl
        }
      });
      await onRefresh();
      notify('Zapisano wynik meczu! Tabela i statystyki zostały przeliczone.');
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleDeleteMatch() {
    if (!selectedMatch) return;
    const label = `${teamsById[selectedMatch.homeId]?.name} vs ${teamsById[selectedMatch.awayId]?.name}`;
    if (!window.confirm(`Usunąć mecz ${label} (Kolejka ${selectedMatch.round})? Tej operacji nie można cofnąć.`)) return;
    try {
      await api(`/api/matches/${selectedMatch.id}`, { method: 'DELETE' });
      setSelMatchId('');
      await onRefresh();
      notify('Usunięto mecz z terminarza.');
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleDeleteTeam(team) {
    if (!window.confirm(`Usunąć drużynę „${team.name}” wraz z jej zawodnikami i meczami? Tej operacji nie można cofnąć.`)) return;
    try {
      await api(`/api/teams/${team.id}`, { method: 'DELETE' });
      await onRefresh();
      notify(`Usunięto drużynę ${team.name}.`);
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleDeletePlayer(player) {
    if (!window.confirm(`Usunąć zawodnika ${player.name}?`)) return;
    try {
      await api(`/api/players/${player.id}`, { method: 'DELETE' });
      await onRefresh();
      notify(`Usunięto zawodnika ${player.name}.`);
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleApproveApp(id) {
    try {
      await api(`/api/applications/${id}/approve`, { method: 'POST' });
      await onRefresh();
      notify('Zatwierdzono zgłoszenie — drużyna została dodana do ligi!');
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleDeleteApp(id) {
    if (!window.confirm('Usunąć to zgłoszenie?')) return;
    try {
      await api(`/api/applications/${id}`, { method: 'DELETE' });
      await onRefresh();
      notify('Usunięto zgłoszenie.');
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleAddSponsor(e) {
    e.preventDefault();
    try {
      await api('/api/sponsors', { method: 'POST', body: newSponsor });
      setNewSponsor({ name: '', tier: 'Partner', website: '', color: '#38bdf8' });
      await onRefresh();
      notify('Dodano sponsora / partnera!');
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleDeleteSponsor(id) {
    if (!window.confirm('Usunąć tego sponsora?')) return;
    try {
      await api(`/api/sponsors/${id}`, { method: 'DELETE' });
      await onRefresh();
      notify('Usunięto sponsora.');
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    try {
      const res = await api('/api/auth/change-password', { method: 'POST', body: pwdForm });
      if (res.token) setToken(res.token);
      setPwdForm({ currentPassword: '', newPassword: '' });
      notify('Hasło zostało zmienione!');
    } catch (err) {
      notify(err.message, true);
    }
  }

  const maxSets = activeSeason?.match_format === 'bo3' || activeSeason?.match_format === 'fixed3' ? 3 : 5;

  async function handleCreateSeason(e) {
    e.preventDefault();
    try {
      const created = await api('/api/seasons', { method: 'POST', body: newSeason });
      setNewSeason({
        name: '',
        match_format: 'bo5',
        scoring_mode: 'fivb',
        rounds_per_pair: 1,
        playoff_spots: 4,
        relegation_spots: 2,
        setAsActive: true
      });
      if (onSelectSeason) onSelectSeason(created.id);
      else await onRefresh(created.id);
      notify(`Utworzono sezon „${created.name}”! Możesz teraz wygenerować jego terminarz.`);
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleActivateSeason(seasonId) {
    try {
      await api(`/api/seasons/${seasonId}`, { method: 'PUT', body: { status: 'active' } });
      if (onSelectSeason) onSelectSeason(seasonId);
      else await onRefresh(seasonId);
      notify('Zmieniono aktywny sezon ligi!');
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleAddMatch(e) {
    e.preventDefault();
    try {
      await api('/api/matches', {
        method: 'POST',
        body: {
          ...newMatch,
          season_id: activeSeason?.id,
          division_id: Number(newMatch.division_id),
          round: Number(newMatch.round),
          home_id: Number(newMatch.home_id || divTeams[0]?.id),
          away_id: Number(newMatch.away_id || divTeams[1]?.id)
        }
      });
      await onRefresh();
      notify(`Dodano mecz w Kolejce ${newMatch.round}!`);
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleGenerateSchedule(e) {
    e.preventDefault();
    try {
      const res = await api('/api/matches/generate', {
        method: 'POST',
        body: {
          season_id: activeSeason?.id,
          division_id: Number(genForm.division_id),
          start_date: genForm.start_date,
          start_round: Number(genForm.start_round),
          default_hall: genForm.default_hall
        }
      });
      await onRefresh();
      notify(`Wygenerowano ${res.created} meczów (${res.rounds} kolejek · ${res.legs === 2 ? 'mecz i rewanż' : '1 runda'})!`);
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleAddTeam(e) {
    e.preventDefault();
    try {
      await api('/api/teams', {
        method: 'POST',
        body: { ...newTeam, division_id: Number(newTeam.division_id) }
      });
      setNewTeam((p) => ({ ...p, name: '', short: '', coach: '', hall: '' }));
      await onRefresh();
      notify('Dodano nową drużynę!');
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleAddPlayer(e) {
    e.preventDefault();
    try {
      await api('/api/players', {
        method: 'POST',
        body: {
          ...newPlayer,
          team_id: Number(newPlayer.team_id || teams[0]?.id),
          number: Number(newPlayer.number),
          height: Number(newPlayer.height)
        }
      });
      setNewPlayer((p) => ({ ...p, name: '' }));
      await onRefresh();
      notify('Dodano zawodnika do składu!');
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleAddNews(e) {
    e.preventDefault();
    try {
      await api('/api/news', { method: 'POST', body: newPost });
      setNewPost({ title: '', category: 'Komunikat', body: '' });
      await onRefresh();
      notify('Opublikowano aktualność na wizytówce ligi!');
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleDeleteNews(id) {
    if (!window.confirm('Usunąć ten komunikat?')) return;
    try {
      await api(`/api/news/${id}`, { method: 'DELETE' });
      await onRefresh();
      notify('Usunięto komunikat.');
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    try {
      await api('/api/league', { method: 'PUT', body: settings });
      await onRefresh();
      notify('Zapisano ustawienia i wygląd wizytówki ligi!');
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleAddDivision(e) {
    e.preventDefault();
    if (!newDivName.trim()) return;
    try {
      await api('/api/divisions', {
        method: 'POST',
        body: { name: newDivName.trim(), short_name: newDivName.trim().slice(0, 12) }
      });
      setNewDivName('');
      await onRefresh();
      notify('Dodano nową dywizję rozgrywek!');
    } catch (err) {
      notify(err.message, true);
    }
  }

  return (
    <div className="container section-stack">
      <div className="page-head">
        <div>
          <span className="kicker">Strefa Organizatora</span>
          <h1>Panel Zarządzania Ligą</h1>
          <p className="muted">
            Wpisuj wyniki i oficjalnych MVP, generuj terminarz, zarządzaj drużynami, zawodnikami i personalizacją strony.
          </p>
        </div>
      </div>

      <div className="admin-subnav">
        <button className={`subnav-btn ${subTab === 'results' ? 'active' : ''}`} onClick={() => setSubTab('results')}>
          Wpisz wynik i MVP
        </button>
        <button className={`subnav-btn ${subTab === 'seasons' ? 'active' : ''}`} onClick={() => setSubTab('seasons')}>
          Sezony & Format
        </button>
        <button className={`subnav-btn ${subTab === 'schedule' ? 'active' : ''}`} onClick={() => setSubTab('schedule')}>
          Terminarz & Generator
        </button>
        <button className={`subnav-btn ${subTab === 'entities' ? 'active' : ''}`} onClick={() => setSubTab('entities')}>
          Drużyny i Zawodnicy
        </button>
        <button className={`subnav-btn ${subTab === 'news' ? 'active' : ''}`} onClick={() => setSubTab('news')}>
          Aktualności
        </button>
        <button className={`subnav-btn ${subTab === 'partners' ? 'active' : ''}`} onClick={() => setSubTab('partners')}>
          Zgłoszenia ({applications.filter((a) => a.status === 'pending').length}) & Sponsorzy
        </button>
        <button className={`subnav-btn ${subTab === 'settings' ? 'active' : ''}`} onClick={() => setSubTab('settings')}>
          Personalizacja & Bezpieczeństwo
        </button>
      </div>

      {/* 1. WPISZ WYNIK */}
      {subTab === 'results' && (
        <div className="card">
          <div className="card-header">
            <div>
              <span className="kicker">Protokół meczowy</span>
              <h2>Wprowadź lub edytuj wynik meczu</h2>
            </div>
          </div>

          <form className="admin-form" onSubmit={handleSaveResult}>
            <div className="form-group">
              <label>Wybierz mecz z terminarza:</label>
              <select
                className="input-control"
                value={selMatchId}
                onChange={(e) => setSelMatchId(Number(e.target.value))}
              >
                {sortedMatches.map((m) => (
                  <option key={m.id} value={m.id}>
                    Kol. {m.round} [{m.status === 'finished' ? `${m.score.home}:${m.score.away}` : `NADCHODZĄCY · ${m.time}`}] —{' '}
                    {teamsById[m.homeId]?.name} vs {teamsById[m.awayId]?.name}
                  </option>
                ))}
              </select>
            </div>

            {selectedMatch && (
              <>
                <div className="score-preview-bar">
                  <div className="preview-team">{teamsById[selectedMatch.homeId]?.name}</div>
                  <div className="preview-score">
                    {previewHome} : {previewAway}
                  </div>
                  <div className="preview-team">{teamsById[selectedMatch.awayId]?.name}</div>
                </div>

                <div className="sets-grid" style={{ gridTemplateColumns: `repeat(${maxSets}, minmax(0, 1fr))` }}>
                  {sets.slice(0, maxSets).map(([h, a], idx) => (
                    <div className="set-box" key={idx}>
                      <span className="set-label">
                        {maxSets === 3
                          ? idx < 2
                            ? `Set ${idx + 1}`
                            : activeSeason?.match_format === 'fixed3'
                              ? 'Set 3'
                              : 'Tie-break'
                          : idx < 3
                            ? `Set ${idx + 1}`
                            : idx === 3
                              ? 'Set 4 (opc.)'
                              : 'Tie-break'}
                      </span>
                      <div className="set-inputs">
                        <input
                          type="number"
                          min="0"
                          max="60"
                          className="input-control set-num"
                          value={h}
                          placeholder={idx < 3 ? '25' : '—'}
                          onChange={(e) => {
                            const next = sets.map((row) => [...row]);
                            next[idx][0] = e.target.value;
                            setSets(next);
                          }}
                        />
                        <span>:</span>
                        <input
                          type="number"
                          min="0"
                          max="60"
                          className="input-control set-num"
                          value={a}
                          placeholder={idx < 3 ? '20' : '—'}
                          onChange={(e) => {
                            const next = sets.map((row) => [...row]);
                            next[idx][1] = e.target.value;
                            setSets(next);
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="form-row-2">
                  <div className="form-group">
                    <label>Oficjalny MVP Meczu:</label>
                    <select
                      className="input-control"
                      value={mvpPlayerId}
                      onChange={(e) => setMvpPlayerId(e.target.value)}
                    >
                      <option value="">— Brak / Wybierz później —</option>
                      {matchPlayers.map((p) => (
                        <option key={p.id} value={p.id}>
                          #{p.number} {p.name} ({teamsById[p.team_id]?.short} · {p.position})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Status spotkania:</label>
                    <select
                      className="input-control"
                      value={matchStatus}
                      onChange={(e) => setMatchStatus(e.target.value)}
                    >
                      <option value="finished">Rozegrany (zalicza się do tabeli)</option>
                      <option value="scheduled">Nadchodzący (wyczyść wynik)</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label>Link do transmisji / skrótu wideo (YouTube, opcjonalnie):</label>
                  <input
                    type="url"
                    className="input-control"
                    placeholder="https://youtube.com/watch?v=..."
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                  />
                </div>

                <div className="form-actions">
                  <button type="submit" className="btn btn-primary">
                    Zapisz wynik i zaktualizuj tabelę
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() =>
                      setSets(
                        maxSets === 3
                          ? [
                              ['25', '21'],
                              ['22', '25'],
                              ['15', '12'],
                              ['', ''],
                              ['', '']
                            ]
                          : [
                              ['25', '21'],
                              ['22', '25'],
                              ['25', '19'],
                              ['25', '20'],
                              ['', '']
                            ]
                      )
                    }
                  >
                    Wypełnij przykładowy wynik ({maxSets === 3 ? '2:1' : '3:1'})
                  </button>
                  <button type="button" className="btn btn-danger" style={{ marginLeft: 'auto' }} onClick={handleDeleteMatch}>
                    Usuń mecz
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      )}

      {/* 1.5 SEZONY & FORMAT ROZGRYWEK */}
      {subTab === 'seasons' && (
        <div className="overview-grid">
          <div className="card">
            <div className="card-header">
              <div>
                <span className="kicker">Kreator nowego sezonu</span>
                <h2>Ustal zasady i format rozgrywek</h2>
              </div>
            </div>
            <p className="muted" style={{ marginBottom: '1rem' }}>
              Każdy sezon może mieć zupełnie inne zasady (Bo5 / Bo3 / stałe 3 sety, punktację i liczbę rund). Poprzedni sezon automatycznie przejdzie do archiwum.
            </p>
            <form className="admin-form" onSubmit={handleCreateSeason}>
              <div className="form-group">
                <label>Nazwa sezonu:</label>
                <input
                  className="input-control"
                  placeholder="np. Sezon Wiosna 2027"
                  value={newSeason.name}
                  onChange={(e) => setNewSeason({ ...newSeason, name: e.target.value })}
                  required
                />
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Format meczu (sety):</label>
                  <select
                    className="input-control"
                    value={newSeason.match_format}
                    onChange={(e) => setNewSeason({ ...newSeason, match_format: e.target.value })}
                  >
                    <option value="bo5">Bo5 — do 3 wygranych setów (klasyczny)</option>
                    <option value="bo3">Bo3 — do 2 wygranych setów (szybki)</option>
                    <option value="fixed3">Stałe 3 sety (zawsze grane 3 sety)</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Punktacja w tabeli:</label>
                  <select
                    className="input-control"
                    value={newSeason.scoring_mode}
                    onChange={(e) => setNewSeason({ ...newSeason, scoring_mode: e.target.value })}
                  >
                    <option value="fivb">FIVB (3/2/1/0 pkt z podziałem za tie-break)</option>
                    <option value="win3">Prosta: 3 pkt wygrana / 0 pkt porażka</option>
                    <option value="win2">Klasyczna: 2 pkt wygrana / 0 pkt porażka</option>
                    <option value="per_set">1 pkt za każdego wygranego seta</option>
                  </select>
                </div>
              </div>
              <div className="form-row-3">
                <div className="form-group">
                  <label>System rund:</label>
                  <select
                    className="input-control"
                    value={newSeason.rounds_per_pair}
                    onChange={(e) => setNewSeason({ ...newSeason, rounds_per_pair: Number(e.target.value) })}
                  >
                    <option value={1}>1 runda (każdy z każdym)</option>
                    <option value={2}>2 rundy (mecz i rewanż)</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Faza Play-off:</label>
                  <select
                    className="input-control"
                    value={newSeason.playoff_spots}
                    onChange={(e) => setNewSeason({ ...newSeason, playoff_spots: Number(e.target.value) })}
                  >
                    <option value={4}>Top 4 (Półfinały + Finał)</option>
                    <option value={0}>Brak Play-off (decyduje tabela)</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Miejsca spadkowe:</label>
                  <input
                    type="number"
                    min="0"
                    max="6"
                    className="input-control"
                    value={newSeason.relegation_spots}
                    onChange={(e) => setNewSeason({ ...newSeason, relegation_spots: Number(e.target.value) })}
                  />
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.86rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={newSeason.setAsActive}
                  onChange={(e) => setNewSeason({ ...newSeason, setAsActive: e.target.checked })}
                />
                <span>Ustaw od razu jako aktywny sezon ligi</span>
              </label>
              <button type="submit" className="btn btn-primary">
                + Utwórz nowy sezon
              </button>
            </form>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <span className="kicker">Historia i archiwum</span>
                <h2>Wszystkie sezony ({seasons.length})</h2>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
              {seasons.map((s) => (
                <div key={s.id} className="stat-pill" style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                    <strong>{s.name}</strong>
                    <span className={`badge ${s.status === 'active' ? 'badge-win' : 'badge-muted'}`}>
                      {s.status === 'active' ? 'Aktywny' : s.status === 'archived' ? 'Archiwum' : 'Planowany'}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: '0.8rem' }}>
                    Format: <strong>{s.match_format.toUpperCase()}</strong> · Punktacja: <strong>{s.scoring_mode}</strong> ·{' '}
                    {s.rounds_per_pair === 2 ? '2 rundy (rewanże)' : '1 runda'} · Play-off: {s.playoff_spots > 0 ? `Top ${s.playoff_spots}` : 'Brak'}
                  </div>
                  <div className="form-actions" style={{ marginTop: '0.2rem' }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => onSelectSeason && onSelectSeason(s.id)}>
                      Podgląd sezonu
                    </button>
                    {s.status !== 'active' && (
                      <button className="btn btn-secondary btn-sm" onClick={() => handleActivateSeason(s.id)}>
                        Ustaw jako aktywny
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. TERMINARZ & GENERATOR */}
      {subTab === 'schedule' && (
        <div className="overview-grid">
          <div className="card">
            <div className="card-header">
              <div>
                <span className="kicker">Pojedyncze spotkanie</span>
                <h2>Dodaj mecz do kolejki</h2>
              </div>
            </div>
            <form className="admin-form" onSubmit={handleAddMatch}>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Dywizja:</label>
                  <select
                    className="input-control"
                    value={newMatch.division_id}
                    onChange={(e) => setNewMatch({ ...newMatch, division_id: Number(e.target.value) })}
                  >
                    {divisions.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label>Numer kolejki:</label>
                  <input
                    type="number"
                    min="1"
                    className="input-control"
                    value={newMatch.round}
                    onChange={(e) => setNewMatch({ ...newMatch, round: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Data:</label>
                  <input
                    type="date"
                    className="input-control"
                    value={newMatch.date}
                    onChange={(e) => setNewMatch({ ...newMatch, date: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Godzina:</label>
                  <input
                    type="time"
                    className="input-control"
                    value={newMatch.time}
                    onChange={(e) => setNewMatch({ ...newMatch, time: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Gospodarz:</label>
                  <select
                    className="input-control"
                    value={newMatch.home_id || divTeams[0]?.id || ''}
                    onChange={(e) => setNewMatch({ ...newMatch, home_id: e.target.value })}
                  >
                    {divTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label>Gość:</label>
                  <select
                    className="input-control"
                    value={newMatch.away_id || divTeams[1]?.id || ''}
                    onChange={(e) => setNewMatch({ ...newMatch, away_id: e.target.value })}
                  >
                    {divTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label>Hala / Boisko:</label>
                <input
                  className="input-control"
                  value={newMatch.hall}
                  onChange={(e) => setNewMatch({ ...newMatch, hall: e.target.value })}
                  required
                />
              </div>
              <button type="submit" className="btn btn-primary">
                Dodaj mecz
              </button>
            </form>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <span className="kicker">Automatyzacja (Round-Robin)</span>
                <h2>Generator Terminarza</h2>
              </div>
            </div>
            <p className="muted" style={{ marginBottom: '1rem' }}>
              Automatycznie wygeneruje pełną rundę „każdy z każdym” dla wybranej dywizji (co 7 dni, z przypisanymi godzinami).
            </p>
            <form className="admin-form" onSubmit={handleGenerateSchedule}>
              <div className="form-group">
                <label>Dywizja:</label>
                <select
                  className="input-control"
                  value={genForm.division_id}
                  onChange={(e) => setGenForm({ ...genForm, division_id: Number(e.target.value) })}
                >
                  {divisions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Data 1. nowej kolejki:</label>
                  <input
                    type="date"
                    className="input-control"
                    value={genForm.start_date}
                    onChange={(e) => setGenForm({ ...genForm, start_date: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Numer startowy kolejki:</label>
                  <input
                    type="number"
                    min="1"
                    className="input-control"
                    value={genForm.start_round}
                    onChange={(e) => setGenForm({ ...genForm, start_round: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="form-group">
                <label>Domyślna hala (opcjonalnie):</label>
                <input
                  className="input-control"
                  placeholder="Zostaw puste, aby użyć hal gospodarzy"
                  value={genForm.default_hall}
                  onChange={(e) => setGenForm({ ...genForm, default_hall: e.target.value })}
                />
              </div>
              <button type="submit" className="btn btn-secondary">
                Wygeneruj pełną rundę kolejek
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 3. DRUŻYNY I ZAWODNICY */}
      {subTab === 'entities' && (
        <div className="overview-grid">
          <div className="card">
            <div className="card-header">
              <div>
                <span className="kicker">Nowy zespół</span>
                <h2>Dodaj drużynę</h2>
              </div>
            </div>
            <form className="admin-form" onSubmit={handleAddTeam}>
              <div className="form-group">
                <label>Dywizja:</label>
                <select
                  className="input-control"
                  value={newTeam.division_id}
                  onChange={(e) => setNewTeam({ ...newTeam, division_id: Number(e.target.value) })}
                >
                  {divisions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Nazwa drużyny:</label>
                  <input
                    className="input-control"
                    placeholder="np. Iskra Volley"
                    value={newTeam.name}
                    onChange={(e) => setNewTeam({ ...newTeam, name: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Skrót (3-4 litery):</label>
                  <input
                    className="input-control"
                    maxLength={4}
                    placeholder="ISK"
                    value={newTeam.short}
                    onChange={(e) => setNewTeam({ ...newTeam, short: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Trener / Kapitan:</label>
                  <input
                    className="input-control"
                    value={newTeam.coach}
                    onChange={(e) => setNewTeam({ ...newTeam, coach: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Kolor herbu:</label>
                  <input
                    type="color"
                    className="input-control color-input"
                    value={newTeam.color}
                    onChange={(e) => setNewTeam({ ...newTeam, color: e.target.value })}
                  />
                </div>
              </div>
              <div className="form-group">
                <label>Hala domowa:</label>
                <input
                  className="input-control"
                  value={newTeam.hall}
                  onChange={(e) => setNewTeam({ ...newTeam, hall: e.target.value })}
                />
              </div>
              <button type="submit" className="btn btn-primary">
                Dodaj drużynę
              </button>
            </form>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <span className="kicker">Nowy gracz</span>
                <h2>Dodaj zawodnika</h2>
              </div>
            </div>
            <form className="admin-form" onSubmit={handleAddPlayer}>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Imię i nazwisko:</label>
                  <input
                    className="input-control"
                    placeholder="np. Michał Nowak"
                    value={newPlayer.name}
                    onChange={(e) => setNewPlayer({ ...newPlayer, name: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Drużyna:</label>
                  <select
                    className="input-control"
                    value={newPlayer.team_id || teams[0]?.id || ''}
                    onChange={(e) => setNewPlayer({ ...newPlayer, team_id: e.target.value })}
                  >
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="form-row-3">
                <div className="form-group">
                  <label>Numer:</label>
                  <input
                    type="number"
                    min="1"
                    max="99"
                    className="input-control"
                    value={newPlayer.number}
                    onChange={(e) => setNewPlayer({ ...newPlayer, number: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Pozycja:</label>
                  <select
                    className="input-control"
                    value={newPlayer.position}
                    onChange={(e) => setNewPlayer({ ...newPlayer, position: e.target.value })}
                  >
                    <option value="Atakujący">Atakujący</option>
                    <option value="Przyjmujący">Przyjmujący</option>
                    <option value="Środkowy">Środkowy</option>
                    <option value="Rozgrywający">Rozgrywający</option>
                    <option value="Libero">Libero</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Wzrost (cm):</label>
                  <input
                    type="number"
                    min="150"
                    max="225"
                    className="input-control"
                    value={newPlayer.height}
                    onChange={(e) => setNewPlayer({ ...newPlayer, height: e.target.value })}
                    required
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary">
                Dodaj zawodnika
              </button>
            </form>
          </div>
        </div>
      )}

      {subTab === 'entities' && (
        <div className="card">
          <div className="card-header">
            <div>
              <span className="kicker">Zarządzanie składami</span>
              <h2>Drużyny i zawodnicy — {divisions.find((d) => d.id === activeDivisionId)?.name}</h2>
            </div>
          </div>
          <div className="roster-grid">
            {teams
              .filter((t) => t.division_id === activeDivisionId)
              .map((t) => {
                const roster = players.filter((p) => p.team_id === t.id);
                return (
                  <div key={t.id} className="roster-card">
                    <div className="roster-head">
                      <div className="team-cell" style={{ minWidth: 0 }}>
                        <TeamCrest team={t} size="sm" />
                        <strong>{t.name}</strong>
                      </div>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteTeam(t)}>
                        Usuń
                      </button>
                    </div>
                    {roster.length === 0 ? (
                      <p className="muted" style={{ fontSize: '0.82rem' }}>Brak zawodników.</p>
                    ) : (
                      <ul className="roster-list">
                        {roster.map((p) => (
                          <li key={p.id}>
                            <span>
                              <strong>#{p.number}</strong> {p.name}
                              <span className="muted"> · {p.position}</span>
                            </span>
                            <button
                              className="roster-remove"
                              onClick={() => handleDeletePlayer(p)}
                              aria-label={`Usuń zawodnika ${p.name}`}
                              title="Usuń zawodnika"
                            >
                              ×
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* 4. AKTUALNOŚCI */}
      {subTab === 'news' && (
        <div className="overview-grid">
          <div className="card">
            <div className="card-header">
              <div>
                <span className="kicker">Nowy wpis</span>
                <h2>Dodaj komunikat ligowy</h2>
              </div>
            </div>
            <form className="admin-form" onSubmit={handleAddNews}>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Tytuł:</label>
                  <input
                    className="input-control"
                    value={newPost.title}
                    onChange={(e) => setNewPost({ ...newPost, title: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Kategoria:</label>
                  <select
                    className="input-control"
                    value={newPost.category}
                    onChange={(e) => setNewPost({ ...newPost, category: e.target.value })}
                  >
                    <option value="Komunikat">Komunikat</option>
                    <option value="Zapowiedź">Zapowiedź</option>
                    <option value="MVP">MVP</option>
                    <option value="Relacja">Relacja</option>
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label>Treść:</label>
                <textarea
                  className="input-control"
                  value={newPost.body}
                  onChange={(e) => setNewPost({ ...newPost, body: e.target.value })}
                  required
                />
              </div>
              <button type="submit" className="btn btn-primary">
                Opublikuj
              </button>
            </form>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <span className="kicker">Opublikowane</span>
                <h2>Lista aktualności</h2>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
              {news.map((n) => (
                <div key={n.id} className="mini-mvp-row" style={{ cursor: 'default' }}>
                  <div>
                    <strong>{n.title}</strong>
                    <div className="candidate-sub">
                      {n.category} · {n.author_name}
                    </div>
                  </div>
                  <button className="btn btn-danger btn-sm" onClick={() => handleDeleteNews(n.id)}>
                    Usuń
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 5. ZGŁOSZENIA & SPONSORZY */}
      {subTab === 'partners' && (
        <div className="overview-grid">
          <div className="card">
            <div className="card-header">
              <div>
                <span className="kicker">Rejestracja nowych ekip</span>
                <h2>Zgłoszenia drużyn</h2>
              </div>
            </div>
            {applications.length === 0 ? (
              <p className="muted">Brak nowych zgłoszeń od kapitanów.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {applications.map((a) => (
                  <div key={a.id} className="stat-pill" style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>
                        {a.team_name} ({a.short_name})
                      </strong>
                      <span className={`badge ${a.status === 'approved' ? 'badge-win' : 'badge-gold'}`}>
                        {a.status === 'approved' ? 'Zatwierdzone' : 'Oczekuje'}
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: '0.82rem' }}>
                      Kapitan: {a.captain_name} · {a.contact_email} {a.contact_phone ? `· ${a.contact_phone}` : ''}
                    </div>
                    {a.note && <div className="muted" style={{ fontSize: '0.8rem' }}>{a.note}</div>}
                    <div className="form-actions" style={{ marginTop: '0.3rem' }}>
                      {a.status !== 'approved' && (
                        <button className="btn btn-primary btn-sm" onClick={() => handleApproveApp(a.id)}>
                          Zatwierdź i dodaj do ligi
                        </button>
                      )}
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteApp(a.id)}>
                        Usuń
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <span className="kicker">Wsparcie ligi</span>
                <h2>Sponsorzy i Partnerzy</h2>
              </div>
            </div>
            <form className="admin-form" onSubmit={handleAddSponsor} style={{ marginBottom: '1.25rem' }}>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Nazwa sponsora:</label>
                  <input
                    className="input-control"
                    value={newSponsor.name}
                    onChange={(e) => setNewSponsor({ ...newSponsor, name: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Ranga:</label>
                  <select
                    className="input-control"
                    value={newSponsor.tier}
                    onChange={(e) => setNewSponsor({ ...newSponsor, tier: e.target.value })}
                  >
                    <option value="Sponsor Główny">Sponsor Główny</option>
                    <option value="Partner Techniczny">Partner Techniczny</option>
                    <option value="Partner Medyczny">Partner Medyczny</option>
                    <option value="Partner">Partner</option>
                  </select>
                </div>
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Strona WWW (https://...):</label>
                  <input
                    type="url"
                    className="input-control"
                    value={newSponsor.website}
                    onChange={(e) => setNewSponsor({ ...newSponsor, website: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Kolor:</label>
                  <input
                    type="color"
                    className="input-control color-input"
                    value={newSponsor.color}
                    onChange={(e) => setNewSponsor({ ...newSponsor, color: e.target.value })}
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary">
                + Dodaj sponsora
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              {sponsors.map((s) => (
                <div key={s.id} className="mini-mvp-row" style={{ cursor: 'default' }}>
                  <div>
                    <strong>{s.name}</strong>
                    <div className="candidate-sub">{s.tier}</div>
                  </div>
                  <button className="btn btn-danger btn-sm" onClick={() => handleDeleteSponsor(s.id)}>
                    Usuń
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 6. PERSONALIZACJA & BEZPIECZEŃSTWO */}
      {subTab === 'settings' && (
        <div className="overview-grid">
          <div className="card">
            <div className="card-header">
              <div>
                <span className="kicker">Branding i dane kontaktowe</span>
                <h2>Personalizacja Wizytówki Ligi</h2>
              </div>
            </div>
            <form className="admin-form" onSubmit={handleSaveSettings}>
              <div className="form-group">
                <label>Nazwa ligi:</label>
                <input
                  className="input-control"
                  value={settings.name || ''}
                  onChange={(e) => setSettings({ ...settings, name: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Opis (wizytówka na stronie głównej):</label>
                <textarea
                  className="input-control"
                  value={settings.subtitle || ''}
                  onChange={(e) => setSettings({ ...settings, subtitle: e.target.value })}
                />
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Sezon:</label>
                  <input
                    className="input-control"
                    value={settings.season || ''}
                    onChange={(e) => setSettings({ ...settings, season: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Hale / Miasto:</label>
                  <input
                    className="input-control"
                    value={settings.city || ''}
                    onChange={(e) => setSettings({ ...settings, city: e.target.value })}
                  />
                </div>
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>E-mail kontaktowy:</label>
                  <input
                    className="input-control"
                    value={settings.contact_email || ''}
                    onChange={(e) => setSettings({ ...settings, contact_email: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Telefon:</label>
                  <input
                    className="input-control"
                    value={settings.contact_phone || ''}
                    onChange={(e) => setSettings({ ...settings, contact_phone: e.target.value })}
                  />
                </div>
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Kolor główny (akcent):</label>
                  <input
                    type="color"
                    className="input-control color-input"
                    value={settings.primary_color || '#f59e0b'}
                    onChange={(e) => setSettings({ ...settings, primary_color: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Kolor dodatkowy:</label>
                  <input
                    type="color"
                    className="input-control color-input"
                    value={settings.accent_color || '#38bdf8'}
                    onChange={(e) => setSettings({ ...settings, accent_color: e.target.value })}
                  />
                </div>
              </div>
              <div className="form-group">
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.require_login_to_vote)}
                    onChange={(e) => setSettings({ ...settings, require_login_to_vote: e.target.checked ? 1 : 0 })}
                  />
                  <span>Wymagaj zalogowania do głosowania na MVP (zalecane na hostingu publicznym)</span>
                </label>
              </div>
              <button type="submit" className="btn btn-primary">
                Zapisz personalizację
              </button>
            </form>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div className="card">
              <div className="card-header">
                <div>
                  <span className="kicker">Bezpieczeństwo konta</span>
                  <h2>Zmień hasło administratora</h2>
                </div>
              </div>
              <form className="admin-form" onSubmit={handleChangePassword}>
                <div className="form-group">
                  <label>Aktualne hasło:</label>
                  <input
                    type="password"
                    className="input-control"
                    value={pwdForm.currentPassword}
                    onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Nowe hasło (min. 8 znaków):</label>
                  <input
                    type="password"
                    className="input-control"
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    value={pwdForm.newPassword}
                    onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
                    required
                  />
                </div>
                <button type="submit" className="btn btn-secondary">
                  Zmień hasło
                </button>
              </form>
            </div>

            <div className="card">
            <div className="card-header">
              <div>
                <span className="kicker">Struktura rozgrywek</span>
                <h2>Dywizje / Kategorie</h2>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginBottom: '1.2rem' }}>
              {divisions.map((d) => (
                <div key={d.id} className="mini-mvp-row" style={{ cursor: 'default' }}>
                  <strong>{d.name}</strong>
                  <span className="badge badge-muted">
                    {teams.filter((t) => t.division_id === d.id).length} drużyn
                  </span>
                </div>
              ))}
            </div>
            <form className="admin-form" onSubmit={handleAddDivision}>
              <div className="form-group">
                <label>Dodaj nową dywizję (np. 2. Liga Mężczyzn, Liga Kobiet):</label>
                <input
                  className="input-control"
                  placeholder="Nazwa dywizji..."
                  value={newDivName}
                  onChange={(e) => setNewDivName(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="btn btn-secondary">
                + Dodaj dywizję
              </button>
            </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
