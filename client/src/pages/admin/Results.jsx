import { useEffect, useState } from 'react';
import { api, formatDatePL } from '../../api';

const EMPTY_SETS = Array.from({ length: 5 }, () => ['', '']);
const STAT_KEYS = [
  ['points', 'Pkt'],
  ['aces', 'Asy'],
  ['blocks', 'Bloki']
];

export default function Results({ ctx, matchId, setMatchId }) {
  const { matches, players, teams, teamsById, activeSeason, matchStats, onRefresh, notify, ask, go } = ctx;
  const sorted = [...matches].sort((a, b) => {
    if ((a.status === 'finished') !== (b.status === 'finished')) return a.status === 'finished' ? 1 : -1;
    const order = `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
    return a.status === 'finished' ? -order : order;
  });
  const match = matches.find((m) => m.id === matchId) || sorted[0] || null;

  const [sets, setSets] = useState(EMPTY_SETS);
  const [details, setDetails] = useState({});
  const [stats, setStats] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!match) return;
    setSets(EMPTY_SETS.map((empty, i) => (match.sets[i] && !match.walkover ? match.sets[i].map(String) : empty)));
    setDetails({
      outcome: match.walkover ? `walkover-${match.walkover}` : match.status,
      home_id: match.homeId,
      away_id: match.awayId,
      round: match.round,
      date: match.date,
      time: match.time,
      hall: match.hall,
      mvpPlayerId: match.mvpPlayerId || '',
      videoUrl: match.videoUrl
    });
    setStats(structuredClone(matchStats[match.id] || {}));
  }, [match?.id]);

  if (!match) {
    return (
      <section className="card">
        <h2>Nie ma jeszcze meczów</h2>
        <p className="muted" style={{ margin: '0.4rem 0 1rem' }}>
          Najpierw ułóż terminarz tej dywizji.
        </p>
        <button className="btn btn-primary" onClick={() => go('schedule')}>
          Ułóż terminarz
        </button>
      </section>
    );
  }

  const format = activeSeason?.match_format || 'bo5';
  const maxSets = format === 'bo5' ? 5 : 3;
  const set = (patch) => setDetails((prev) => ({ ...prev, ...patch }));
  const field = (key) => ({ value: details[key] ?? '', onChange: (e) => set({ [key]: e.target.value }) });
  const [homeId, awayId] = [Number(details.home_id), Number(details.away_id)];
  const isPlayed = details.outcome === 'finished';

  // Players who left the team stay on the list when they already have statistics in this match
  const roster = (teamId) =>
    players.filter(
      (p) => p.team_id === teamId || (teamId === homeId && p.team_id !== awayId && matchStats[match.id]?.[p.id])
    );
  const score = [0, 0];
  for (const [h, a] of sets) {
    if (h !== '' && a !== '' && Number(h) !== Number(a)) score[Number(h) > Number(a) ? 0 : 1]++;
  }

  function setScore(index, side, value) {
    setSets((prev) => prev.map((row, i) => (i === index ? row.map((v, j) => (j === side ? value : v)) : row)));
    set({ outcome: 'finished' });
  }

  async function handleSave(e) {
    e.preventDefault();
    const { outcome, ...rest } = details;
    const partial = sets.slice(0, maxSets).some(([h, a]) => (h === '') !== (a === ''));
    if (isPlayed && partial) return notify('Uzupełnij wynik obu drużyn w każdym secie.', true);
    setSaving(true);
    try {
      await api(`/api/matches/${match.id}`, {
        method: 'PUT',
        body: {
          ...rest,
          status: outcome.startsWith('walkover') ? 'finished' : outcome,
          walkover: outcome.startsWith('walkover') ? outcome.slice(9) : '',
          mvpPlayerId: Number(details.mvpPlayerId) || null,
          sets: sets
            .slice(0, maxSets)
            .filter(([h, a]) => h !== '' && a !== '')
            .map((pair) => pair.map(Number)),
          stats: Object.entries(stats).map(([id, s]) => ({ player_id: Number(id), ...s }))
        }
      });
      setMatchId(match.id);
      await onRefresh();
      notify(outcome === 'scheduled' || outcome === 'postponed' ? 'Zapisano mecz.' : 'Zapisano wynik i tabelę.');
    } catch (err) {
      notify(err.message, true);
    } finally {
      setSaving(false);
    }
  }

  const setLabel = (i) => (i === maxSets - 1 && format !== 'fixed3' ? 'Tie-break' : `Set ${i + 1}`);
  const divTeams = teams.filter((t) => t.division_id === match.divisionId || t.id === homeId || t.id === awayId);

  return (
    <form className="card admin-form" onSubmit={handleSave}>
      <label className="form-group">
        <span>Mecz</span>
        <select className="input-control" value={match.id} onChange={(e) => setMatchId(Number(e.target.value))}>
          {[
            ['Do rozegrania', sorted.filter((m) => m.status !== 'finished')],
            ['Rozegrane', sorted.filter((m) => m.status === 'finished')]
          ].map(([label, list]) => (
            <optgroup key={label} label={label}>
              {list.map((m) => (
                <option key={m.id} value={m.id}>
                  {`${formatDatePL(m.date)} · kol. ${m.round} · ${teamsById[m.homeId]?.name} - ${teamsById[m.awayId]?.name}${
                    m.status === 'finished' ? ` ${m.score.home}:${m.score.away}` : ''
                  }`}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>

      <div className="segmented" role="radiogroup" aria-label="Wynik meczu">
        {[
          ['finished', 'Rozegrany'],
          ['scheduled', 'Zaplanowany'],
          ['postponed', 'Przełożony'],
          ['walkover-home', `Walkower: ${teamsById[homeId]?.short || 'gosp.'}`],
          ['walkover-away', `Walkower: ${teamsById[awayId]?.short || 'goście'}`]
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={details.outcome === value}
            className={details.outcome === value ? 'active' : ''}
            onClick={() => set({ outcome: value })}
          >
            {label}
          </button>
        ))}
      </div>
      {details.outcome?.startsWith('walkover') && (
        <p className="muted">
          Wygrywa {teamsById[details.outcome === 'walkover-home' ? homeId : awayId]?.name}, każdy set 25:0. Mecz liczy
          się do tabeli.
        </p>
      )}

      <div className="score-table" style={{ '--sets': maxSets }}>
        <span />
        {sets.slice(0, maxSets).map((_, i) => (
          <span key={i} className="set-label">
            {setLabel(i)}
          </span>
        ))}
        <span className="set-label">Sety</span>
        {[homeId, awayId].map((id, side) => (
          <div key={side} className="score-line">
            <strong>{teamsById[id]?.name}</strong>
            {sets.slice(0, maxSets).map((pair, i) => (
              <input
                key={i}
                type="number"
                inputMode="numeric"
                min="0"
                max="99"
                className="input-control set-num"
                aria-label={`${setLabel(i)}, ${teamsById[id]?.name}`}
                value={pair[side]}
                onChange={(e) => setScore(i, side, e.target.value)}
              />
            ))}
            <b>{score[side]}</b>
          </div>
        ))}
      </div>

      {isPlayed && (
        <>
          <label className="form-group">
            <span>MVP meczu</span>
            <select className="input-control" {...field('mvpPlayerId')}>
              <option value="">Wybiorę później</option>
              {[homeId, awayId].map((id) => (
                <optgroup key={id} label={teamsById[id]?.name}>
                  {roster(id).map((p) => (
                    <option key={p.id} value={p.id}>
                      #{p.number} {p.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>

          <details className="fold" open={Object.keys(matchStats[match.id] || {}).length > 0}>
            <summary>Statystyki zawodników</summary>
            <p className="muted">Sumują się same w rankingu zawodników. Puste pole to zero.</p>
            <div className="overview-grid even">
              {[homeId, awayId].map((id) => (
                <table key={id} className="simple-table stats-table">
                  <thead>
                    <tr>
                      <th>{teamsById[id]?.name}</th>
                      {STAT_KEYS.map(([key, label]) => (
                        <th key={key}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {roster(id).map((p) => (
                      <tr key={p.id}>
                        <td>
                          #{p.number} {p.name}
                        </td>
                        {STAT_KEYS.map(([key, label]) => (
                          <td key={key}>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              max="200"
                              className="input-control set-num"
                              aria-label={`${label}: ${p.name}`}
                              value={stats[p.id]?.[key] || ''}
                              onChange={(e) =>
                                setStats((prev) => ({
                                  ...prev,
                                  [p.id]: { ...prev[p.id], [key]: Number(e.target.value) || 0 }
                                }))
                              }
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                    {roster(id).length === 0 && (
                      <tr>
                        <td colSpan={4} className="muted">
                          Brak zawodników w składzie.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              ))}
            </div>
          </details>
        </>
      )}

      <div className="form-row-4 form-divider">
        <label className="form-group">
          <span>Kolejka</span>
          <input type="number" min="1" max="200" className="input-control" required {...field('round')} />
        </label>
        <label className="form-group">
          <span>Data</span>
          <input type="date" className="input-control" required {...field('date')} />
        </label>
        <label className="form-group">
          <span>Godzina</span>
          <input type="time" className="input-control" required {...field('time')} />
        </label>
        <label className="form-group">
          <span>Hala</span>
          <input className="input-control" maxLength={100} {...field('hall')} />
        </label>
      </div>
      <div className="form-row-3">
        {[
          ['home_id', 'Gospodarz'],
          ['away_id', 'Gość']
        ].map(([key, label]) => (
          <label key={key} className="form-group">
            <span>{label}</span>
            <select className="input-control" {...field(key)}>
              {divTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="form-group">
          <span>Link do wideo</span>
          <input type="url" className="input-control" placeholder="https://" {...field('videoUrl')} />
        </label>
      </div>

      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Zapisywanie...' : 'Zapisz mecz'}
        </button>
        <button
          type="button"
          className="btn btn-danger"
          style={{ marginLeft: 'auto' }}
          onClick={() =>
            ask({
              confirm: `Mecz ${teamsById[match.homeId]?.name} - ${teamsById[match.awayId]?.name} zniknie razem z wynikiem i głosami.`,
              label: 'Usuń mecz',
              method: 'DELETE',
              path: `/api/matches/${match.id}`,
              done: 'Usunięto mecz.'
            })
          }
        >
          Usuń mecz
        </button>
      </div>
    </form>
  );
}
