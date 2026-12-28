import { FORMATS, ROUNDS, SCORING } from './options';

const STATUS = {
  active: ['Aktywny', 'badge-win'],
  archived: ['Archiwum', 'badge-muted'],
  planned: ['Planowany', 'badge-accent']
};

const RULE_FIELDS = [
  ['name', 'Nazwa sezonu', { required: true, maxLength: 60, wide: true, placeholder: 'np. Wiosna 2027' }],
  ['match_format', 'Format meczu', { options: FORMATS, wide: true }],
  ['scoring_mode', 'Punkty w tabeli', { options: SCORING, wide: true }],
  ['rounds_per_pair', 'Runda zasadnicza', { options: ROUNDS, wide: true }],
  [
    'playoff_spots',
    'Play-off',
    {
      options: [
        [4, 'Top 4'],
        [0, 'Bez play-off']
      ]
    }
  ],
  ['relegation_spots', 'Miejsca spadkowe', { type: 'number', min: 0, max: 16, required: true }]
];

const labelOf = (options, value) => options.find(([v]) => v === value)?.[1];

export default function Seasons({ ctx }) {
  const { seasons, activeSeason, divisions, allTeams, teams, teamsById, adjustments, openForm, ask, onSelectSeason } =
    ctx;

  return (
    <>
      <section className="card">
        <div className="card-header">
          <h2>Sezony</h2>
          <button
            className="btn btn-primary btn-sm"
            onClick={() =>
              openForm({
                title: 'Nowy sezon',
                path: '/api/seasons',
                initial: {
                  match_format: 'bo5',
                  scoring_mode: 'fivb',
                  rounds_per_pair: 1,
                  playoff_spots: 4,
                  relegation_spots: 0,
                  setAsActive: true
                },
                fields: [
                  ...RULE_FIELDS,
                  ['setAsActive', 'Ustaw jako aktywny, a obecny przenieś do archiwum', { type: 'checkbox' }]
                ],
                submit: 'Utwórz sezon',
                done: 'Utworzono sezon. Teraz ułóż jego terminarz.',
                onSaved: (season) => onSelectSeason(season.id)
              })
            }
          >
            Nowy sezon
          </button>
        </div>
        {seasons.map((s) => (
          <div key={s.id} className="list-row">
            <div className="list-main">
              <strong>{s.name}</strong>
              <div className="candidate-sub">
                {labelOf(FORMATS, s.match_format)} · {labelOf(SCORING, s.scoring_mode)} ·{' '}
                {labelOf(ROUNDS, s.rounds_per_pair)}
              </div>
            </div>
            <span className={`badge ${STATUS[s.status]?.[1]}`}>{STATUS[s.status]?.[0]}</span>
            <div className="form-actions">
              {s.id !== activeSeason?.id && (
                <button className="btn btn-ghost btn-sm" onClick={() => onSelectSeason(s.id)}>
                  Otwórz
                </button>
              )}
              <button
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  openForm({
                    title: s.name,
                    method: 'PUT',
                    path: `/api/seasons/${s.id}`,
                    initial: s,
                    fields: RULE_FIELDS
                  })
                }
              >
                Edytuj
              </button>
              {s.status !== 'active' && (
                <>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() =>
                      ask({
                        method: 'PUT',
                        path: `/api/seasons/${s.id}`,
                        body: { status: 'active' },
                        done: `Aktywny sezon: ${s.name}.`
                      })
                    }
                  >
                    Ustaw aktywny
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() =>
                      ask({
                        confirm: `${s.name} zniknie razem z meczami, głosami i play-offami.`,
                        label: 'Usuń sezon',
                        method: 'DELETE',
                        path: `/api/seasons/${s.id}`,
                        done: 'Usunięto sezon.'
                      })
                    }
                  >
                    Usuń
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </section>

      <section className="card">
        <div className="card-header">
          <h2>Dywizje</h2>
          <button
            className="btn btn-primary btn-sm"
            onClick={() =>
              openForm({
                title: 'Nowa dywizja',
                path: '/api/divisions',
                fields: [
                  ['name', 'Nazwa', { required: true, maxLength: 60, wide: true, placeholder: 'np. Liga Kobiet' }]
                ],
                submit: 'Dodaj dywizję',
                done: 'Dodano dywizję.'
              })
            }
          >
            Nowa dywizja
          </button>
        </div>
        {divisions.map((d) => (
          <div key={d.id} className="list-row">
            <div className="list-main">
              <strong>{d.name}</strong>
              <div className="candidate-sub">Drużyny: {allTeams.filter((t) => t.division_id === d.id).length}</div>
            </div>
            <div className="form-actions">
              <button
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  openForm({
                    title: 'Zmień nazwę dywizji',
                    method: 'PUT',
                    path: `/api/divisions/${d.id}`,
                    initial: d,
                    fields: [['name', 'Nazwa', { required: true, maxLength: 60, wide: true }]]
                  })
                }
              >
                Zmień nazwę
              </button>
              <button
                className="btn btn-danger btn-sm"
                onClick={() =>
                  ask({
                    confirm: `Dywizja ${d.name} zniknie razem z jej zgłoszeniami i meczami z archiwum.`,
                    label: 'Usuń dywizję',
                    method: 'DELETE',
                    path: `/api/divisions/${d.id}`,
                    done: 'Usunięto dywizję.'
                  })
                }
              >
                Usuń
              </button>
            </div>
          </div>
        ))}
      </section>

      <section className="card">
        <div className="card-header">
          <h2>Kary i bonusy punktowe</h2>
          {teams.length > 0 && (
            <button
              className="btn btn-primary btn-sm"
              onClick={() =>
                openForm({
                  title: 'Zmień punkty drużyny',
                  path: '/api/adjustments',
                  initial: { team_id: teams[0].id, points: -1 },
                  fields: [
                    ['team_id', 'Drużyna', { options: teams.map((t) => [t.id, t.name]), wide: true }],
                    [
                      'points',
                      'Punkty',
                      {
                        type: 'number',
                        min: -100,
                        max: 100,
                        required: true,
                        wide: true,
                        hint: 'Minus to kara, np. -3.'
                      }
                    ],
                    ['reason', 'Powód', { required: true, maxLength: 200, wide: true, hint: 'Pojawi się pod tabelą.' }]
                  ],
                  toBody: (form) => ({ ...form, season_id: activeSeason?.id }),
                  done: 'Zmieniono punkty w tabeli.'
                })
              }
            >
              Dodaj
            </button>
          )}
        </div>
        {adjustments.length === 0 && <p className="muted">Brak kar i bonusów w tym sezonie.</p>}
        {adjustments.map((a) => (
          <div key={a.id} className="list-row">
            <div className="list-main">
              <strong>{teamsById[a.team_id]?.name}</strong>
              <div className="candidate-sub">{a.reason}</div>
            </div>
            <span className={`badge ${a.points < 0 ? 'badge-loss' : 'badge-win'}`}>
              {a.points > 0 ? `+${a.points}` : a.points} pkt
            </span>
            <button
              className="btn btn-danger btn-sm"
              onClick={() =>
                ask({
                  confirm: 'Punkty w tabeli wrócą do poprzedniego stanu.',
                  method: 'DELETE',
                  path: `/api/adjustments/${a.id}`,
                  done: 'Przywrócono punkty.'
                })
              }
            >
              Usuń
            </button>
          </div>
        ))}
      </section>
    </>
  );
}
