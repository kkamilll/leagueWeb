import TeamCrest from '../components/TeamCrest';
import { formatDatePL } from '../api';

export default function MvpPage({
  matches,
  players,
  teamsById,
  playersById,
  mvpVotes,
  userVotes,
  rankedPlayers,
  selectedMatchId,
  onSelectMatch,
  onCastVote,
  onOpenPlayer
}) {
  const finished = matches
    .filter((m) => m.status === 'finished')
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));

  const activeMatch = finished.find((m) => m.id === selectedMatchId) || finished[0] || null;
  const votesForMatch = activeMatch ? mvpVotes[activeMatch.id] || {} : {};
  const totalVotes = Object.values(votesForMatch).reduce((s, c) => s + Number(c || 0), 0);
  const myVote = activeMatch ? userVotes[activeMatch.id] : null;

  const candidates = activeMatch
    ? players
        .filter((p) => p.team_id === activeMatch.homeId || p.team_id === activeMatch.awayId)
        .sort((a, b) => (votesForMatch[b.id] || 0) - (votesForMatch[a.id] || 0))
    : [];

  return (
    <div className="container section-stack">
      <div className="page-head">
        <div>
          <span className="kicker">Wybór kibiców i statystyki</span>
          <h1>Głosowanie na MVP</h1>
          <p className="muted">
            Oddaj głos na najlepszego zawodnika wybranego meczu (zapisywany w bazie danych SQLite) i śledź klasyfikację sezonu.
          </p>
        </div>
      </div>

      <div className="mvp-layout">
        <div className="card">
          <div className="card-header">
            <div>
              <span className="kicker">Głosowanie kibiców</span>
              <h2>Wybierz MVP Meczu</h2>
            </div>
            <span className={`badge ${myVote ? 'badge-win' : 'badge-accent'}`}>
              {myVote ? 'Twój głos oddany' : 'Głosowanie otwarte'}
            </span>
          </div>

          {!activeMatch ? (
            <p className="muted">Brak rozegranych meczów w tej dywizji.</p>
          ) : (
            <>
              <div className="form-group">
                <label>Wybierz rozegrany mecz:</label>
                <select
                  className="input-control"
                  value={activeMatch.id}
                  onChange={(e) => onSelectMatch(Number(e.target.value))}
                >
                  {finished.map((m) => {
                    const h = teamsById[m.homeId];
                    const a = teamsById[m.awayId];
                    return (
                      <option key={m.id} value={m.id}>
                        Kol. {m.round}: {h?.name} {m.score.home}:{m.score.away} {a?.name} ({formatDatePL(m.date)})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="mvp-match-banner">
                <div>
                  <strong>
                    {teamsById[activeMatch.homeId]?.name} {activeMatch.score.home} : {activeMatch.score.away}{' '}
                    {teamsById[activeMatch.awayId]?.name}
                  </strong>
                  <div className="muted" style={{ fontSize: '0.8rem' }}>
                    Kolejka {activeMatch.round} · {formatDatePL(activeMatch.date)} {activeMatch.time} · Łącznie głosów:{' '}
                    <strong>{totalVotes}</strong>
                  </div>
                </div>
                {activeMatch.mvpPlayerId && playersById[activeMatch.mvpPlayerId] && (
                  <span className="badge badge-gold">
                    ★ Oficjalny MVP: {playersById[activeMatch.mvpPlayerId].name}
                  </span>
                )}
              </div>

              <div className="mvp-candidates-list">
                {candidates.map((p) => {
                  const team = teamsById[p.team_id];
                  const cnt = votesForMatch[p.id] || 0;
                  const pct = totalVotes > 0 ? Math.round((cnt / totalVotes) * 100) : 0;
                  const isMyPick = myVote === p.id;
                  return (
                    <div key={p.id} className={`candidate-card ${isMyPick ? 'voted' : ''}`}>
                      <div className="candidate-bar" style={{ width: `${pct}%` }} />
                      <div className="candidate-inner">
                        <div className="candidate-info" style={{ cursor: 'pointer' }} onClick={() => onOpenPlayer(p.id)}>
                          <TeamCrest team={team} size="sm" />
                          <div>
                            <div className="candidate-name">
                              #{p.number} {p.name}
                            </div>
                            <div className="candidate-sub">
                              {team?.name} · {p.position}
                            </div>
                          </div>
                        </div>
                        <div className="candidate-right">
                          <div className="vote-stats">
                            <div className="vote-pct">{pct}%</div>
                            <div className="vote-cnt">{cnt} gł.</div>
                          </div>
                          <button
                            className={`btn btn-sm ${isMyPick ? 'btn-primary' : 'btn-ghost'}`}
                            onClick={() => onCastVote(activeMatch.id, p.id)}
                          >
                            {isMyPick ? 'Wybrano ✓' : 'Głosuj'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <span className="kicker">Klasyfikacja generalna</span>
              <h2>Ranking MVP Sezonu</h2>
            </div>
          </div>

          <div className="mvp-podium">
            {rankedPlayers.slice(0, 3).map((p, idx) => (
              <div key={p.id} className={`podium-card rank-${idx + 1}`} onClick={() => onOpenPlayer(p.id)}>
                <div className="podium-rank">#{idx + 1}</div>
                <TeamCrest team={p.team} size="sm" />
                <div className="podium-name">{p.name}</div>
                <div className="podium-meta">
                  {p.team?.short} · {p.mvpAwards} MVP · {p.fanVotes} gł.
                </div>
              </div>
            ))}
          </div>

          <div className="table-responsive">
            <table className="simple-table clickable-rows">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Zawodnik</th>
                  <th>Drużyna</th>
                  <th>Statuetki MVP</th>
                  <th>Głosy kibiców</th>
                </tr>
              </thead>
              <tbody>
                {rankedPlayers.slice(0, 12).map((p, idx) => (
                  <tr key={p.id} onClick={() => onOpenPlayer(p.id)}>
                    <td className="pos-cell">{idx + 1}</td>
                    <td>
                      <strong>{p.name}</strong>
                      <div className="candidate-sub">{p.position}</div>
                    </td>
                    <td>
                      <div className="team-cell">
                        <TeamCrest team={p.team} size="sm" />
                        <span>{p.team?.short}</span>
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-gold">★ {p.mvpAwards}</span>
                    </td>
                    <td>
                      <strong>{p.fanVotes}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
