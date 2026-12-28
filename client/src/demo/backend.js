// Runs the real server API (server/api.js) in the browser on SQLite compiled to WebAssembly.
import { registerApi } from '../../../server/api.js';
import { initSchema, seedIfEmpty } from '../../../server/schema.js';

/** The subset of node:sqlite used by the API, on top of sql.js. */
function wrapDatabase(raw) {
  return {
    exec: (sql) => void raw.exec(sql),
    prepare: (sql) => {
      const read = (params, limit) => {
        const stmt = raw.prepare(sql);
        try {
          stmt.bind(params);
          const rows = [];
          while (rows.length < limit && stmt.step()) rows.push(stmt.getAsObject());
          return rows;
        } finally {
          stmt.free();
        }
      };
      return {
        all: (...params) => read(params, Infinity),
        get: (...params) => read(params, 1)[0],
        run: (...params) => {
          raw.run(sql, params);
          return {
            changes: raw.getRowsModified(),
            lastInsertRowid: raw.exec('SELECT last_insert_rowid()')[0].values[0][0]
          };
        }
      };
    }
  };
}

const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function derive(password, salt) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const params = { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 100000 };
  return hex(await crypto.subtle.deriveBits(params, key, 256));
}

// The visitor owns the whole demo database, so tokens only need to remember who is signed in.
const demoAuth = {
  async hashPassword(password) {
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    return `${salt}:${await derive(password, salt)}`;
  },
  async verifyPassword(password, stored) {
    if (!stored) return false;
    const [salt, key] = stored.split(':');
    return (await derive(password, salt)) === key;
  },
  passwordVersion: (hash) => String(hash).slice(-16),
  signToken: ({ id, pv }) => `demo.${id}.${pv}`,
  verifyToken: (token) => {
    const [kind, id, pv] = String(token).split('.');
    return kind === 'demo' ? { id: Number(id), pv } : null;
  }
};

/** Minimal router with the Express methods that registerApi uses. */
function createRouter() {
  const middleware = [];
  const routes = [];
  const add =
    (method) =>
    (path, ...handlers) => {
      const keys = [];
      const pattern = path.replace(/:(\w+)/g, (_m, key) => {
        keys.push(key);
        return '([^/]+)';
      });
      routes.push({ method, regex: new RegExp(`^${pattern}$`), keys, handlers });
    };

  return {
    app: {
      get: add('GET'),
      post: add('POST'),
      put: add('PUT'),
      delete: add('DELETE'),
      use: (...args) => {
        if (typeof args[0] === 'function') middleware.push(...args);
        else routes.push({ method: null, regex: new RegExp(`^${args[0]}(/|$)`), keys: [], handlers: args.slice(1) });
      }
    },
    handle: ({ method, url, body, headers }) =>
      new Promise((resolve, reject) => {
        const { pathname, searchParams } = new URL(url, 'http://demo.local');
        const route = routes.find((r) => (!r.method || r.method === method) && r.regex.test(pathname));
        const values = route.regex.exec(pathname).slice(1);
        const req = {
          method,
          headers,
          body,
          query: Object.fromEntries(searchParams),
          params: Object.fromEntries(route.keys.map((key, i) => [key, values[i]]))
        };
        let status = 200;
        const res = {
          status(code) {
            status = code;
            return res;
          },
          json(data) {
            // A copy, so the interface never shares objects with the backend
            resolve({ status, data: JSON.parse(JSON.stringify(data)) });
          }
        };
        const chain = [...middleware, ...route.handlers];
        const next = (err) => {
          if (err) return reject(err);
          try {
            chain.shift()(req, res, next);
          } catch (error) {
            reject(error);
          }
        };
        next();
      })
  };
}

/**
 * @param SQL    initialised sql.js module
 * @param store  { load() -> Uint8Array | null, save(Uint8Array) }
 */
export async function createDemoBackend(SQL, store) {
  const saved = store.load();
  const raw = new SQL.Database(saved || undefined);
  const db = wrapDatabase(raw);
  const enableForeignKeys = () => raw.exec('PRAGMA foreign_keys = ON;');
  enableForeignKeys();
  initSchema(db); // also adds columns missing from an older copy
  if (!saved) {
    seedIfEmpty(db, {
      demoData: true,
      accounts: [
        {
          email: 'admin@liga.pl',
          name: 'Organizator Ligi',
          role: 'admin',
          passwordHash: await demoAuth.hashPassword('admin123')
        },
        {
          email: 'kibic@liga.pl',
          name: 'Jan Kibic',
          role: 'fan',
          passwordHash: await demoAuth.hashPassword('kibic123')
        }
      ]
    });
  }

  const router = createRouter();
  const pass = (_req, _res, next) => next();
  registerApi(router.app, {
    db,
    auth: demoAuth,
    isProd: false,
    limits: { login: pass, register: pass, vote: pass, apply: pass }
  });

  return {
    async request(req) {
      const result = await router.handle(req);
      if (req.method !== 'GET' && result.status < 400) {
        store.save(raw.export());
        enableForeignKeys(); // export() reopens the database, which resets this setting
      }
      return result;
    }
  };
}
