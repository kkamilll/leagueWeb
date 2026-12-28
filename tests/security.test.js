import { it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer } from './helpers.js';

const SECRET = crypto.randomBytes(32).toString('hex');
const production = {
  NODE_ENV: 'production',
  JWT_SECRET: SECRET,
  ADMIN_EMAIL: 'szef@example.com',
  ADMIN_PASSWORD: 'mocnehaslo1'
};

it('produkcja nie startuje bez klucza, z krótkim lub z demo hasłem', async () => {
  await assert.rejects(startServer({ NODE_ENV: 'production' }), /JWT_SECRET/);
  await assert.rejects(startServer({ ...production, ADMIN_PASSWORD: 'abc' }), /ADMIN_PASSWORD/);
  await assert.rejects(startServer({ ...production, ADMIN_PASSWORD: 'admin123' }), /demo hasła/);
});

it('produkcja zaczyna od pustej ligi, bez kont demo', async () => {
  const s = await startServer(production);
  try {
    const { data, headers } = await s.call('GET', '/api/bootstrap');
    assert.equal(data.teams.length, 0);
    assert.equal(data.divisions.length, 1);
    assert.equal(data.league.require_login_to_vote, 1);
    assert.match(headers.get('content-security-policy'), /script-src 'self';/);
    assert.ok(headers.get('strict-transport-security'));
    assert.equal(headers.get('access-control-allow-origin'), null);
    assert.equal(
      (await s.call('POST', '/api/auth/login', { email: 'admin@liga.pl', password: 'admin123' })).status,
      401
    );
    assert.equal(
      (await s.call('POST', '/api/auth/login', { email: 'szef@example.com', password: 'mocnehaslo1' })).status,
      200
    );
  } finally {
    await s.stop();
  }
});

it('odrzuca podrobiony token', async () => {
  const s = await startServer(production);
  try {
    const { token } = (await s.call('POST', '/api/auth/login', { email: 'szef@example.com', password: 'mocnehaslo1' }))
      .data;
    const me = async (t) => (await s.call('GET', '/api/auth/me', undefined, t)).data.user;
    assert.equal((await me(token)).role, 'admin');
    const [, body, sig] = token.split('.');
    const none = Buffer.from('{"alg":"none"}').toString('base64url');
    assert.equal(await me(`${none}.${body}.`), null);
    assert.equal(await me(`${none}.${body}.${sig}`), null);
    assert.equal(await me('a.b.c'), null);
  } finally {
    await s.stop();
  }
});

it('blokuje zgadywanie haseł, a CORS wpuszcza tylko wskazaną domenę', async () => {
  const s = await startServer({ CORS_ORIGIN: 'https://liga.example' });
  try {
    const origin = async (o) =>
      (await s.call('GET', '/api/health', undefined, null, { Origin: o })).headers.get('access-control-allow-origin');
    assert.equal(await origin('https://liga.example'), 'https://liga.example');
    assert.equal(await origin('https://zla.example'), null);
    const statuses = [];
    for (let i = 0; i < 16; i++) {
      statuses.push((await s.call('POST', '/api/auth/login', { email: 'admin@liga.pl', password: 'zle' })).status);
    }
    assert.equal(statuses[14], 401);
    assert.equal(statuses[15], 429);
  } finally {
    await s.stop();
  }
});
