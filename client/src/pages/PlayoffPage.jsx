import { useState } from 'react';
import TeamCrest from '../components/TeamCrest';
import { api, formatDatePL } from '../api';

export default function PlayoffPage({
  seasonId,
  divisionId,
  divisionName,
  playoffs,
  teamsById,
  isAdmin,
  onRefresh,
  notify
}) {
  const [scores, setScores] = useState({});
  const divPlayoffs = playoffs.filter((p) => p.division_id === divisionId);
  const byStage = {};
  divPlayoffs.forEach((p) => (byStage[p.stage] = p));

  async function handleGenerate() {
    const hasResults = divPlayoffs.some((p) => p.status === 'finished');
    if (hasResults && !window.confirm('Utworzyć drabinkę od nowa? Wpisane wyniki play-off zostaną usunięte.')) return;
    try {
      await api('/api/playoffs/generate', { method: 'POST', body: { season_id: seasonId, division_id: divisionId } });
      await onRefresh();
      notify('Wygenerowano drabinkę Play-off z Top 4 tabeli!');
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleClear() {
    if (!window.confirm('Usunąć drabinkę razem z wynikami play-off?')) return;
    try {
      await api('/api/playoffs/clear', { method: 'POST', body: { season_id: seasonId, division_id: divisionId } });
      await onRefresh();
      notify('Usunięto drabinkę.');
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleSaveScore(pm) {
    const entry = scores[pm.id] || {};
    const h = entry.h ?? pm.home_score ?? '';
    const a = entry.a ?? pm.away_score ?? '';
    try {
      await api(`/api/playoffs/${pm.id}`, {
        method: 'PUT',
        body:
          h === '' && a === ''
            ? entry
            : { ...entry, home_score: h === '' ? null : Number(h), away_score: a === '' ? null : Number(a) }
      });
      await onRefresh();
      setScores((prev) => ({ ...prev, [pm.id]: undefined }));
      notify(`Zapisano: ${pm.label}`);
    } catch (err) {
      notify(err.message, true);
    }
  }

  const PLACEHOLDERS = {
    final: ['Zwycięzca Półfinału 1', 'Zwycięzca Półfinału 2'],
    third: ['Przegrany Półfinału 1', 'Przegrany Półfinału 2']
  };

  const renderMatch = (pm, isFinal = false) => {
    if (!pm) return null;
    const [homePh, awayPh] = PLACEHOLDERS[pm.stage] || ['Do ustalenia', 'Do ustalenia'];
    const home = pm.home_id ? teamsById[pm.home_id] : null;
    const away = pm.away_id ? teamsById[pm.away_id] : null;
    const done = pm.status === 'finished';
    const homeWon = done && pm.home_score > pm.away_score;
    const awayWon = done && pm.away_score > pm.home_score;
    const entry = scores[pm.id] || {};
    const field = (key, saved) => ({
      value: entry[key] ?? saved ?? '',
      onChange: (e) => setScores({ ...scores, [pm.id]: { ...entry, [key]: e.target.value } })
    });

    return (
      <div className={`card playoff-card ${isFinal ? 'is-final' : ''}`}>
        <div className="match-meta-row" style={{ marginBottom: '0.75rem' }}>
          <span className={`badge ${isFinal ? 'badge-gold' : 'badge-accent'}`}>{pm.label}</span>
          <span>
            {formatDatePL(pm.date)} · {pm.time}
            {pm.hall && ` · ${pm.hall}`}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div
            className="mini-mvp-row"
            style={{ cursor: 'default', borderColor: homeWon ? 'var(--primary-text)' : undefined }}
          >
            <div className="team-cell">
              {home ? <TeamCrest team={home} size="sm" /> : <span className="badge badge-muted">?</span>}
              <span style={{ color: homeWon ? 'var(--primary-text)' : undefined }}>{home ? home.name : homePh}</span>
            </div>
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem' }}>
              {done ? pm.home_score : '—'}
            </strong>
          </div>

          <div
            className="mini-mvp-row"
            style={{ cursor: 'default', borderColor: awayWon ? 'var(--primary-text)' : undefined }}
          >
            <div className="team-cell">
              {away ? <TeamCrest team={away} size="sm" /> : <span className="badge badge-muted">?</span>}
              <span style={{ color: awayWon ? 'var(--primary-text)' : undefined }}>{away ? away.name : awayPh}</span>
            </div>
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem' }}>
              {done ? pm.away_score : '—'}
            </strong>
          </div>
        </div>

        {isAdmin && (
          <div className="playoff-edit">
            {home && away && (
              <>
                <input
                  type="number"
                  min="0"
                  max="3"
                  className="input-control set-num"
                  aria-label={`Sety: ${home.name}`}
                  {...field('h', pm.home_score)}
                />
                <span>:</span>
                <input
                  type="number"
                  min="0"
                  max="3"
                  className="input-control set-num"
                  aria-label={`Sety: ${away.name}`}
                  {...field('a', pm.away_score)}
                />
              </>
            )}
            <input type="date" className="input-control" aria-label="Data" {...field('date', pm.date)} />
            <input type="time" className="input-control" aria-label="Godzina" {...field('time', pm.time)} />
            <input className="input-control playoff-hall" aria-label="Hala" {...field('hall', pm.hall)} />
            <button className="btn btn-primary btn-sm" onClick={() => handleSaveScore(pm)}>
              Zapisz
            </button>
          </div>
        )}
      </div>
    );
  };

  const champion =
    byStage.final?.status === 'finished'
      ? teamsById[byStage.final.home_score > byStage.final.away_score ? byStage.final.home_id : byStage.final.away_id]
      : null;

  return (
    <div className="container section-stack">
      <div className="page-head">
        <div>
          <h1>Play-off</h1>
          <p className="muted">
            Cztery najlepsze drużyny z tabeli ligowej rywalizują o mistrzostwo. Zwycięzcy półfinałów awansują
            automatycznie do finału.
          </p>
        </div>
        {isAdmin && (
          <div className="form-actions">
            <button className="btn btn-primary" onClick={handleGenerate}>
              {divPlayoffs.length ? 'Ustal pary od nowa' : 'Ustal pary z Top 4'}
            </button>
            {divPlayoffs.length > 0 && (
              <button className="btn btn-danger" onClick={handleClear}>
                Usuń drabinkę
              </button>
            )}
          </div>
        )}
      </div>

      {champion && (
        <div className="card champion-card">
          <span className="kicker">Mistrz sezonu</span>
          <h2 className="champion-name">{champion.name}</h2>
        </div>
      )}

      {divPlayoffs.length === 0 ? (
        <div className="card">
          <h3>Play-off jeszcze się nie zaczął</h3>
          <p className="muted" style={{ marginTop: '0.4rem' }}>
            {isAdmin
              ? 'Kliknij „Ustal pary z Top 4” powyżej, aby utworzyć pary półfinałowe na podstawie aktualnej tabeli.'
              : 'Organizator uruchomi fazę Play-off po zakończeniu rundy zasadniczej.'}
          </p>
        </div>
      ) : (
        <div className="overview-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <h3>Półfinały</h3>
            {renderMatch(byStage.sf1)}
            {renderMatch(byStage.sf2)}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <h3>Finał i mecz o 3. miejsce</h3>
            {renderMatch(byStage.final, true)}
            {renderMatch(byStage.third)}
          </div>
        </div>
      )}
    </div>
  );
}
