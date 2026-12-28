import TeamCrest from './TeamCrest';
import { formatDatePL, relativeDayLabel } from '../api';
import { pressable, todayLocal } from '../utils/ui';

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
  const home = teamsById[match.homeId];
  const away = teamsById[match.awayId];
  const isFinished = match.status === 'finished';
  const sc = match.score || { home: 0, away: 0 };
  const mvpPlayer = match.mvpPlayerId ? playersById[match.mvpPlayerId] : null;
  const homeWon = isFinished && sc.home > sc.away;
  const awayWon = isFinished && sc.away > sc.home;

  return (
    <article className={`match-card ${isFinished ? 'is-finished' : 'is-upcoming'}`}>
      <div className="match-meta-row">
        <span className="match-time-pill">
          {formatDatePL(match.date)}
          {isFinished && ` · ${match.time}`}
        </span>
        <span className="match-hall">{match.hall}</span>
      </div>

      <div className="match-scoreboard">
        <div className="match-side home" role="button" {...pressable(() => home && onOpenTeam(home.id))}>
          <TeamCrest team={home} size="sm" />
          <span className={`match-team-name ${homeWon ? 'winner' : ''}`}>{home ? home.name : '?'}</span>
        </div>

        <div className={`match-score-box ${isFinished ? '' : 'upcoming'}`}>
          {isFinished ? `${sc.home} : ${sc.away}` : match.status === 'postponed' ? '— : —' : match.time}
        </div>

        <div className="match-side away" role="button" {...pressable(() => away && onOpenTeam(away.id))}>
          <TeamCrest team={away} size="sm" />
          <span className={`match-team-name ${awayWon ? 'winner' : ''}`}>{away ? away.name : '?'}</span>
        </div>
      </div>

      {match.walkover && <div className="match-sets-row">Walkower</div>}
      {isFinished && !match.walkover && match.sets.length > 0 && (
        <div className="match-sets-row">
          {match.sets.map(([h, a], idx) => (
            <span className={`set-chip ${h > a ? 'set-home' : 'set-away'}`} key={idx}>
              <span className="set-no">S{idx + 1}</span> {h}:{a}
            </span>
          ))}
        </div>
      )}

      <div className="match-footer-row">
        {mvpPlayer ? (
          <span className="mvp-tag" {...pressable(() => onOpenPlayer(mvpPlayer.id))}>
            ★ MVP: {mvpPlayer.name}
          </span>
        ) : (
          <span className="muted">
            {match.walkover
              ? 'Mecz bez gry'
              : isFinished
                ? 'MVP jeszcze nie wybrano'
                : match.status === 'postponed'
                  ? 'Przełożony, nowy termin wkrótce'
                  : match.date < todayLocal()
                    ? 'Czeka na wynik'
                    : relativeDayLabel(match.date)}
          </span>
        )}

        <div className="match-actions">
          {match.videoUrl && (
            <a href={match.videoUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">
              Wideo
            </a>
          )}
          {isFinished && onShareMatch && (
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => onShareMatch(match)}
              title="Pobierz grafikę PNG na Instagram i Facebook"
            >
              Grafika
            </button>
          )}
          {isFinished && !match.walkover && (
            <button className="btn btn-secondary btn-sm" onClick={() => onVoteMatch(match.id)}>
              Głosuj na MVP
            </button>
          )}
          {isAdmin && (
            <button className="btn btn-ghost btn-sm" onClick={() => onEditMatch(match.id)}>
              {isFinished ? 'Edytuj' : 'Wpisz wynik'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
