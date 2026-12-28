import { useCallback, useEffect, useState } from 'react';
import { api, formatDatePL } from '../../api';

const ROLES = [
  ['admin', 'Organizator'],
  ['fan', 'Kibic']
];

export default function Accounts({ ctx: { user, openForm, ask, notify } }) {
  const [users, setUsers] = useState(null);
  const [search, setSearch] = useState('');
  const load = useCallback(
    () =>
      api('/api/users')
        .then(setUsers)
        .catch((err) => notify(err.message, true)),
    [notify]
  );
  useEffect(() => {
    load();
  }, [load]);

  const query = search.trim().toLowerCase();
  const visible = (users || []).filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(query));

  return (
    <section className="card">
      <div className="card-header">
        <h2>Konta</h2>
        <button
          className="btn btn-primary btn-sm"
          onClick={() =>
            openForm({
              title: 'Nowe konto',
              intro: 'Organizator ma dostęp do całego panelu. Hasło przekaż tej osobie, zmieni je po zalogowaniu.',
              path: '/api/users',
              initial: { role: 'admin' },
              fields: [
                ['name', 'Imię i nazwisko', { required: true, maxLength: 80, wide: true }],
                ['email', 'E-mail', { type: 'email', required: true, maxLength: 120, wide: true }],
                ['role', 'Rola', { options: ROLES, wide: true }],
                [
                  'password',
                  'Hasło (min. 8 znaków)',
                  {
                    type: 'password',
                    autoComplete: 'new-password',
                    minLength: 8,
                    maxLength: 128,
                    required: true,
                    wide: true
                  }
                ]
              ],
              submit: 'Utwórz konto',
              done: 'Utworzono konto.',
              onSaved: load
            })
          }
        >
          Dodaj konto
        </button>
      </div>
      {users?.length > 8 && (
        <input
          type="search"
          className="input-control"
          placeholder="Szukaj po nazwisku lub e-mailu"
          aria-label="Szukaj konta"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      {!users && <p className="muted">Wczytywanie kont...</p>}
      {visible.map((u) => (
        <div key={u.id} className="list-row">
          <div className="list-main">
            <strong>{u.name}</strong>
            <div className="candidate-sub">
              {u.email} · od {formatDatePL(u.created_at.slice(0, 10))}
            </div>
          </div>
          <span className={`badge ${u.role === 'admin' ? 'badge-gold' : 'badge-muted'}`}>
            {u.role === 'admin' ? 'Organizator' : 'Kibic'}
          </span>
          {u.id === user.id ? (
            <span className="muted">To Ty</span>
          ) : (
            <div className="form-actions">
              <button
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  openForm({
                    title: u.name,
                    method: 'PUT',
                    path: `/api/users/${u.id}`,
                    initial: { role: u.role },
                    fields: [
                      ['role', 'Rola', { options: ROLES, wide: true }],
                      [
                        'password',
                        'Nowe hasło',
                        {
                          type: 'password',
                          autoComplete: 'new-password',
                          minLength: 8,
                          maxLength: 128,
                          wide: true,
                          hint: 'Puste: hasło się nie zmieni. Nowe hasło wyloguje tę osobę.'
                        }
                      ]
                    ],
                    onSaved: load
                  })
                }
              >
                Rola i hasło
              </button>
              <button
                className="btn btn-danger btn-sm"
                onClick={() =>
                  ask({
                    confirm: `Konto ${u.name} zniknie razem z oddanymi głosami.`,
                    label: 'Usuń konto',
                    method: 'DELETE',
                    path: `/api/users/${u.id}`,
                    done: 'Usunięto konto.',
                    then: load
                  })
                }
              >
                Usuń
              </button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
