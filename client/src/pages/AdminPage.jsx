import { useState } from 'react';
import { api } from '../api';
import FormModal, { ConfirmModal } from '../components/FormModal';
import Accounts from './admin/Accounts';
import { Applications, News, Sponsors } from './admin/Content';
import Overview from './admin/Overview';
import Results from './admin/Results';
import Schedule from './admin/Schedule';
import Seasons from './admin/Seasons';
import Settings from './admin/Settings';
import Teams from './admin/Teams';

const SECTIONS = {
  overview: ['Przegląd', Overview],
  results: ['Wyniki', Results],
  schedule: ['Terminarz', Schedule],
  teams: ['Drużyny i składy', Teams],
  applications: ['Zgłoszenia', Applications],
  seasons: ['Sezony i zasady', Seasons],
  news: ['Aktualności', News],
  sponsors: ['Sponsorzy', Sponsors],
  accounts: ['Konta', Accounts],
  settings: ['Ustawienia', Settings]
};

export default function AdminPage({ initialMatchId, initialSection = 'overview', data, onRefresh, notify, ...props }) {
  const [section, setSection] = useState(initialSection);
  const [matchId, setMatchId] = useState(initialMatchId);
  const [form, setForm] = useState(null);
  const [question, setQuestion] = useState(null);
  const { activeDivisionId } = props;

  function go(next) {
    setSection(next);
    window.scrollTo(0, 0);
  }

  async function run({ method, path, body, done, then }) {
    try {
      await api(path, { method, body });
      await onRefresh();
      await then?.();
      notify(done);
    } catch (err) {
      notify(err.message, true);
    }
  }

  // Every section works on the division chosen in the bar at the top
  const ctx = {
    ...data,
    ...props,
    activeDivision: data.divisions.find((d) => d.id === activeDivisionId),
    allTeams: data.teams,
    teams: data.teams.filter((t) => t.division_id === activeDivisionId),
    players: data.players,
    matches: data.matches.filter((m) => m.divisionId === activeDivisionId),
    onRefresh,
    notify,
    go,
    editResult: (id) => {
      setMatchId(id);
      go('results');
    },
    openForm: setForm,
    /** Sends one request, after a question when `confirm` is given. */
    ask: (action) => (action.confirm ? setQuestion(action) : run(action)),
    onNewLeague: async () => {
      await props.onNewLeague();
      go('overview');
    }
  };
  const teamIds = new Set(ctx.teams.map((t) => t.id));
  if (section === 'overview') ctx.players = data.players.filter((p) => teamIds.has(p.team_id));

  const [title, Section] = SECTIONS[section];
  const pending = data.applications.filter((a) => a.status === 'pending').length;

  return (
    <div className="container admin-layout">
      <nav className="admin-nav" aria-label="Panel organizatora">
        {Object.entries(SECTIONS).map(([id, [label]]) => (
          <button key={id} aria-current={section === id ? 'page' : undefined} onClick={() => go(id)}>
            {label}
            {id === 'applications' && pending > 0 && <span className="nav-count">{pending}</span>}
          </button>
        ))}
      </nav>

      <div className="admin-content">
        <h1>{title}</h1>
        <Section ctx={ctx} matchId={matchId} setMatchId={setMatchId} />
      </div>

      {form && <FormModal onSaved={() => onRefresh()} {...form} onClose={() => setForm(null)} notify={notify} />}
      {question && (
        <ConfirmModal
          text={question.confirm}
          label={question.label}
          onConfirm={() => run(question)}
          onClose={() => setQuestion(null)}
        />
      )}
    </div>
  );
}
