import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import { createDemoBackend } from './backend';

const DB_KEY = 'vpl_demo_db';

const store = {
  load() {
    try {
      const saved = localStorage.getItem(DB_KEY);
      return saved ? Uint8Array.from(atob(saved), (c) => c.charCodeAt(0)) : null;
    } catch {
      return null;
    }
  },
  save(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    try {
      localStorage.setItem(DB_KEY, btoa(binary));
    } catch {
      /* storage full or blocked: changes last until the page is closed */
    }
  }
};

let backend = null;

async function start() {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  try {
    return await createDemoBackend(SQL, store);
  } catch (err) {
    // A damaged or outdated copy: start again from sample data
    console.error(err);
    localStorage.removeItem(DB_KEY);
    return createDemoBackend(SQL, store);
  }
}

// Another tab changed the data: load it again on the next request.
window.addEventListener('storage', (e) => {
  if (e.key === DB_KEY) backend = null;
});

export async function demoRequest(req) {
  backend ||= start();
  return (await backend).request(req);
}

export function resetDemo() {
  localStorage.removeItem(DB_KEY);
  localStorage.removeItem('vpl_auth_token');
  window.location.reload();
}
