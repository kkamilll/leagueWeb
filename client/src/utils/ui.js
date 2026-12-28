/** Props that make a table row or card work with the keyboard as well as the mouse. */
export function pressable(action) {
  return {
    tabIndex: 0,
    onClick: action,
    onKeyDown: (e) => {
      if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        action();
      }
    }
  };
}

/** Black or white, whichever is readable on the given #rrggbb background. */
export function inkFor(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.24 ? '#14171a' : '#ffffff';
}

/** Today in the visitor's time zone, as YYYY-MM-DD. */
export function todayLocal() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/** Shrinks a chosen image to at most 160 px and returns it as a small data URL. */
export async function fileToLogo(file) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 160 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', 0.88);
}

export const POSITIONS = ['Atakujący', 'Przyjmujący', 'Środkowy', 'Rozgrywający', 'Libero'];

/** Text pasted from a spreadsheet or a note: one record per line, columns split by a tab, semicolon or comma. */
function parseLines(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.split(/\t|;|,/).map((cell) => cell.trim()))
    .filter((cells) => cells.some(Boolean));
}

/** "7; Jan Nowak; Libero; 185" — only the name is required and the columns may come in any order. */
export function parsePlayers(text) {
  return parseLines(text).map((cells) => {
    const player = {};
    for (const cell of cells) {
      // "7 Jan Nowak" without separators
      const joined = /^#?(\d{1,2})[.)]?\s+(\D.*)$/.exec(cell);
      const position = POSITIONS.find((p) => cell.length >= 3 && p.toLowerCase().startsWith(cell.toLowerCase()));
      if (/^#?\d{1,2}$/.test(cell)) player.number = Number(cell.replace('#', ''));
      else if (/^\d{3}(\s*cm)?$/.test(cell)) player.height = parseInt(cell, 10);
      else if (position) player.position = position;
      else if (joined) [player.number, player.name] = [Number(joined[1]), joined[2]];
      else if (cell && !player.name) player.name = cell;
    }
    return player;
  });
}

/** "Nazwa; Skrót; Trener; Hala" — only the name is required. */
export function parseTeams(text) {
  return parseLines(text).map(([name, short, coach, hall]) => ({ name, short, coach, hall }));
}
