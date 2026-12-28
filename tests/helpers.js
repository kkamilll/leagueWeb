import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createDemoBackend } from '../client/src/demo/backend.js';

const root = path.join(import.meta.dirname, '..');

function freePort() {
  return new Promise((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/** Starts server/index.js on a temporary database. Rejects with the log if it exits early. */
export async function startServer(env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'volley-'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  let child;
  let log = '';

  const run = () =>
    new Promise((resolve, reject) => {
      child = spawn(process.execPath, ['server/index.js'], {
        cwd: root,
        env: {
          ...process.env,
          NODE_ENV: 'test',
          JWT_SECRET: '',
          ADMIN_EMAIL: '',
          ADMIN_PASSWORD: '',
          DEMO_DATA: '',
          CORS_ORIGIN: '',
          HOST: '127.0.0.1',
          PORT: String(port),
          DB_PATH: path.join(dir, 'league.db'),
          ...env
        }
      });
      const onData = (chunk) => {
        log += chunk;
        if (log.includes('running on')) resolve();
      };
      child.stdout.on('data', onData);
      child.stderr.on('data', onData);
      child.once('exit', () => reject(new Error(log)));
    });
  const kill = () =>
    new Promise((resolve) => {
      child.once('exit', resolve);
      child.kill();
    });

  try {
    await run();
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw err;
  }
  return {
    base,
    log: () => log,
    call: async (method, url, body, token, headers = {}) => {
      const res = await fetch(base + url, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      return { status: res.status, headers: res.headers, data: await res.json().catch(() => null) };
    },
    restart: async () => {
      await kill();
      log = '';
      await run();
    },
    stop: async () => {
      await kill();
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  };
}

export async function startDemo() {
  const require = createRequire(path.join(root, 'client', 'package.json'));
  const SQL = await require('sql.js')();
  let saved = null;
  const store = { load: () => saved, save: (bytes) => (saved = bytes) };
  let backend = await createDemoBackend(SQL, store);
  return {
    call: (method, url, body, token) =>
      backend.request({ method, url, body, headers: token ? { authorization: `Bearer ${token}` } : {} }),
    restart: async () => {
      backend = await createDemoBackend(SQL, store);
    },
    stop: () => {}
  };
}
