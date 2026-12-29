import { useEffect, useRef, useState } from 'react';
import TeamCrest from './TeamCrest';
import { api, formatDatePL, IS_DEMO, setToken } from '../api';
import { pressable } from '../utils/ui';

/** Shared modal shell: closes on Escape / backdrop click and locks page scroll while open. */
export function ModalShell({ onClose, small = false, label, children }) {
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement;
    const dialog = dialogRef.current;
    if (!dialog.contains(document.activeElement)) dialog.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') closeRef.current();
      if (e.key !== 'Tab') return;
      const items = [...dialog.querySelectorAll('button, input, select, textarea, a[href], [tabindex="0"]')].filter(
        (el) => !el.disabled
      );
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge || document.activeElement === dialog) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      opener?.focus?.();
    };
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className={`modal-dialog ${small ? 'modal-dialog-sm' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        ref={dialogRef}
      >
        {children}
      </div>
    </div>
  );
}

export function TeamModal({ team, standingsRow, rank, roster, matches, teamsById, onClose, onOpenPlayer }) {
  if (!team) return null;
  return (
    <ModalShell onClose={onClose} label={team.name}>
      <div className="modal-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <TeamCrest team={team} size="lg" />
          <div>
            <h2>{team.name}</h2>
            <div className="muted">
              Trener: {team.coach || '-'} · Hala: {team.hall || '-'}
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
                  <tr key={p.id} {...pressable(() => onOpenPlayer(p.id))}>
                    <td>
                      <strong>#{p.number}</strong>
                    </td>
                    <td>{p.name}</td>
                    <td>{p.position || '-'}</td>
                    <td>{p.height ? `${p.height} cm` : '-'}</td>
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
            {[...matches]
              .sort((x, y) => `${x.date} ${x.time}`.localeCompare(`${y.date} ${y.time}`))
              .map((m) => {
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
                      {m.status === 'finished'
                        ? `${m.score.home} : ${m.score.away}${m.walkover ? ' w.o.' : ''}`
                        : m.status === 'postponed'
                          ? 'Przełożony'
                          : 'Nadchodzący'}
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
    <ModalShell onClose={onClose} label={player.name}>
      <div className="modal-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <TeamCrest team={player.team} size="lg" />
          <div>
            <h2>
              #{player.number} {player.name}
            </h2>
            <div className="muted">
              {[player.team?.name, player.position, player.height > 0 && `${player.height} cm`]
                .filter(Boolean)
                .join(' · ')}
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
      onAuthSuccess();
      notify(mode === 'login' ? `Zalogowano jako ${res.user.name}` : `Utworzono konto: ${res.user.name}`);
      onClose();
    } catch (err) {
      notify(err.message, true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <ModalShell onClose={onClose} label="Konto" small>
      <div className="modal-header">
        <div>
          <h2>{mode === 'login' ? 'Logowanie' : 'Załóż konto kibica'}</h2>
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
            <label className="form-group">
              <span>Imię i nazwisko</span>
              <input
                className="input-control"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="np. Jan Kowalski"
                required
              />
            </label>
          )}
          <label className="form-group">
            <span>E-mail</span>
            <input
              type="email"
              className="input-control"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="form-group">
            <span>Hasło</span>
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
          </label>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Przetwarzanie...' : mode === 'login' ? 'Zaloguj się' : 'Zarejestruj się'}
          </button>
        </form>

        {mode === 'register' && IS_DEMO && (
          <p className="muted">
            To wersja demo: konto istnieje tylko w tej przeglądarce. Nie wpisuj swojego prawdziwego hasła.
          </p>
        )}

        {mode === 'login' && !isProd && (
          <div className="stat-pill" style={{ fontSize: '0.8rem' }}>
            <strong>{IS_DEMO ? 'Konta demo:' : 'Konta testowe (tylko lokalnie):'}</strong>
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
    <ModalShell onClose={onClose} label="Zgłoś drużynę" small>
      <div className="modal-header">
        <div>
          <h2>Zgłoś drużynę do ligi</h2>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Zamknij">
          &times;
        </button>
      </div>
      <div className="modal-body">
        <form className="admin-form" onSubmit={handleSubmit}>
          <label className="form-group">
            <span>Dywizja</span>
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
          </label>
          <div className="form-row-2">
            <label className="form-group">
              <span>Nazwa drużyny</span>
              <input
                className="input-control"
                value={form.team_name}
                onChange={(e) => setForm({ ...form, team_name: e.target.value })}
                required
              />
            </label>
            <label className="form-group">
              <span>Skrót (do 4 liter)</span>
              <input
                className="input-control"
                maxLength={4}
                value={form.short_name}
                onChange={(e) => setForm({ ...form, short_name: e.target.value })}
                placeholder="np. ISK"
                required
              />
            </label>
          </div>
          <label className="form-group">
            <span>Kapitan / Osoba kontaktowa</span>
            <input
              className="input-control"
              value={form.captain_name}
              onChange={(e) => setForm({ ...form, captain_name: e.target.value })}
              required
            />
          </label>
          <div className="form-row-2">
            <label className="form-group">
              <span>E-mail</span>
              <input
                type="email"
                className="input-control"
                value={form.contact_email}
                onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                required
              />
            </label>
            <label className="form-group">
              <span>Telefon</span>
              <input
                className="input-control"
                value={form.contact_phone}
                onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
              />
            </label>
          </div>
          <label className="form-group">
            <span>Uwagi (opcjonalnie)</span>
            <textarea
              className="input-control"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              placeholder="Preferowane godziny gry, doświadczenie..."
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Wysyłanie...' : 'Wyślij zgłoszenie'}
          </button>
        </form>
      </div>
    </ModalShell>
  );
}

export function AccountModal({ user, onClose, onSignOut, notify }) {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [deletePassword, setDeletePassword] = useState('');

  async function handleChangePassword(e) {
    e.preventDefault();
    try {
      const res = await api('/api/auth/change-password', { method: 'POST', body: form });
      setToken(res.token);
      notify('Hasło zmienione. Inne urządzenia zostały wylogowane.');
      onClose();
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function handleDelete(e) {
    e.preventDefault();
    if (!window.confirm('Usunąć konto i oddane głosy? Tego nie można cofnąć.')) return;
    try {
      await api('/api/auth/delete-account', { method: 'POST', body: { password: deletePassword } });
      onClose();
      onSignOut('Konto zostało usunięte.');
    } catch (err) {
      notify(err.message, true);
    }
  }

  return (
    <ModalShell onClose={onClose} label="Twoje konto" small>
      <div className="modal-header">
        <div>
          <h2>{user.name}</h2>
          <div className="muted">{user.email}</div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Zamknij">
          &times;
        </button>
      </div>
      <div className="modal-body">
        <form className="admin-form" onSubmit={handleChangePassword}>
          <h3>Zmień hasło</h3>
          <input type="hidden" autoComplete="username" value={user.email} />
          <label className="form-group">
            <span>Aktualne hasło</span>
            <input
              type="password"
              className="input-control"
              autoComplete="current-password"
              value={form.currentPassword}
              onChange={(e) => setForm({ ...form, currentPassword: e.target.value })}
              required
            />
          </label>
          <label className="form-group">
            <span>Nowe hasło (min. 8 znaków)</span>
            <input
              type="password"
              className="input-control"
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={form.newPassword}
              onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
              required
            />
          </label>
          <button type="submit" className="btn btn-primary">
            Zmień hasło
          </button>
        </form>

        {user.role !== 'admin' && (
          <form className="admin-form form-divider" onSubmit={handleDelete}>
            <h3>Usuń konto</h3>
            <label className="form-group">
              <span>Hasło</span>
              <input
                type="password"
                className="input-control"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                required
              />
            </label>
            <button type="submit" className="btn btn-danger">
              Usuń konto
            </button>
          </form>
        )}

        <button
          className="btn btn-ghost"
          onClick={() => {
            onClose();
            onSignOut('Wylogowano.');
          }}
        >
          Wyloguj
        </button>
      </div>
    </ModalShell>
  );
}
