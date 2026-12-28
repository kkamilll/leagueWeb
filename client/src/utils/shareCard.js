// ============================================================================
// Generator grafik 1080x1080 PNG na Instagram/Facebook + Eksport CSV
// ============================================================================

// Canvas does not wait for web fonts — make sure Barlow/Inter are loaded before drawing.
async function ensureFonts() {
  try {
    if (document.fonts) {
      await Promise.all([
        document.fonts.load('800 68px "Barlow Condensed"', 'Łą'),
        document.fonts.load('700 34px "Barlow Condensed"', 'Łą'),
        document.fonts.load('700 28px "Inter Variable"', 'Łą'),
        document.fonts.load('600 28px "Inter Variable"', 'Łą')
      ]);
      await document.fonts.ready;
    }
  } catch {
    /* fall back to system fonts */
  }
}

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
  await ensureFonts();
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');

  const primary = league?.primary_color || '#f59e0b';
  const accent = league?.accent_color || '#38bdf8';

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, 1080, 1080);
  bg.addColorStop(0, '#080d18');
  bg.addColorStop(0.55, '#0f172a');
  bg.addColorStop(1, '#111c33');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1080);

  // Accent top bar
  const bar = ctx.createLinearGradient(0, 0, 1080, 0);
  bar.addColorStop(0, primary);
  bar.addColorStop(1, accent);
  ctx.fillStyle = bar;
  ctx.fillRect(0, 0, 1080, 14);

  // League header
  ctx.fillStyle = primary;
  ctx.font = '700 28px "Inter Variable", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText((league?.season || '').toUpperCase(), 540, 110);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 68px "Barlow Condensed", sans-serif';
  ctx.fillText((league?.name || 'VOLLEY PRO LEAGUE').toUpperCase(), 540, 185);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 28px "Inter Variable", sans-serif';
  ctx.fillText(`WYNIK MECZU · KOLEJKA ${match.round} · ${match.date} ${match.time}`, 540, 240);

  // Main scoreboard card
  drawRoundedRect(ctx, 70, 300, 940, 420, 28);
  ctx.fillStyle = 'rgba(17, 28, 51, 0.92)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.stroke();

  // Team crests
  const drawCrest = (team, cx, cy) => {
    drawRoundedRect(ctx, cx - 72, cy - 72, 144, 144, 30);
    ctx.fillStyle = team?.color || accent;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 58px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(team?.short || '?', cx, cy + 20);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 34px "Barlow Condensed", sans-serif';
    ctx.fillText((team?.name || '').toUpperCase().slice(0, 20), cx, cy + 125);
  };

  drawCrest(home, 250, 455);
  drawCrest(away, 830, 455);

  // Score
  const sc = match.score || { home: 0, away: 0 };
  ctx.fillStyle = primary;
  ctx.font = '800 132px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${sc.home} : ${sc.away}`, 540, 500);

  // Set chips
  if (match.sets && match.sets.length) {
    const setsText = match.sets.map(([h, a]) => `${h}:${a}`).join('   |   ');
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 30px "Inter Variable", sans-serif';
    ctx.fillText(`SETY:  ${setsText}`, 540, 665);
  }

  // MVP Banner
  if (mvpPlayer) {
    drawRoundedRect(ctx, 140, 775, 800, 125, 22);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
    ctx.fill();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = primary;
    ctx.font = '700 24px "Inter Variable", sans-serif';
    ctx.fillText('★  MVP MECZU  ★', 540, 822);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 44px "Barlow Condensed", sans-serif';
    ctx.fillText(`#${mvpPlayer.number} ${mvpPlayer.name.toUpperCase()}`, 540, 875);
  }

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '600 24px "Inter Variable", sans-serif';
  ctx.fillText(match.hall || league?.city || '', 540, 995);

  await saveCanvas(
    canvas,
    `wynik-k${match.round}-${safeFileName(home?.short || 'gosp')}-${safeFileName(away?.short || 'gosc')}.png`
  );
}

export async function downloadStandingsGraphic({ league, divisionName, standings }) {
  await ensureFonts();
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');

  const primary = league?.primary_color || '#f59e0b';
  const accent = league?.accent_color || '#38bdf8';

  const bg = ctx.createLinearGradient(0, 0, 1080, 1080);
  bg.addColorStop(0, '#080d18');
  bg.addColorStop(1, '#111c33');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1080);

  const bar = ctx.createLinearGradient(0, 0, 1080, 0);
  bar.addColorStop(0, primary);
  bar.addColorStop(1, accent);
  ctx.fillStyle = bar;
  ctx.fillRect(0, 0, 1080, 14);

  ctx.textAlign = 'center';
  ctx.fillStyle = primary;
  ctx.font = '700 26px "Inter Variable", sans-serif';
  ctx.fillText(`${(league?.name || '').toUpperCase()} · ${(league?.season || '').toUpperCase()}`, 540, 86);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 62px "Barlow Condensed", sans-serif';
  ctx.fillText(`TABELA — ${(divisionName || '').toUpperCase()}`, 540, 152);

  // Table header
  const startY = 215;
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  drawRoundedRect(ctx, 64, startY, 952, 54, 12);
  ctx.fill();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 22px "Inter Variable", sans-serif';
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
    drawRoundedRect(ctx, 64, y, 952, 62, 12);
    ctx.fillStyle = idx < (league?.playoff_spots ?? 4) ? 'rgba(16, 185, 129, 0.1)' : 'rgba(255, 255, 255, 0.03)';
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = idx === 0 ? primary : '#f1f5f9';
    ctx.font = '800 30px "Barlow Condensed", sans-serif';
    ctx.fillText(`${idx + 1}.`, 90, y + 42);

    ctx.fillStyle = row.team?.color || accent;
    drawRoundedRect(ctx, 145, y + 13, 36, 36, 8);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 26px "Inter Variable", sans-serif';
    ctx.fillText((row.team?.name || '').slice(0, 26), 198, y + 40);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 25px "Inter Variable", sans-serif';
    ctx.fillText(String(row.played), 660, y + 40);

    ctx.fillStyle = primary;
    ctx.font = '800 32px "Barlow Condensed", sans-serif';
    ctx.fillText(String(row.points), 745, y + 42);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 24px "Inter Variable", sans-serif';
    ctx.fillText(`${row.wins}-${row.losses}`, 835, y + 40);
    ctx.fillText(`${row.setsWon}:${row.setsLost}`, 935, y + 40);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = '600 22px "Inter Variable", sans-serif';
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
