// `vite build --mode demo` (GitHub Pages): no server, the API runs in the browser.
export const IS_DEMO = import.meta.env.MODE === 'demo';
// Set when the frontend is hosted separately from the API, e.g. https://api.example.com
const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

const TOKEN_KEY = 'vpl_auth_token';
const VOTER_KEY = 'vpl_voter_id';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getVoterId() {
  let id = localStorage.getItem(VOTER_KEY);
  if (!id) {
    id = 'v_' + [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(VOTER_KEY, id);
  }
  return id;
}

export async function api(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'x-voter-id': getVoterId(),
    ...(options.headers || {})
  };
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const { status, data } = await send(path, { ...options, headers });
  if (status >= 400) {
    const err = new Error(data.error || `Błąd serwera (${status})`);
    err.status = status;
    throw err;
  }
  return data;
}

async function send(path, { method = 'GET', headers, body }) {
  if (IS_DEMO) {
    const { demoRequest } = await import('./demo');
    // Express exposes header names in lower case
    const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    return demoRequest({ method, url: path, headers: lower, body });
  }
  let res;
  try {
    res = await fetch(API_URL + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.');
  }
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

/** "Dziś", "Jutro", "Za 3 dni", "Wczoraj", "3 dni temu" - relative to the local calendar day. */
export function relativeDayLabel(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = String(isoDate).split('-').map(Number);
  if (!y || !m || !d) return '';
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((target - today) / 86400000);
  if (diff === 0) return 'Dziś';
  if (diff === 1) return 'Jutro';
  if (diff === -1) return 'Wczoraj';
  if (diff > 1) return `Za ${diff} dni`;
  return `${-diff} dni temu`;
}

export function formatDatePL(isoDate) {
  if (!isoDate) return '';
  const parts = String(isoDate).split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  const months = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
  return `${Number(d)} ${months[Number(m) - 1] || m} ${y}`;
}
