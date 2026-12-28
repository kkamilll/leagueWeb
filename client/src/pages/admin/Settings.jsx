import { useEffect, useState } from 'react';
import { IS_DEMO } from '../../api';
import { FormFields } from '../../components/FormModal';
import { FORMATS, ROUNDS, SCORING } from './options';

const FIELDS = [
  ['logo', 'Logo ligi', { type: 'logo', wide: true }],
  ['name', 'Nazwa ligi', { required: true, maxLength: 80, wide: true }],
  ['subtitle', 'Opis na stronie głównej', { type: 'textarea', rows: 3, maxLength: 400, wide: true }],
  ['city', 'Gdzie gracie', { maxLength: 120, wide: true, placeholder: 'Miasto lub hale' }],
  ['contact_email', 'E-mail biura', { type: 'email', maxLength: 120 }],
  ['contact_phone', 'Telefon', { type: 'tel', maxLength: 40 }],
  ['primary_color', 'Kolor główny', { type: 'color' }],
  ['accent_color', 'Kolor dodatkowy', { type: 'color' }],
  [
    'rules',
    'Regulamin',
    { type: 'textarea', rows: 10, maxLength: 10000, wide: true, hint: 'Widoczny na stronie głównej.' }
  ],
  ['require_login_to_vote', 'Głosowanie na MVP tylko po zalogowaniu', { type: 'checkbox' }]
];

const PALETTES = [
  ['Pomarańcz i błękit', '#f59e0b', '#38bdf8'],
  ['Bordo i złoto', '#7d1f2f', '#e3a72f'],
  ['Zieleń i limonka', '#1f5a3d', '#c3d14b'],
  ['Granat i pomarańcz', '#233a66', '#f08a3c'],
  ['Śliwka i róż', '#54305f', '#eb8fa8'],
  ['Grafit i czerwień', '#33373d', '#e2574c']
];

export default function Settings({ ctx }) {
  const { league, ask, openForm, notify, onNewLeague } = ctx;
  const [form, setForm] = useState(league);
  useEffect(() => setForm(league), [league]);

  return (
    <>
      <section className="card">
        <div className="card-header">
          <h2>Dane i wygląd ligi</h2>
        </div>
        <form
          className="edit-form"
          onSubmit={(e) => {
            e.preventDefault();
            ask({ method: 'PUT', path: '/api/league', body: form, done: 'Zapisano ustawienia.' });
          }}
        >
          <div className="form-group wide">
            <span>Gotowe zestawy kolorów</span>
            <div className="palettes">
              {PALETTES.map(([label, primary, accent]) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={form.primary_color === primary && form.accent_color === accent}
                  onClick={() => setForm({ ...form, primary_color: primary, accent_color: accent })}
                >
                  <span style={{ background: `linear-gradient(90deg, ${primary} 65%, ${accent} 65%)` }} />
                  {label}
                </button>
              ))}
            </div>
            <small className="muted">Wybierz zestaw i zapisz ustawienia. Własne kolory ustawisz niżej.</small>
          </div>
          <FormFields fields={FIELDS} form={form} setForm={setForm} notify={notify} />
          <div className="wide">
            <button type="submit" className="btn btn-primary">
              Zapisz ustawienia
            </button>
          </div>
        </form>
      </section>

      <section className="card">
        <h2>Zacznij nową ligę</h2>
        <p className="muted" style={{ margin: '0.4rem 0 1rem' }}>
          Usuwa wszystkie drużyny, mecze, sezony, aktualności i sponsorów, żeby zacząć od pustej ligi. Konta i kolory
          zostają.{!IS_DEMO && ' Kopia obecnych danych zapisze się na serwerze w katalogu „backup” obok bazy.'}
        </p>
        <button
          className="btn btn-danger"
          onClick={() =>
            openForm({
              title: 'Nowa liga',
              intro: 'Obecne dane ligi zostaną usunięte.',
              path: '/api/league/reset',
              initial: { match_format: 'bo5', scoring_mode: 'fivb', rounds_per_pair: 1 },
              fields: [
                ['name', 'Nazwa ligi', { required: true, maxLength: 80, wide: true }],
                [
                  'season',
                  'Pierwszy sezon',
                  { required: true, maxLength: 60, wide: true, placeholder: 'np. Wiosna 2027' }
                ],
                [
                  'divisions',
                  'Dywizje',
                  {
                    type: 'textarea',
                    rows: 3,
                    required: true,
                    wide: true,
                    placeholder: '1. Liga\nLiga Kobiet',
                    hint: 'Każda w osobnym wierszu.'
                  }
                ],
                ['match_format', 'Format meczu', { options: FORMATS, wide: true }],
                ['scoring_mode', 'Punkty w tabeli', { options: SCORING }],
                ['rounds_per_pair', 'Runda zasadnicza', { options: ROUNDS }],
                ['confirm', 'Wpisz USUŃ, aby potwierdzić', { required: true, wide: true, autoComplete: 'off' }]
              ],
              toBody: (f) => ({ ...f, divisions: f.divisions.split('\n'), confirm: f.confirm.trim().toUpperCase() }),
              submit: 'Usuń dane i utwórz ligę',
              danger: true,
              done: (r) => `Nowa liga gotowa.${r.backup ? ` Kopia poprzedniej: ${r.backup}` : ''}`,
              onSaved: onNewLeague
            })
          }
        >
          Zacznij nową ligę
        </button>
      </section>
    </>
  );
}
