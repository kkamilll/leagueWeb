import { formatDatePL } from '../../api';
import { todayLocal } from '../../utils/ui';
import MatchRow from './MatchRow';

export default function Overview({ ctx }) {
  const { league, activeSeason, activeDivision, teams, players, matches, applications, go, editResult } = ctx;
  const today = todayLocal();
  const finished = matches.filter((m) => m.status === 'finished');
  const byDate = (a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
  const waiting = matches.filter((m) => m.status === 'scheduled' && m.date < today).sort(byDate);
  const postponed = matches.filter((m) => m.status === 'postponed');
  const upcoming = matches.filter((m) => m.status === 'scheduled' && m.date >= today).sort(byDate);
  const pending = applications.filter((a) => a.status === 'pending').length;
  const emptyTeams = teams.filter((t) => !players.some((p) => p.team_id === t.id));

  const steps = [
    ['Uzupełnij kontakt do biura ligi', Boolean(league.contact_email || league.contact_phone), 'settings'],
    ['Dodaj co najmniej dwie drużyny', teams.length >= 2, 'teams'],
    ['Wpisz składy wszystkich drużyn', teams.length > 0 && emptyTeams.length === 0, 'teams'],
    ['Ułóż terminarz', matches.length > 0, 'schedule'],
    ['Wpisz pierwszy wynik', finished.length > 0, 'results']
  ];
  const ready = steps.every(([, isDone]) => isDone);

  return (
    <>
      <div className="stat-strip">
        {[
          [teams.length, 'Drużyny', 'teams'],
          [players.length, 'Zawodnicy', 'teams'],
          [`${finished.length}/${matches.length}`, 'Rozegrane mecze', 'schedule'],
          [pending, 'Nowe zgłoszenia', 'applications']
        ].map(([value, label, section]) => (
          <button key={label} className="stat-tile" onClick={() => go(section)}>
            <span className="stat-pill-value">{value}</span>
            <span className="stat-pill-label">{label}</span>
          </button>
        ))}
      </div>

      {!ready && (
        <section className="card">
          <div className="card-header">
            <h2>Przygotowanie ligi</h2>
            <span className="muted">
              {steps.filter(([, isDone]) => isDone).length} z {steps.length}
            </span>
          </div>
          <ul className="checklist">
            {steps.map(([label, isDone, section]) => (
              <li key={label} className={isDone ? 'done' : ''}>
                <span className="check-mark" aria-hidden="true">
                  {isDone ? '✓' : ''}
                </span>
                <span>{label}</span>
                {!isDone && (
                  <button className="btn btn-ghost btn-sm" onClick={() => go(section)}>
                    Przejdź
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(waiting.length > 0 || postponed.length > 0) && (
        <section className="card">
          <div className="card-header">
            <h2>Wymagają uwagi</h2>
          </div>
          {[...waiting, ...postponed].map((m) => (
            <MatchRow key={m.id} match={m} ctx={ctx}>
              <button className="btn btn-primary btn-sm" onClick={() => editResult(m.id)}>
                {m.status === 'postponed' ? 'Ustal termin' : 'Wpisz wynik'}
              </button>
            </MatchRow>
          ))}
        </section>
      )}

      <section className="card">
        <div className="card-header">
          <h2>Najbliższe mecze</h2>
          <button className="link-btn" onClick={() => go('schedule')}>
            Cały terminarz
          </button>
        </div>
        {upcoming.length === 0 && <p className="muted">Nie ma zaplanowanych meczów w: {activeDivision?.name}.</p>}
        {upcoming.slice(0, 6).map((m) => (
          <MatchRow key={m.id} match={m} ctx={ctx}>
            <button className="btn btn-ghost btn-sm" onClick={() => editResult(m.id)}>
              Edytuj
            </button>
          </MatchRow>
        ))}
        {upcoming.length > 0 && (
          <p className="muted" style={{ marginTop: '0.8rem' }}>
            {activeSeason?.name} kończy się {formatDatePL(upcoming[upcoming.length - 1].date)}.
          </p>
        )}
      </section>
    </>
  );
}
