import { inkFor } from '../utils/ui';

export default function TeamCrest({ team, size = '' }) {
  if (!team) return null;
  if (team.logo) {
    return <img className={`team-crest is-logo ${size ? `team-crest-${size}` : ''}`} src={team.logo} alt="" />;
  }
  const color = /^#[0-9a-fA-F]{6}$/.test(team.color || '') ? team.color : '#2f6f9f';
  return (
    <span
      className={`team-crest ${size ? `team-crest-${size}` : ''}`}
      style={{ '--crest': color, color: inkFor(color) }}
      aria-hidden="true"
    >
      {team.short}
    </span>
  );
}
