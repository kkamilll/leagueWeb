import { formatDatePL } from '../../api';

const NEWS_FIELDS = [
  ['title', 'Tytuł', { required: true, maxLength: 120, wide: true }],
  ['category', 'Kategoria', { options: ['Komunikat', 'Zapowiedź', 'Relacja', 'MVP'], wide: true }],
  ['body', 'Treść', { type: 'textarea', rows: 7, required: true, maxLength: 1000, wide: true }]
];
const SPONSOR_FIELDS = [
  ['name', 'Nazwa', { required: true, maxLength: 60, wide: true }],
  ['tier', 'Ranga', { options: ['Sponsor Główny', 'Partner Techniczny', 'Partner Medyczny', 'Partner'] }],
  ['color', 'Kolor', { type: 'color' }],
  ['website', 'Strona WWW', { type: 'url', placeholder: 'https://', wide: true }]
];

export function News({ ctx: { news, openForm, ask } }) {
  return (
    <section className="card">
      <div className="card-header">
        <h2>Aktualności</h2>
        <button
          className="btn btn-primary btn-sm"
          onClick={() =>
            openForm({
              title: 'Nowa aktualność',
              path: '/api/news',
              initial: { category: 'Komunikat' },
              fields: NEWS_FIELDS,
              submit: 'Opublikuj',
              done: 'Opublikowano aktualność.'
            })
          }
        >
          Dodaj
        </button>
      </div>
      {news.length === 0 && <p className="muted">Brak aktualności. Pierwsza pojawi się na stronie głównej.</p>}
      {news.map((n) => (
        <div key={n.id} className="list-row">
          <div className="list-main">
            <strong>{n.title}</strong>
            <div className="candidate-sub">
              {n.category} · {formatDatePL(n.created_at.slice(0, 10))} · {n.author_name}
            </div>
          </div>
          <div className="form-actions">
            <button
              className="btn btn-ghost btn-sm"
              onClick={() =>
                openForm({
                  title: 'Edytuj aktualność',
                  method: 'PUT',
                  path: `/api/news/${n.id}`,
                  initial: n,
                  fields: NEWS_FIELDS
                })
              }
            >
              Edytuj
            </button>
            <button
              className="btn btn-danger btn-sm"
              onClick={() =>
                ask({
                  confirm: `Aktualność „${n.title}” zniknie ze strony.`,
                  method: 'DELETE',
                  path: `/api/news/${n.id}`,
                  done: 'Usunięto aktualność.'
                })
              }
            >
              Usuń
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}

export function Sponsors({ ctx: { sponsors, openForm, ask } }) {
  return (
    <section className="card">
      <div className="card-header">
        <h2>Sponsorzy</h2>
        <button
          className="btn btn-primary btn-sm"
          onClick={() =>
            openForm({
              title: 'Dodaj sponsora',
              path: '/api/sponsors',
              initial: { tier: 'Partner', color: '#38bdf8' },
              fields: SPONSOR_FIELDS,
              submit: 'Dodaj sponsora',
              done: 'Dodano sponsora.'
            })
          }
        >
          Dodaj
        </button>
      </div>
      {sponsors.length === 0 && <p className="muted">Brak sponsorów.</p>}
      {sponsors.map((s) => (
        <div key={s.id} className="list-row">
          <div className="list-main">
            <strong>{s.name}</strong>
            <div className="candidate-sub">{[s.tier, s.website].filter(Boolean).join(' · ')}</div>
          </div>
          <div className="form-actions">
            <button
              className="btn btn-ghost btn-sm"
              onClick={() =>
                openForm({
                  title: s.name,
                  method: 'PUT',
                  path: `/api/sponsors/${s.id}`,
                  initial: s,
                  fields: SPONSOR_FIELDS
                })
              }
            >
              Edytuj
            </button>
            <button
              className="btn btn-danger btn-sm"
              onClick={() =>
                ask({
                  confirm: `${s.name} zniknie ze strony głównej.`,
                  method: 'DELETE',
                  path: `/api/sponsors/${s.id}`,
                  done: 'Usunięto sponsora.'
                })
              }
            >
              Usuń
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}

export function Applications({ ctx: { applications, divisions, ask } }) {
  return (
    <section className="card">
      <div className="card-header">
        <h2>Zgłoszenia drużyn</h2>
      </div>
      {applications.length === 0 && (
        <p className="muted">Brak zgłoszeń. Kapitanowie wysyłają je przyciskiem „Zgłoś drużynę” na stronie.</p>
      )}
      {applications.map((a) => (
        <div key={a.id} className="list-row">
          <div className="list-main">
            <strong>
              {a.team_name} ({a.short_name})
            </strong>
            <div className="candidate-sub">
              {divisions.find((d) => d.id === a.division_id)?.name} · {a.captain_name} ·{' '}
              <a className="text-link" href={`mailto:${a.contact_email}`}>
                {a.contact_email}
              </a>
              {a.contact_phone && ` · ${a.contact_phone}`}
            </div>
            {a.note && <p className="muted">{a.note}</p>}
          </div>
          <span className={`badge ${a.status === 'approved' ? 'badge-win' : 'badge-gold'}`}>
            {a.status === 'approved' ? 'Przyjęte' : 'Nowe'}
          </span>
          <div className="form-actions">
            {a.status !== 'approved' && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() =>
                  ask({
                    method: 'POST',
                    path: `/api/applications/${a.id}/approve`,
                    done: `${a.team_name} jest w lidze. Kontakt do kapitana zapisał się przy drużynie.`
                  })
                }
              >
                Przyjmij
              </button>
            )}
            <button
              className="btn btn-danger btn-sm"
              onClick={() =>
                ask({
                  confirm: `Usunąć zgłoszenie ${a.team_name}?`,
                  method: 'DELETE',
                  path: `/api/applications/${a.id}`,
                  done: 'Usunięto zgłoszenie.'
                })
              }
            >
              Usuń
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
