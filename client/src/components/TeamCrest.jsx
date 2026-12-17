export default function TeamCrest({ team, size = '' }) {
  if (!team) return null;
  const sizeClass = size ? `team-crest-${size}` : '';
  const color = /^#[0-9a-fA-F]{6}$/.test(team.color || '') ? team.color : '#38bdf8';
  return (
    <span className={`team-crest ${sizeClass}`} style={{ '--crest': color }} title={team.name}>
      {team.short}
    </span>
  );
}
