import { formatDatePL } from '../../api';
import TeamCrest from '../../components/TeamCrest';

const STATUS = { scheduled: ['Zaplanowany', 'badge-muted'], postponed: ['Przełożony', 'badge-gold'] };

/** One match as a line in the panel; buttons go in as children. */
export default function MatchRow({ match, ctx, children }) {
  const home = ctx.teamsById[match.homeId];
  const away = ctx.teamsById[match.awayId];
  const [label, badge] = STATUS[match.status] || [
    `${match.score.home}:${match.score.away}${match.walkover ? ' w.o.' : ''}`,
    'badge-win'
  ];
  return (
    <div className="list-row">
      <div className="list-main">
        <div className="match-line">
          <TeamCrest team={home} size="sm" />
          <strong>{home?.name}</strong>
          <span className="muted">–</span>
          <TeamCrest team={away} size="sm" />
          <strong>{away?.name}</strong>
        </div>
        <div className="candidate-sub">
          Kolejka {match.round} · {formatDatePL(match.date)}, {match.time}
          {match.hall && ` · ${match.hall}`}
        </div>
      </div>
      <span className={`badge ${badge}`}>{label}</span>
      <div className="form-actions">{children}</div>
    </div>
  );
}
