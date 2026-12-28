import TeamCrest from '../../components/TeamCrest';
import { parsePlayers, parseTeams, POSITIONS } from '../../utils/ui';

export default function Teams({ ctx }) {
  const { teams, allTeams, divisions, players, activeDivision, activeDivisionId, openForm, ask } = ctx;

  const teamFields = [
    ['logo', 'Logo', { type: 'logo', wide: true }],
    ['name', 'Nazwa', { required: true, maxLength: 60, wide: true }],
    ['short', 'Skrót (do 4 liter)', { required: true, maxLength: 4 }],
    ['color', 'Kolor', { type: 'color' }],
    ['division_id', 'Dywizja', { options: divisions.map((d) => [d.id, d.name]), wide: true }],
    ['coach', 'Trener lub kapitan', { maxLength: 60 }],
    ['founded', 'Rok założenia', { type: 'number', min: 1900, max: 2100 }],
    ['hall', 'Hala domowa', { maxLength: 100, wide: true }],
    ['motto', 'Motto', { maxLength: 140, wide: true }],
    ['contact_email', 'E-mail kontaktowy', { type: 'email', maxLength: 120, hint: 'Widzi go tylko organizator.' }],
    ['contact_phone', 'Telefon', { type: 'tel', maxLength: 40 }]
  ];
  const playerFields = [
    ['name', 'Imię i nazwisko', { required: true, maxLength: 80, wide: true }],
    ['team_id', 'Drużyna', { options: allTeams.map((t) => [t.id, t.name]), wide: true }],
    ['number', 'Numer', { type: 'number', min: 0, max: 99, required: true }],
    ['height', 'Wzrost (cm)', { type: 'number', min: 120, max: 240 }],
    ['position', 'Pozycja', { options: [['', 'Nie podano'], ...POSITIONS], wide: true }]
  ];

  const editTeam = (team) =>
    openForm({ title: team.name, method: 'PUT', path: `/api/teams/${team.id}`, initial: team, fields: teamFields });

  const editPlayer = (p) =>
    openForm({
      title: p.name,
      intro: 'Punkty, asy i bloki poniżej doliczają się do statystyk wpisanych przy meczach.',
      method: 'PUT',
      path: `/api/players/${p.id}`,
      initial: { ...p, ...p.base, height: p.height || '' },
      fields: [
        ...playerFields,
        ['points', 'Dodatkowe punkty', { type: 'number', min: 0, max: 100000, required: true, wide: true }],
        ['aces', 'Dodatkowe asy', { type: 'number', min: 0, max: 100000, required: true }],
        ['blocks', 'Dodatkowe bloki', { type: 'number', min: 0, max: 100000, required: true }]
      ]
    });

  const addPlayer = (team, roster) => {
    let number = 1;
    while (roster.some((p) => p.number === number)) number++;
    openForm({
      title: 'Dodaj zawodnika',
      path: '/api/players',
      initial: { team_id: team.id, number },
      fields: playerFields,
      submit: 'Dodaj zawodnika',
      done: 'Dodano zawodnika.'
    });
  };

  const importPlayers = (team) =>
    openForm({
      title: `Wklej skład: ${team.name}`,
      intro: 'Jeden zawodnik w wierszu. Wystarczy imię i nazwisko; numer, pozycja i wzrost są opcjonalne.',
      path: '/api/players/import',
      fields: [
        [
          'text',
          'Lista zawodników',
          {
            type: 'textarea',
            rows: 10,
            required: true,
            wide: true,
            placeholder: '7; Jan Nowak; Libero; 185\n11; Piotr Zieliński; Atakujący'
          }
        ]
      ],
      toBody: ({ text }) => ({ team_id: team.id, rows: parsePlayers(text) }),
      submit: 'Dodaj zawodników',
      done: (r) => `Dodano zawodników: ${r.created}.`
    });

  return (
    <>
      <div className="form-actions">
        <button
          className="btn btn-primary"
          onClick={() =>
            openForm({
              title: 'Dodaj drużynę',
              path: '/api/teams',
              initial: { division_id: activeDivisionId, color: '#2f6f9f', founded: new Date().getFullYear() },
              fields: teamFields,
              submit: 'Dodaj drużynę',
              done: 'Dodano drużynę.'
            })
          }
        >
          Dodaj drużynę
        </button>
        <button
          className="btn btn-ghost"
          onClick={() =>
            openForm({
              title: 'Wklej listę drużyn',
              intro: `Jedna drużyna w wierszu, trafi do: ${activeDivision?.name}. Wystarczy sama nazwa.`,
              path: '/api/teams/import',
              fields: [
                [
                  'text',
                  'Nazwa; skrót; trener; hala',
                  {
                    type: 'textarea',
                    rows: 10,
                    required: true,
                    wide: true,
                    placeholder: 'Iskra Volley; ISK; Anna Nowak; Hala nr 2\nOrkan'
                  }
                ]
              ],
              toBody: ({ text }) => ({ division_id: activeDivisionId, rows: parseTeams(text) }),
              submit: 'Dodaj drużyny',
              done: (r) => `Dodano drużyny: ${r.created}.`
            })
          }
        >
          Wklej listę
        </button>
      </div>

      {teams.length === 0 && <p className="muted">Nie ma jeszcze drużyn w: {activeDivision?.name}.</p>}
      <div className="roster-grid">
        {teams.map((team) => {
          const roster = players.filter((p) => p.team_id === team.id);
          return (
            <section key={team.id} className="roster-card">
              <div className="roster-head">
                <TeamCrest team={team} />
                <div className="list-main">
                  <h3>{team.name}</h3>
                  <div className="candidate-sub">
                    {[team.coach, team.contact_phone, team.contact_email].filter(Boolean).join(' · ') ||
                      'Brak kontaktu'}
                  </div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => editTeam(team)}>
                  Edytuj
                </button>
              </div>
              <ul className="roster-list">
                {roster.map((p) => (
                  <li key={p.id}>
                    <button className="roster-edit" onClick={() => editPlayer(p)}>
                      <b>{p.number}</b> {p.name} <span className="muted">{p.position}</span>
                    </button>
                    <button
                      className="roster-remove"
                      aria-label={`Usuń zawodnika ${p.name}`}
                      onClick={() =>
                        ask({
                          confirm: `${p.name} zniknie ze składu razem ze statystykami i głosami.`,
                          label: 'Usuń zawodnika',
                          method: 'DELETE',
                          path: `/api/players/${p.id}`,
                          done: 'Usunięto zawodnika.'
                        })
                      }
                    >
                      ×
                    </button>
                  </li>
                ))}
                {roster.length === 0 && <li className="muted">Skład jest pusty.</li>}
              </ul>
              <div className="form-actions roster-foot">
                <button className="link-btn" onClick={() => addPlayer(team, roster)}>
                  Dodaj zawodnika
                </button>
                <button className="link-btn" onClick={() => importPlayers(team)}>
                  Wklej skład
                </button>
                <button
                  className="link-btn link-danger"
                  onClick={() =>
                    ask({
                      confirm: `${team.name} zniknie razem z zawodnikami i wszystkimi meczami, także z poprzednich sezonów.`,
                      label: 'Usuń drużynę',
                      method: 'DELETE',
                      path: `/api/teams/${team.id}`,
                      done: 'Usunięto drużynę.'
                    })
                  }
                >
                  Usuń drużynę
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
