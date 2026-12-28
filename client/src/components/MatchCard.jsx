import TeamCrest from './TeamCrest';
import { formatDatePL, relativeDayLabel } from '../api';
import { todayLocal } from '../utils/ui';

function statusNote(match) {
  if (match.walkover) return 'Walkower';
  if (match.status === 'finished') return '';
  if (match.status === 'postponed') return 'Przełożony';
  return match.date < todayLocal() ? 'Czeka na wynik' : relativeDayLabel(match.date);
}

/** One match as a row: date, both teams under each other with set scores in columns, actions. */
export default function MatchCard({
  match,
  teamsById,
  playersById,
  isAdmin,
  onOpenTeam,
  onOpenPlayer,
  onVoteMatch,
  onEditMatch,
  onShareMatch
}) {
  const isFinished = match.status === 'finished';
  const mvp = match.mvpPlayerId ? playersById[match.mvpPlayerId] : null;
  const note = statusNote(match);
  const sides = [
    [teamsById[match.homeId], match.score.home, match.score.away, 0],
    [teamsById[match.awayId], match.score.away, match.score.home, 1]
  ];

  return (
    <article className="match-row">
      <div className="match-when">
        <strong>{formatDatePL(match.date)}</strong>
        {match.status !== 'postponed' && <span>{match.time}</span>}
        {note && <span className="match-note">{note}</span>}
      </div>

      <div className="match-teams">
        {sides.map(([team, own, other, side]) => (
          <div key={side} className={`match-team ${isFinished && own > other ? 'winner' : ''}`}>
            <button className="match-team-name" onClick={() => team && onOpenTeam(team.id)}>
              <TeamCrest team={team} size="sm" />
              <span>{team?.name || '?'}</span>
            </button>
            {isFinished && (
              <>
                <b>{own}</b>
                <span className="match-sets">
                  {!match.walkover &&
                    match.sets.map((set, i) => (
                      <span key={i} className={set[side] > set[1 - side] ? 'won' : ''}>
                        {set[side]}
                      </span>
                    ))}
                </span>
              </>
            )}
          </div>
        ))}
      </div>

      <div className="match-foot">
        <span className="match-info">
          {match.hall}
          {mvp && (
            <button className="link-btn" onClick={() => onOpenPlayer(mvp.id)}>
              MVP: {mvp.name}
            </button>
          )}
        </span>
        <span className="match-actions">
          {match.videoUrl && (
            <a href={match.videoUrl} target="_blank" rel="noopener noreferrer" className="link-btn">
              Wideo
            </a>
          )}
          {isFinished && onShareMatch && (
            <button className="link-btn" onClick={() => onShareMatch(match)}>
              Grafika
            </button>
          )}
          {isFinished && !match.walkover && (
            <button className="link-btn" onClick={() => onVoteMatch(match.id)}>
              Głosuj na MVP
            </button>
          )}
          {isAdmin && (
            <button className="link-btn" onClick={() => onEditMatch(match.id)}>
              {isFinished ? 'Edytuj' : 'Wpisz wynik'}
            </button>
          )}
        </span>
      </div>
    </article>
  );
}
