// The same scenarios run against the Node.js server and the in-browser demo backend.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo, startServer } from './helpers.js';

for (const [name, start] of [
  ['serwer', startServer],
  ['demo w przeglądarce', startDemo]
]) {
  describe(`API: ${name}`, () => {
    let target;
    let call;
    let admin;
    let fan;

    before(async () => {
      target = await start();
      call = target.call;
      admin = (await call('POST', '/api/auth/login', { email: 'admin@liga.pl', password: 'admin123' })).data.token;
      fan = (await call('POST', '/api/auth/login', { email: 'kibic@liga.pl', password: 'kibic123' })).data.token;
      assert.ok(admin && fan);
    });
    after(() => target.stop());

    const boot = async (token) => (await call('GET', '/api/bootstrap', undefined, token)).data;

    it('dane startowe mają rozegrane i przyszłe mecze, bez podwójnych gier w kolejce', async () => {
      const data = await boot();
      const today = new Date().toISOString().slice(0, 10);
      assert.ok(data.matches.some((m) => m.status === 'finished' && m.date < today));
      assert.ok(data.matches.filter((m) => m.status === 'scheduled').every((m) => m.date > today));
      const slots = data.matches.flatMap((m) => [
        `${m.divisionId}/${m.round}/${m.homeId}`,
        `${m.divisionId}/${m.round}/${m.awayId}`
      ]);
      assert.equal(new Set(slots).size, slots.length);
      const pairs = data.matches.map((m) => [m.homeId, m.awayId].sort((a, b) => a - b).join('-'));
      assert.equal(new Set(pairs).size, pairs.length);
    });

    it('zapis wymaga roli organizatora', async () => {
      const routes = [
        ['POST', '/api/teams'],
        ['PUT', '/api/teams/1'],
        ['DELETE', '/api/teams/1'],
        ['POST', '/api/players'],
        ['PUT', '/api/players/1'],
        ['DELETE', '/api/players/1'],
        ['POST', '/api/matches'],
        ['PUT', '/api/matches/1'],
        ['DELETE', '/api/matches/1'],
        ['POST', '/api/matches/generate'],
        ['POST', '/api/seasons'],
        ['PUT', '/api/seasons/1'],
        ['DELETE', '/api/seasons/1'],
        ['POST', '/api/divisions'],
        ['PUT', '/api/divisions/1'],
        ['DELETE', '/api/divisions/1'],
        ['POST', '/api/playoffs/generate'],
        ['PUT', '/api/playoffs/1'],
        ['PUT', '/api/league'],
        ['POST', '/api/news'],
        ['DELETE', '/api/news/1'],
        ['POST', '/api/sponsors'],
        ['DELETE', '/api/sponsors/1'],
        ['POST', '/api/applications/1/approve'],
        ['DELETE', '/api/applications/1'],
        ['PUT', '/api/news/1'],
        ['PUT', '/api/sponsors/1'],
        ['POST', '/api/teams/import'],
        ['POST', '/api/players/import'],
        ['POST', '/api/matches/clear'],
        ['POST', '/api/matches/move-round'],
        ['POST', '/api/playoffs/clear'],
        ['POST', '/api/adjustments'],
        ['DELETE', '/api/adjustments/1'],
        ['GET', '/api/users'],
        ['POST', '/api/users'],
        ['PUT', '/api/users/1'],
        ['DELETE', '/api/users/1'],
        ['POST', '/api/league/reset']
      ];
      for (const [method, path] of routes) {
        const body = method === 'GET' ? undefined : {};
        assert.equal((await call(method, path, body)).status, 401, `${method} ${path}`);
        assert.equal((await call(method, path, body, fan)).status, 403, `${method} ${path}`);
      }
      assert.equal((await call('GET', '/api/nie-ma')).status, 404);
    });

    it('zgłoszenia z danymi kontaktowymi widzi tylko organizator', async () => {
      const form = { team_name: 'Iskra', captain_name: 'Ola', contact_email: 'ola@example.com', division_id: 1 };
      assert.equal((await call('POST', '/api/applications', form)).status, 201);
      assert.equal((await call('POST', '/api/applications', { ...form, contact_email: 'x' })).status, 400);
      assert.equal((await boot()).applications.length, 0);
      assert.equal((await boot(fan)).applications.length, 0);
      const [application] = (await boot(admin)).applications;
      assert.equal((await call('POST', `/api/applications/${application.id}/approve`, {}, admin)).status, 200);
      assert.equal((await call('POST', `/api/applications/${application.id}/approve`, {}, admin)).status, 409);
      const team = (await boot()).teams.find((t) => t.name === 'Iskra');
      assert.equal('contact_email' in team, false);
      const own = (await boot(admin)).teams.find((t) => t.name === 'Iskra');
      assert.equal(own.contact_email, 'ola@example.com');
      assert.equal((await call('DELETE', `/api/teams/${team.id}`, undefined, admin)).status, 200);
    });

    it('sprawdza wynik i przelicza tabelę', async () => {
      const before = await boot();
      const match = before.matches.find((m) => m.status === 'scheduled');
      const points = (data) =>
        data.standingsByDivision[match.divisionId].find((r) => r.team.id === match.homeId).points;
      const save = (sets) => call('PUT', `/api/matches/${match.id}`, { status: 'finished', sets }, admin);
      assert.equal((await save([[25, 20]])).status, 400);
      assert.equal(
        (
          await save([
            [25, 20],
            [25, 20],
            [25, 20],
            [25, 20]
          ])
        ).status,
        400
      );
      assert.equal(
        (
          await save([
            [25, 20],
            [25, 20],
            [25, 20]
          ])
        ).status,
        200
      );
      assert.equal(points(await boot()), points(before) + 3);
      const moved = await call(
        'PUT',
        `/api/matches/${match.id}`,
        { status: 'scheduled', date: '2030-01-05', time: '12:30', round: 9 },
        admin
      );
      assert.deepEqual(
        [moved.data.date, moved.data.time, moved.data.round, moved.data.sets],
        ['2030-01-05', '12:30', 9, []]
      );
      assert.equal(points(await boot()), points(before));
    });

    it('odrzuca błędne dane zamiast zwracać błąd 500', async () => {
      const match = { division_id: 1, home_id: 1, away_id: 2, date: '2027-01-10', time: '18:00' };
      assert.equal((await call('POST', '/api/matches', { ...match, away_id: 999 }, admin)).status, 400);
      assert.equal((await call('POST', '/api/matches', { ...match, away_id: 9 }, admin)).status, 400);
      assert.equal((await call('POST', '/api/matches', { ...match, date: '2027-02-31' }, admin)).status, 400);
      assert.equal((await call('POST', '/api/matches', { ...match, time: '27:00' }, admin)).status, 400);
      assert.equal((await call('POST', '/api/teams', { name: '   ', short: 'A', division_id: 1 }, admin)).status, 400);
      assert.equal(
        (await call('POST', '/api/teams', { name: { a: 1 }, short: 'A', division_id: 1 }, admin)).status,
        400
      );
      assert.equal((await call('POST', '/api/auth/login', { email: { a: 1 }, password: ['x'] })).status, 400);
      assert.equal((await call('POST', '/api/mvp/vote', { matchId: 1, playerId: 39 })).status, 400);
    });

    it('usuwa niebezpieczne linki i kolory', async () => {
      const s = await call(
        'POST',
        '/api/sponsors',
        { name: 'X', website: 'javascript:alert(1)', color: 'red;}' },
        admin
      );
      assert.equal(s.data.website, '');
      assert.equal(s.data.color, '#2f6f9f');
    });

    it('edytuje drużynę i zawodnika', async () => {
      const team = await call(
        'PUT',
        '/api/teams/1',
        { name: 'Nowa', short: 'now', color: '#112233', coach: '', hall: 'H' },
        admin
      );
      assert.deepEqual(
        [team.data.name, team.data.short, team.data.color, team.data.coach],
        ['Nowa', 'NOW', '#112233', '']
      );
      const player = await call('PUT', '/api/players/1', { points: 99, aces: 12 }, admin);
      assert.deepEqual([player.data.points, player.data.aces], [99, 12]);
    });

    it('liczy jeden głos na osobę', async () => {
      const { id } = (await boot()).matches.find((m) => m.status === 'finished' && m.homeId === 1);
      const total = (d) => Object.values(d.mvpVotes[id] || {}).reduce((a, b) => a + b, 0);
      const start = total(await boot());
      for (const playerId of [1, 2])
        assert.equal((await call('POST', '/api/mvp/vote', { matchId: id, playerId }, fan)).status, 200);
      const data = await boot(fan);
      assert.equal(total(data), start + 1);
      assert.equal(data.userVotes[id], 2);
      await call('PUT', '/api/league', { ...data.league, require_login_to_vote: 1 }, admin);
      assert.equal((await call('POST', '/api/mvp/vote', { matchId: id, playerId: 1 })).status, 401);
    });

    it('prowadzi play-off i unieważnia finał po poprawce półfinału', async () => {
      assert.equal((await call('POST', '/api/playoffs/generate', { division_id: 1 }, admin)).status, 201);
      const stage = async () =>
        Object.fromEntries((await boot()).playoffs.filter((p) => p.division_id === 1).map((p) => [p.stage, p]));
      let p = await stage();
      assert.ok(p.sf1.date < p.final.date);
      const score = (m, h, a) => call('PUT', `/api/playoffs/${m.id}`, { home_score: h, away_score: a }, admin);
      assert.equal((await score(p.final, 3, 0)).status, 400);
      assert.equal((await score(p.sf1, 3, 3)).status, 400);
      await score(p.sf1, 3, 0);
      await score(p.sf2, 3, 1);
      p = await stage();
      assert.equal(p.final.home_id, p.sf1.home_id);
      assert.equal(p.third.home_id, p.sf1.away_id);
      await score(p.final, 3, 2);
      await score(p.sf1, 3, 1);
      assert.equal((await stage()).final.status, 'finished');
      await score(p.sf1, 1, 3);
      p = await stage();
      assert.equal(p.final.status, 'scheduled');
      assert.equal(p.final.home_score, null);
      assert.equal(p.final.home_id, p.sf1.away_id);
      await call('PUT', `/api/playoffs/${p.final.id}`, { date: '2030-05-01', time: '20:00', hall: 'Hala X' }, admin);
      p = await stage();
      assert.deepEqual([p.final.date, p.final.hall, p.final.status], ['2030-05-01', 'Hala X', 'scheduled']);
    });

    it('tworzy, przełącza i usuwa sezony i dywizje', async () => {
      const season = (
        await call('POST', '/api/seasons', { name: 'Wiosna', match_format: 'bo3', rounds_per_pair: 2 }, admin)
      ).data;
      let data = await boot();
      assert.equal(data.activeSeason.id, season.id);
      assert.equal(data.seasons.filter((s) => s.status === 'active').length, 1);
      const generated = await call(
        'POST',
        '/api/matches/generate',
        { season_id: season.id, division_id: 1, start_date: '2027-03-06' },
        admin
      );
      assert.deepEqual(generated.data, { created: 56, rounds: 14, legs: 2 });
      assert.equal((await call('DELETE', `/api/seasons/${season.id}`, undefined, admin)).status, 400);
      await call('PUT', '/api/seasons/1', { status: 'active' }, admin);
      assert.equal((await call('DELETE', `/api/seasons/${season.id}`, undefined, admin)).status, 200);
      data = await boot();
      assert.equal(data.activeSeason.id, 1);
      assert.equal(data.seasons.length, 1);

      const division = (await call('POST', '/api/divisions', { name: 'Kobiety' }, admin)).data;
      assert.equal((await call('PUT', `/api/divisions/${division.id}`, { name: 'Liga Kobiet' }, admin)).status, 200);
      assert.equal((await call('DELETE', '/api/divisions/1', undefined, admin)).status, 400);
      assert.equal((await call('DELETE', `/api/divisions/${division.id}`, undefined, admin)).status, 200);
    });

    it('usunięcie drużyny usuwa jej zawodników i mecze', async () => {
      await call('DELETE', '/api/teams/8', undefined, admin);
      const data = await boot();
      assert.ok(!data.players.some((p) => p.team_id === 8));
      assert.ok(!data.matches.some((m) => m.homeId === 8 || m.awayId === 8));
    });

    it('rejestracja, zmiana hasła i usunięcie konta', async () => {
      const account = { name: 'Ewa', email: 'ewa@example.com', password: 'tajnehaslo' };
      assert.equal((await call('POST', '/api/auth/register', { ...account, password: 'krotk' })).status, 400);
      const created = await call('POST', '/api/auth/register', { ...account, role: 'admin' });
      assert.equal(created.data.user.role, 'fan');
      assert.equal((await call('POST', '/api/auth/register', { ...account, email: 'EWA@example.com' })).status, 409);
      const old = created.data.token;
      const change = (currentPassword) =>
        call('POST', '/api/auth/change-password', { currentPassword, newPassword: 'nowehaslo1' }, old);
      assert.equal((await change('zle')).status, 400);
      const fresh = (await change('tajnehaslo')).data.token;
      const me = async (token) => (await call('GET', '/api/auth/me', undefined, token)).data.user;
      assert.equal(await me(old), null);
      assert.equal((await me(fresh)).email, 'ewa@example.com');
      assert.equal((await call('POST', '/api/auth/delete-account', { password: 'zle' }, fresh)).status, 400);
      assert.equal((await call('POST', '/api/auth/delete-account', { password: 'nowehaslo1' }, fresh)).status, 200);
      assert.equal(await me(fresh), null);
      assert.equal((await call('POST', '/api/auth/delete-account', { password: 'admin123' }, admin)).status, 400);
    });

    it('zmiany zostają po ponownym uruchomieniu', async () => {
      await target.restart();
      assert.equal((await boot()).teams.find((t) => t.id === 1).name, 'Nowa');
    });

    it('zarządza kontami i nie zostawia ligi bez organizatora', async () => {
      const ola = { name: 'Ola', email: 'ola@example.com', password: 'haslo12345', role: 'admin' };
      assert.equal((await call('POST', '/api/users', { ...ola, password: 'x' }, admin)).status, 400);
      assert.equal((await call('POST', '/api/users', ola, admin)).status, 201);
      assert.equal((await call('POST', '/api/users', ola, admin)).status, 409);
      const token = (await call('POST', '/api/auth/login', ola)).data.token;
      const users = (await call('GET', '/api/users', undefined, token)).data;
      assert.ok(users.every((u) => !('password_hash' in u)));
      const id = (email) => users.find((u) => u.email === email).id;
      assert.equal((await call('PUT', `/api/users/${id('admin@liga.pl')}`, { role: 'fan' }, admin)).status, 400);
      assert.equal((await call('DELETE', `/api/users/${id('admin@liga.pl')}`, undefined, admin)).status, 400);
      await call('PUT', `/api/users/${id(ola.email)}`, { role: 'fan' }, admin);
      assert.equal((await call('GET', '/api/users', undefined, token)).status, 403);
      await call('PUT', `/api/users/${id(ola.email)}`, { password: 'innehaslo1' }, admin);
      assert.equal((await call('GET', '/api/users', undefined, token)).status, 401);
      assert.equal((await call('DELETE', `/api/users/${id(ola.email)}`, undefined, admin)).status, 200);
    });

    it('prowadzi nową ligę od pustej bazy do tabeli', async () => {
      const form = { name: 'Osiedlowa', season: 'Wiosna', divisions: ['A', ' ', 'B'], match_format: 'bo3' };
      assert.equal((await call('POST', '/api/league/reset', form, admin)).status, 400);
      const reset = await call('POST', '/api/league/reset', { ...form, confirm: 'USUŃ' }, admin);
      assert.equal(reset.status, 201);
      if (name === 'serwer') assert.match(reset.data.backup, /^league-.*\.db$/);
      let data = await boot(admin);
      assert.deepEqual(
        [data.league.name, data.seasons.length, data.divisions.map((d) => d.name), data.teams, data.players, data.news],
        ['Osiedlowa', 1, ['A', 'B'], [], [], []]
      );
      const [a, b] = data.divisions.map((d) => d.id);

      const names = [{ name: 'Iskra Volley', short: 'isk' }, { name: 'Orkan' }, { name: 'Wilki' }, { name: 'Rysie' }];
      const teams = (rows) => call('POST', '/api/teams/import', { division_id: a, rows }, admin);
      assert.equal((await teams([{ name: 'X' }, {}])).status, 400);
      assert.equal((await teams(names)).data.created, 4);
      data = await boot(admin);
      const id = (team) => data.teams.find((t) => t.name === team).id;
      assert.deepEqual([data.teams[0].short, data.teams[1].short], ['ISK', 'ORK']);
      const roster = [{ number: 7, name: 'Jan', height: 185 }, { name: 'Adam' }];
      await call('POST', '/api/players/import', { team_id: id('Iskra Volley'), rows: roster }, admin);
      const [jan] = (await boot()).players.filter((p) => p.name === 'Jan');

      const schedule = {
        division_id: a,
        start_date: '2027-03-06',
        interval_days: 3,
        first_time: '18:00',
        match_minutes: 60
      };
      assert.equal((await call('POST', '/api/matches/generate', schedule, admin)).data.created, 6);
      data = await boot();
      assert.deepEqual([...new Set(data.matches.map((m) => m.date))], ['2027-03-06', '2027-03-09', '2027-03-12']);
      assert.deepEqual([...new Set(data.matches.map((m) => m.time))], ['18:00', '19:00']);
      const move = { division_id: a, round: 1, date: '2027-04-01' };
      assert.equal((await call('POST', '/api/matches/move-round', move, admin)).data.moved, 2);

      const points = async (team) => (await boot()).standingsByDivision[a].find((r) => r.team.id === id(team)).points;
      const own = data.matches.filter((m) => [m.homeId, m.awayId].includes(id('Iskra Volley')));
      const side = (m) => (m.homeId === id('Iskra Volley') ? 'home' : 'away');
      const save = (m, body) => call('PUT', `/api/matches/${m.id}`, body, admin);

      const walkover = await save(own[0], { status: 'finished', walkover: side(own[0]) });
      assert.equal(walkover.data.sets.length, 2);
      assert.equal(await points('Iskra Volley'), 3);
      assert.equal((await call('POST', '/api/mvp/vote', { matchId: own[0].id, playerId: jan.id }, fan)).status, 400);

      const won = side(own[1]) === 'home' ? [25, 20] : [20, 25];
      const stats = [
        { player_id: jan.id, points: 14, aces: 2 },
        { player_id: 9999, points: 5 }
      ];
      assert.equal((await save(own[1], { sets: [won, won], stats, mvpPlayerId: jan.id })).data.mvpPlayerId, jan.id);
      const player = async () => (await boot()).players.find((p) => p.id === jan.id);
      assert.deepEqual([(await player()).points, (await player()).aces], [14, 2]);

      // A transfer keeps what the player did for the old team, also after the match is edited
      await call('PUT', `/api/players/${jan.id}`, { team_id: id('Orkan'), points: 10 }, admin);
      await save(own[1], { sets: [won, won], stats, mvpPlayerId: jan.id });
      assert.equal((await player()).points, 24);
      assert.equal((await boot()).matches.find((m) => m.id === own[1].id).mvpPlayerId, jan.id);

      assert.equal((await save(own[2], { status: 'postponed' })).data.status, 'postponed');
      assert.equal(await points('Iskra Volley'), 6);

      const penalty = { team_id: id('Iskra Volley'), points: -2, reason: 'Kara' };
      assert.equal((await call('POST', '/api/adjustments', { ...penalty, points: 0 }, admin)).status, 400);
      assert.equal((await call('POST', '/api/adjustments', penalty, admin)).status, 201);
      assert.equal(await points('Iskra Volley'), 4);
      const [saved] = (await boot()).adjustments;
      await call('DELETE', `/api/adjustments/${saved.id}`, undefined, admin);
      assert.equal(await points('Iskra Volley'), 6);

      const season = data.activeSeason.id;
      const edit = (body) => call('PUT', `/api/seasons/${season}`, body, admin);
      assert.equal((await edit({ match_format: 'bo5' })).status, 400);
      assert.equal((await edit({ status: 'archived' })).status, 400);
      assert.equal((await edit({ scoring_mode: 'win2' })).status, 200);
      assert.equal(await points('Iskra Volley'), 4);

      const toB = () => call('PUT', `/api/teams/${id('Rysie')}`, { division_id: b }, admin);
      assert.equal((await toB()).status, 400);
      assert.equal((await call('POST', '/api/matches/clear', { division_id: a }, admin)).data.deleted, 4);
      const left = (await boot()).matches.filter((m) => [m.homeId, m.awayId].includes(id('Rysie')));
      for (const m of left) await call('DELETE', `/api/matches/${m.id}`, undefined, admin);
      assert.equal((await toB()).status, 200);
    });

    it('przyjmuje tylko małe obrazy jako logo i edytuje treści', async () => {
      const team = (await boot()).teams[0];
      const logo = async (value) => (await call('PUT', `/api/teams/${team.id}`, { logo: value }, admin)).data.logo;
      assert.equal(await logo('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo=');
      assert.equal(await logo('data:image/svg+xml;base64,PHN2Zz4='), '');
      assert.equal(await logo('https://example.com/a.png'), '');
      const news = (await call('POST', '/api/news', { title: 'A', body: 'B' }, admin)).data;
      await call('PUT', `/api/news/${news.id}`, { title: 'C' }, admin);
      const sponsor = (await call('POST', '/api/sponsors', { name: 'S' }, admin)).data;
      await call(
        'PUT',
        `/api/sponsors/${sponsor.id}`,
        { website: 'javascript:alert(1)', tier: 'Partner Medyczny' },
        admin
      );
      const data = await boot();
      assert.deepEqual([data.news[0].title, data.news[0].body], ['C', 'B']);
      assert.deepEqual([data.sponsors[0].tier, data.sponsors[0].website], ['Partner Medyczny', '']);
    });
  });
}
