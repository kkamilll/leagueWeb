import { useState } from 'react';
import { todayLocal } from '../../utils/ui';
import MatchRow from './MatchRow';

export default function Schedule({ ctx }) {
  const { matches, teams, activeSeason, activeDivision, activeDivisionId, openForm, ask, editResult, go } = ctx;
  const [filter, setFilter] = useState('all');
  const rounds = [...new Set(matches.map((m) => m.round))].sort((a, b) => a - b);
  const nextRound = (rounds[rounds.length - 1] || 0) + 1;
  const teamOptions = teams.map((t) => [t.id, t.name]);
  const scope = { season_id: activeSeason?.id, division_id: activeDivisionId };
  const unplayed = matches.filter((m) => m.status !== 'finished');
  const visible = matches.filter((m) => filter === 'all' || (filter === 'open') === (m.status !== 'finished'));

  if (teams.length < 2) {
    return (
      <section className="card">
        <h2>Terminarz potrzebuje drużyn</h2>
        <p className="muted" style={{ margin: '0.4rem 0 1rem' }}>
          Dodaj co najmniej dwie drużyny w: {activeDivision?.name}.
        </p>
        <button className="btn btn-primary" onClick={() => go('teams')}>
          Dodaj drużyny
        </button>
      </section>
    );
  }

  const openGenerator = () =>
    openForm({
      title: 'Ułóż terminarz',
      intro: `Każdy z każdym${activeSeason?.rounds_per_pair === 2 ? ', mecz i rewanż' : ''}: ${teams.length} drużyn, ${activeDivision?.name}.${
        matches.length ? ` Dywizja ma już ${matches.length} meczów, nowe zostaną dodane do nich.` : ''
      }`,
      path: '/api/matches/generate',
      initial: {
        start_date: todayLocal(),
        start_round: nextRound,
        interval_days: 7,
        first_time: '17:00',
        match_minutes: 105,
        default_hall: ''
      },
      fields: [
        ['start_date', 'Data pierwszej kolejki', { type: 'date', required: true }],
        ['interval_days', 'Dni między kolejkami', { type: 'number', min: 1, max: 60, required: true }],
        ['first_time', 'Pierwszy mecz dnia', { type: 'time', required: true }],
        ['match_minutes', 'Minut na mecz', { type: 'number', min: 15, max: 300, required: true }],
        ['start_round', 'Numer pierwszej kolejki', { type: 'number', min: 1, max: 200, required: true, wide: true }],
        [
          'default_hall',
          'Wspólna hala',
          { maxLength: 100, wide: true, hint: 'Puste: mecze odbędą się w halach gospodarzy.' }
        ]
      ],
      toBody: (form) => ({ ...form, ...scope }),
      submit: 'Utwórz mecze',
      done: (r) => `Dodano mecze: ${r.created}, kolejki: ${r.rounds}.`
    });

  const openMatch = () =>
    openForm({
      title: 'Dodaj mecz',
      path: '/api/matches',
      initial: {
        home_id: teams[0].id,
        away_id: teams[1].id,
        round: rounds[rounds.length - 1] || 1,
        date: todayLocal(),
        time: '18:00',
        hall: teams[0].hall
      },
      fields: [
        ['home_id', 'Gospodarz', { options: teamOptions }],
        ['away_id', 'Gość', { options: teamOptions }],
        ['date', 'Data', { type: 'date', required: true }],
        ['time', 'Godzina', { type: 'time', required: true }],
        ['round', 'Kolejka', { type: 'number', min: 1, max: 200, required: true }],
        ['hall', 'Hala', { maxLength: 100 }]
      ],
      toBody: (form) => ({ ...form, ...scope }),
      submit: 'Dodaj mecz',
      done: 'Dodano mecz.'
    });

  const openMove = (round, date) =>
    openForm({
      title: `Przełóż kolejkę ${round}`,
      intro: 'Zmieni się data wszystkich nierozegranych meczów tej kolejki. Godziny i hale zostają.',
      path: '/api/matches/move-round',
      initial: { date },
      fields: [['date', 'Nowa data', { type: 'date', required: true, wide: true }]],
      toBody: (form) => ({ ...form, ...scope, round }),
      submit: 'Przełóż',
      done: (r) => `Przełożono mecze: ${r.moved}.`
    });

  return (
    <>
      <div className="form-actions">
        <button className="btn btn-primary" onClick={openGenerator}>
          Ułóż terminarz
        </button>
        <button className="btn btn-ghost" onClick={openMatch}>
          Dodaj jeden mecz
        </button>
        {unplayed.length > 0 && (
          <button
            className="btn btn-danger"
            onClick={() =>
              ask({
                confirm: `Usunąć ${unplayed.length} nierozegranych meczów w: ${activeDivision?.name}? Rozegrane mecze zostaną.`,
                label: 'Usuń nierozegrane',
                method: 'POST',
                path: '/api/matches/clear',
                body: scope,
                done: 'Usunięto nierozegrane mecze.'
              })
            }
          >
            Usuń nierozegrane
          </button>
        )}
        <select
          className="input-control filter-select"
          aria-label="Pokaż mecze"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">Wszystkie mecze</option>
          <option value="open">Do rozegrania</option>
          <option value="done">Rozegrane</option>
        </select>
      </div>

      {visible.length === 0 && <p className="muted">Brak meczów do pokazania.</p>}
      {rounds.map((round) => {
        const list = visible.filter((m) => m.round === round);
        if (!list.length) return null;
        const open = list.filter((m) => m.status !== 'finished');
        return (
          <section key={round} className="card">
            <div className="card-header">
              <h2>Kolejka {round}</h2>
              {open.length > 0 && (
                <button className="link-btn" onClick={() => openMove(round, open[0].date)}>
                  Przełóż kolejkę
                </button>
              )}
            </div>
            {list.map((m) => (
              <MatchRow key={m.id} match={m} ctx={ctx}>
                <button className="btn btn-ghost btn-sm" onClick={() => editResult(m.id)}>
                  {m.status === 'finished' ? 'Edytuj' : 'Wynik i termin'}
                </button>
              </MatchRow>
            ))}
          </section>
        );
      })}
    </>
  );
}
