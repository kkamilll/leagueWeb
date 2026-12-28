function parseSets(setsJson) {
  try {
    const arr = JSON.parse(setsJson || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function getMatchSetScore(sets) {
  let home = 0;
  let away = 0;
  let homePts = 0;
  let awayPts = 0;
  for (const pair of sets) {
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const h = Number(pair[0]) || 0;
    const a = Number(pair[1]) || 0;
    homePts += h;
    awayPts += a;
    if (h > a) home++;
    else if (a > h) away++;
  }
  return { home, away, homePts, awayPts };
}

function validateMatchSets(sets, matchFormat = 'bo5') {
  if (!Array.isArray(sets) || sets.length === 0) {
    return 'Wprowadź wyniki setów.';
  }
  for (let i = 0; i < sets.length; i++) {
    const pair = sets[i];
    if (!Array.isArray(pair) || pair.length < 2) return `Set ${i + 1} ma niepoprawny format.`;
    const [h, a] = pair.map(Number);
    if (!Number.isInteger(h) || !Number.isInteger(a) || h < 0 || a < 0) {
      return `Set ${i + 1}: wpisz liczby całkowite.`;
    }
    if (h === a) {
      return `Set ${i + 1} nie może zakończyć się remisem.`;
    }
  }
  const sc = getMatchSetScore(sets);

  // In Bo3/Bo5 the match ends as soon as one team wins enough sets — no extra sets after that.
  if (matchFormat !== 'fixed3') {
    const target = matchFormat === 'bo3' ? 2 : 3;
    let hw = 0;
    let aw = 0;
    for (let i = 0; i < sets.length; i++) {
      if (hw === target || aw === target) {
        return `Mecz był rozstrzygnięty po secie ${i} — usuń nadmiarowe sety.`;
      }
      if (Number(sets[i][0]) > Number(sets[i][1])) hw++;
      else aw++;
    }
  }

  if (matchFormat === 'bo3') {
    if (sets.length < 2 || sets.length > 3 || (sc.home !== 2 && sc.away !== 2)) {
      return 'W formacie Bo3 (do 2 wygranych setów) mecz musi zakończyć się wynikiem 2:0 lub 2:1.';
    }
    return null;
  }

  if (matchFormat === 'fixed3') {
    if (sets.length !== 3) {
      return 'W formacie stałych 3 setów musisz wpisać dokładnie 3 sety (wynik 3:0 lub 2:1).';
    }
    return null;
  }

  // Default: bo5
  if (sets.length < 3 || sets.length > 5 || (sc.home !== 3 && sc.away !== 3)) {
    return 'W formacie Bo5 (do 3 wygranych setów) mecz musi zakończyć się wynikiem 3:0, 3:1 lub 3:2.';
  }
  return null;
}

function awardMatchPoints(homeSets, awaySets, rules = {}) {
  const scoringMode = rules.scoring_mode || 'fivb';
  const matchFormat = rules.match_format || 'bo5';

  if (scoringMode === 'per_set') {
    return [homeSets, awaySets];
  }

  const homeWon = homeSets > awaySets;
  const awayWon = awaySets > homeSets;
  if (!homeWon && !awayWon) return [0, 0];

  if (scoringMode === 'win3') {
    return homeWon ? [3, 0] : [0, 3];
  }
  if (scoringMode === 'win2') {
    return homeWon ? [2, 0] : [0, 2];
  }

  // Default: FIVB / tie-break split
  if (matchFormat === 'bo3' || matchFormat === 'fixed3') {
    const isClose = (homeSets === 2 && awaySets === 1) || (awaySets === 2 && homeSets === 1);
    if (homeWon) return isClose ? [2, 1] : [3, 0];
    return isClose ? [1, 2] : [0, 3];
  }

  // Bo5 FIVB
  const isTieBreak = (homeSets === 3 && awaySets === 2) || (awaySets === 3 && homeSets === 2);
  if (homeWon) return isTieBreak ? [2, 1] : [3, 0];
  return isTieBreak ? [1, 2] : [0, 3];
}

/** Sets recorded for a match won without playing. */
function walkoverSets(winner, matchFormat = 'bo5') {
  return Array.from({ length: matchFormat === 'bo3' ? 2 : 3 }, () => (winner === 'home' ? [25, 0] : [0, 25]));
}

/** `adjustments`: [{ team_id, points }], points added or taken away by the organiser. */
function computeStandings(teams, matches, seasonRules = {}, adjustments = []) {
  const map = new Map();
  for (const t of teams) {
    map.set(t.id, {
      team: t,
      played: 0,
      points: 0,
      wins: 0,
      losses: 0,
      setsWon: 0,
      setsLost: 0,
      ptsWon: 0,
      ptsLost: 0,
      adjustment: 0,
      form: []
    });
  }
  for (const { team_id, points } of adjustments) {
    const row = map.get(team_id);
    if (!row) continue;
    row.points += points;
    row.adjustment += points;
  }

  const finished = matches
    .filter((m) => m.status === 'finished')
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  for (const m of finished) {
    const hRow = map.get(m.home_id);
    const aRow = map.get(m.away_id);
    if (!hRow || !aRow) continue;

    const sets = Array.isArray(m.sets) ? m.sets : parseSets(m.sets_json);
    if (!sets.length) continue;

    const sc = getMatchSetScore(sets);
    hRow.played++;
    aRow.played++;
    hRow.setsWon += sc.home;
    hRow.setsLost += sc.away;
    aRow.setsWon += sc.away;
    aRow.setsLost += sc.home;
    hRow.ptsWon += sc.homePts;
    hRow.ptsLost += sc.awayPts;
    aRow.ptsWon += sc.awayPts;
    aRow.ptsLost += sc.homePts;

    const [hPts, aPts] = awardMatchPoints(sc.home, sc.away, seasonRules);
    hRow.points += hPts;
    aRow.points += aPts;

    if (sc.home > sc.away) {
      hRow.wins++;
      aRow.losses++;
      hRow.form.push('W');
      aRow.form.push('L');
    } else if (sc.away > sc.home) {
      aRow.wins++;
      hRow.losses++;
      aRow.form.push('W');
      hRow.form.push('L');
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    const ratioA = a.setsLost === 0 ? (a.setsWon > 0 ? 999 : 0) : a.setsWon / a.setsLost;
    const ratioB = b.setsLost === 0 ? (b.setsWon > 0 ? 999 : 0) : b.setsWon / b.setsLost;
    if (ratioB !== ratioA) return ratioB - ratioA;
    const ptsA = a.ptsLost === 0 ? a.ptsWon : a.ptsWon / a.ptsLost;
    const ptsB = b.ptsLost === 0 ? b.ptsWon : b.ptsWon / b.ptsLost;
    return ptsB - ptsA;
  });
}

export { parseSets, getMatchSetScore, validateMatchSets, walkoverSets, computeStandings };
