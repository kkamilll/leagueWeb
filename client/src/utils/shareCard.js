// ============================================================================
// Generator grafik 1080x1080 PNG na Instagram/Facebook + Eksport CSV
// ============================================================================
import { inkFor } from './ui';

const PAPER = '#f5f6f7';
const INK = '#1b1d20';
const MUTED = '#5b626a';

function safeFileName(s) {
  return String(s || 'liga')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function saveCanvas(canvas, filename) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve));
  if (!blob) throw new Error('Canvas export failed');
  downloadBlob(blob, filename);
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function downloadMatchGraphic({ league, match, home, away, mvpPlayer }) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');

  const primary = league?.primary_color || '#1d5fbf';
  const accent = league?.accent_color || '#1d5fbf';

  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, 1080, 1080);

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 1080, 16);

  // League header
  ctx.fillStyle = INK;
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText((league?.season || '').toUpperCase(), 540, 110);

  ctx.fillStyle = INK;
  ctx.font = '700 56px system-ui, sans-serif';
  ctx.fillText(league?.name || 'VOLLEY PRO LEAGUE', 540, 185);

  ctx.fillStyle = MUTED;
  ctx.font = '600 28px system-ui, sans-serif';
  ctx.fillText(`WYNIK MECZU · KOLEJKA ${match.round} · ${match.date} ${match.time}`, 540, 240);

  // Main scoreboard card
  drawRoundedRect(ctx, 70, 300, 940, 420, 4);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#dde0e4';
  ctx.stroke();

  // Team crests
  const drawCrest = (team, cx, cy) => {
    drawRoundedRect(ctx, cx - 66, cy - 66, 132, 132, 12);
    ctx.fillStyle = team?.color || accent;
    ctx.fill();
    ctx.fillStyle = inkFor(team?.color || accent);
    ctx.font = '700 46px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(team?.short || '?', cx, cy + 20);

    ctx.fillStyle = INK;
    ctx.font = '700 34px system-ui, sans-serif';
    ctx.fillText((team?.name || '').toUpperCase().slice(0, 30), cx, cy + 125, 330);
  };

  drawCrest(home, 250, 455);
  drawCrest(away, 830, 455);

  // Score
  const sc = match.score || { home: 0, away: 0 };
  ctx.fillStyle = INK;
  ctx.font = '700 132px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${sc.home} : ${sc.away}`, 540, 500);

  // Set chips
  if (match.sets && match.sets.length) {
    const setsText = match.sets.map(([h, a]) => `${h}:${a}`).join('   |   ');
    ctx.fillStyle = MUTED;
    ctx.font = '600 30px system-ui, sans-serif';
    ctx.fillText(`SETY:  ${setsText}`, 540, 665);
  }

  // MVP Banner
  if (mvpPlayer) {
    drawRoundedRect(ctx, 140, 775, 800, 125, 4);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = INK;
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText('★  MVP MECZU  ★', 540, 822);

    ctx.fillStyle = INK;
    ctx.font = '700 44px system-ui, sans-serif';
    ctx.fillText(`#${mvpPlayer.number} ${mvpPlayer.name.toUpperCase()}`, 540, 875);
  }

  // Footer
  ctx.fillStyle = MUTED;
  ctx.font = '600 24px system-ui, sans-serif';
  ctx.fillText(match.hall || league?.city || '', 540, 995);

  await saveCanvas(
    canvas,
    `wynik-k${match.round}-${safeFileName(home?.short || 'gosp')}-${safeFileName(away?.short || 'gosc')}.png`
  );
}

export async function downloadStandingsGraphic({ league, divisionName, standings }) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');

  const primary = league?.primary_color || '#1d5fbf';
  const accent = league?.accent_color || '#1d5fbf';

  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, 1080, 1080);

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 1080, 16);

  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = '700 26px system-ui, sans-serif';
  ctx.fillText(`${(league?.name || '').toUpperCase()} · ${(league?.season || '').toUpperCase()}`, 540, 86);

  ctx.fillStyle = INK;
  ctx.font = '700 52px system-ui, sans-serif';
  ctx.fillText(`TABELA — ${(divisionName || '').toUpperCase()}`, 540, 152);

  // Table header
  const startY = 215;
  ctx.fillStyle = '#e6e9ec';
  drawRoundedRect(ctx, 64, startY, 952, 54, 4);
  ctx.fill();

  ctx.fillStyle = MUTED;
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('#', 92, startY + 35);
  ctx.fillText('DRUŻYNA', 150, startY + 35);
  ctx.textAlign = 'center';
  ctx.fillText('M', 660, startY + 35);
  ctx.fillText('PKT', 745, startY + 35);
  ctx.fillText('Z-P', 835, startY + 35);
  ctx.fillText('SETY', 935, startY + 35);

  standings.slice(0, 10).forEach((row, idx) => {
    const y = startY + 72 + idx * 74;
    drawRoundedRect(ctx, 64, y, 952, 62, 4);
    ctx.fillStyle = idx < (league?.playoff_spots ?? 4) ? '#e3f1e8' : '#fff';
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    ctx.font = '700 30px system-ui, sans-serif';
    ctx.fillText(`${idx + 1}.`, 90, y + 42);

    ctx.fillStyle = row.team?.color || accent;
    drawRoundedRect(ctx, 145, y + 13, 36, 36, 4);
    ctx.fill();

    ctx.fillStyle = INK;
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillText((row.team?.name || '').slice(0, 26), 198, y + 40);

    ctx.textAlign = 'center';
    ctx.fillStyle = MUTED;
    ctx.font = '600 25px system-ui, sans-serif';
    ctx.fillText(String(row.played), 660, y + 40);

    ctx.fillStyle = INK;
    ctx.font = '700 32px system-ui, sans-serif';
    ctx.fillText(String(row.points), 745, y + 42);

    ctx.fillStyle = MUTED;
    ctx.font = '600 24px system-ui, sans-serif';
    ctx.fillText(`${row.wins}-${row.losses}`, 835, y + 40);
    ctx.fillText(`${row.setsWon}:${row.setsLost}`, 935, y + 40);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = MUTED;
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText(league?.city || '', 540, 1030);

  await saveCanvas(canvas, `tabela-${safeFileName(divisionName)}.png`);
}

export function downloadStandingsCsv(divisionName, standings) {
  const header = [
    'Poz',
    'Druzyna',
    'Mecze',
    'Punkty',
    'Wygrane',
    'Porazki',
    'Sety W',
    'Sety P',
    'Male pkt W',
    'Male pkt P'
  ];
  const rows = standings.map((r, i) => [
    i + 1,
    `"${(r.team?.name || '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`,
    r.played,
    r.points,
    r.wins,
    r.losses,
    r.setsWon,
    r.setsLost,
    r.ptsWon,
    r.ptsLost
  ]);
  const csv = '\uFEFF' + [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `tabela-${safeFileName(divisionName)}.csv`);
}
