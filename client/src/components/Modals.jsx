import { useEffect, useState } from 'react';
import TeamCrest from './TeamCrest';
import { api, formatDatePL, setToken } from '../api';

/** Shared modal shell: closes on Escape / backdrop click and locks page scroll while open. */
function ModalShell({ onClose, small = false, labelledBy, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal-dialog ${small ? 'modal-dialog-sm' : ''}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
        {children}
      </div>
    </div>
  );
}

export function TeamModal({ team, standingsRow, rank, roster, matches, teamsById, onClose, onOpenPlayer }) {
  if (!team) return null;
  return (
    <ModalShell onClose={onClose}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <TeamCrest team={team} size="lg" />
            <div>
              <h2>{team.name}</h2>
              <div className="muted">
                Trener: {team.coach || '—'} · Hala: {team.hall || '—'}
              </div>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Zamknij">
            &times;
          </button>
        </div>

        <div className="modal-body">
          <div className="hero-stats">
            <div className="stat-pill">
              <div className="stat-pill-value">#{rank || '-'}</div>
              <div className="stat-pill-label">Pozycja</div>
            </div>
            <div className="stat-pill">
              <div className="stat-pill-value">{standingsRow?.points ?? 0}</div>
              <div className="stat-pill-label">Punktów</div>
            </div>
            <div className="stat-pill">
              <div className="stat-pill-value">
                {standingsRow?.wins ?? 0}-{standingsRow?.losses ?? 0}
              </div>
              <div className="stat-pill-label">Wygrane-Porażki</div>
            </div>
            <div className="stat-pill">
              <div className="stat-pill-value">
                {standingsRow?.setsWon ?? 0}:{standingsRow?.setsLost ?? 0}
              </div>
              <div className="stat-pill-label">Sety</div>
            </div>
          </div>

          <div>
            <h3 style={{ marginBottom: '0.6rem' }}>Skład drużyny ({roster.length})</h3>
            <div className="table-responsive">
              <table className="simple-table clickable-rows">
                <thead>
                  <tr>
                    <th>Nr</th>
                    <th>Zawodnik</th>
                    <th>Pozycja</th>
                    <th>Wzrost</th>
                    <th>Pkt</th>
                  </tr>
                </thead>
                <tbody>
                  {roster.map((p) => (
                    <tr key={p.id} onClick={() => onOpenPlayer(p.id)}>
                      <td>
                        <strong>#{p.number}</strong>
                      </td>
                      <td>{p.name}</td>
                      <td>{p.position}</td>
                      <td>{p.height} cm</td>
                      <td>{p.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 style={{ marginBottom: '0.6rem' }}>Mecze drużyny</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {matches.length === 0 && <p className="muted">Brak meczów w tym sezonie.</p>}
              {[...matches].sort((x, y) => `${x.date} ${x.time}`.localeCompare(`${y.date} ${y.time}`)).map((m) => {
                const h = teamsById[m.homeId];
                const a = teamsById[m.awayId];
                return (
                  <div className="mini-mvp-row" key={m.id} style={{ cursor: 'default' }}>
                    <div>
                      <strong>
                        {h?.short} vs {a?.short}
                      </strong>
                      <div className="candidate-sub">
                        Kol. {m.round} · {formatDatePL(m.date)} · {m.time}
                      </div>
                    </div>
                    <span className={`badge ${m.status === 'finished' ? 'badge-gold' : 'badge-accent'}`}>
                      {m.status === 'finished' ? `${m.score.home} : ${m.score.away}` : 'Nadchodzący'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
    </ModalShell>
  );
}

export function PlayerModal({ player, onClose, onOpenTeam }) {
  if (!player) return null;
  return (
    <ModalShell onClose={onClose}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <TeamCrest team={player.team} size="lg" />
            <div>
              <h2>
                #{player.number} {player.name}
              </h2>
              <div className="muted">
                {player.team?.name} · {player.position} · {player.height} cm
              </div>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Zamknij">
            &times;
          </button>
        </div>

        <div className="modal-body">
          <div className="hero-stats">
            <div className="stat-pill">
              <div className="stat-pill-value">{player.points}</div>
              <div className="stat-pill-label">Zdobyte punkty</div>
            </div>
            <div className="stat-pill">
              <div className="stat-pill-value">{player.aces}</div>
              <div className="stat-pill-label">Asy serwisowe</div>
            </div>
            <div className="stat-pill">
              <div className="stat-pill-value">{player.blocks}</div>
              <div className="stat-pill-label">Bloki punktowe</div>
            </div>
            <div className="stat-pill">
              <div className="stat-pill-value">★ {player.mvpAwards}</div>
              <div className="stat-pill-label">MVP ({player.fanVotes} gł.)</div>
            </div>
          </div>

          <div className="form-actions">
            <button className="btn btn-secondary" onClick={() => onOpenTeam(player.team_id)}>
              Zobacz drużynę
            </button>
          </div>
        </div>
    </ModalShell>
  );
}

export function AuthModal({ isProd, onClose, onAuthSuccess, notify }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState(isProd ? '' : 'admin@liga.pl');
  const [password, setPassword] = useState(isProd ? '' : 'admin123');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { email, password } : { name, email, password };
      const res = await api(endpoint, { method: 'POST', body });
      setToken(res.token);
      onAuthSuccess(res.user);
      notify(mode === 'login' ? `Zalogowano jako ${res.user.name}` : `Utworzono konto: ${res.user.name}`);
      onClose();
    } catch (err) {
      notify(err.message, true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <ModalShell onClose={onClose} small>
        <div className="modal-header">
          <div>
            <span className="kicker">Konto użytkownika</span>
            <h2>{mode === 'login' ? 'Logowanie' : 'Rejestracja kibica'}</h2>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Zamknij">
            &times;
          </button>
        </div>

        <div className="modal-body">
          <div className="admin-subnav">
            <button
              type="button"
              className={`subnav-btn ${mode === 'login' ? 'active' : ''}`}
              onClick={() => setMode('login')}
            >
              Mam już konto
            </button>
            <button
              type="button"
              className={`subnav-btn ${mode === 'register' ? 'active' : ''}`}
              onClick={() => {
                setMode('register');
                setEmail('');
                setPassword('');
              }}
            >
              Załóż konto
            </button>
          </div>

          <form className="admin-form" onSubmit={handleSubmit}>
            {mode === 'register' && (
              <div className="form-group">
                <label>Imię i nazwisko</label>
                <input
                  className="input-control"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="np. Jan Kowalski"
                  required
                />
              </div>
            )}
            <div className="form-group">
              <label>E-mail</label>
              <input
                type="email"
                className="input-control"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label>Hasło</label>
              <input
                type="password"
                className="input-control"
                minLength={mode === 'register' ? 8 : undefined}
                maxLength={128}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder={mode === 'register' ? 'Min. 8 znaków' : ''}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Przetwarzanie...' : mode === 'login' ? 'Zaloguj się' : 'Zarejestruj się'}
            </button>
          </form>

          {mode === 'login' && !isProd && (
            <div className="stat-pill" style={{ fontSize: '0.8rem' }}>
              <strong>Konta testowe (tryb lokalny):</strong>
              <div className="muted">Admin (Organizator): admin@liga.pl / admin123</div>
              <div className="muted">Kibic: kibic@liga.pl / kibic123</div>
            </div>
          )}
        </div>
    </ModalShell>
  );
}

export function ApplyTeamModal({ divisions, activeDivisionId, onClose, notify }) {
  const [form, setForm] = useState({
    division_id: activeDivisionId || divisions[0]?.id || 1,
    team_name: '',
    short_name: '',
    captain_name: '',
    contact_email: '',
    contact_phone: '',
    note: ''
  });
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await api('/api/applications', { method: 'POST', body: form });
      notify('Zgłoszenie wysłane! Organizator wkrótce je rozpatrzy.');
      onClose();
    } catch (err) {
      notify(err.message, true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell onClose={onClose} small>
        <div className="modal-header">
          <div>
            <span className="kicker">Rejestracja zespołu</span>
            <h2>Zgłoś drużynę do ligi</h2>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Zamknij">
            &times;
          </button>
        </div>
        <div className="modal-body">
          <form className="admin-form" onSubmit={handleSubmit}>
            <div className="form-group">
              <label>Dywizja:</label>
              <select
                className="input-control"
                value={form.division_id}
                onChange={(e) => setForm({ ...form, division_id: Number(e.target.value) })}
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
                  value={form.team_name}
                  onChange={(e) => setForm({ ...form, team_name: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Skrót (3 lit.):</label>
                <input
                  className="input-control"
                  maxLength={4}
                  value={form.short_name}
                  onChange={(e) => setForm({ ...form, short_name: e.target.value })}
                  placeholder="np. ISK"
                  required
                />
              </div>
            </div>
            <div className="form-group">
              <label>Kapitan / Osoba kontaktowa:</label>
              <input
                className="input-control"
                value={form.captain_name}
                onChange={(e) => setForm({ ...form, captain_name: e.target.value })}
                required
              />
            </div>
            <div className="form-row-2">
              <div className="form-group">
                <label>E-mail:</label>
                <input
                  type="email"
                  className="input-control"
                  value={form.contact_email}
                  onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Telefon:</label>
                <input
                  className="input-control"
                  value={form.contact_phone}
                  onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
                />
              </div>
            </div>
            <div className="form-group">
              <label>Uwagi (opcjonalnie):</label>
              <textarea
                className="input-control"
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                placeholder="Preferowane godziny gry, doświadczenie..."
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Wysyłanie...' : 'Wyślij zgłoszenie'}
            </button>
          </form>
        </div>
    </ModalShell>
  );
}
