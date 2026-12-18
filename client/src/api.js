// Thin wrapper around fetch for the CreditSim backend. The login token is kept in sessionStorage
// (cleared when the tab closes) and sent as "Authorization: Bearer <token>".

const KEY = "creditsim_token";
let memoryToken = null;

export function getToken() {
  try { return sessionStorage.getItem(KEY) || memoryToken; } catch { return memoryToken; }
}
export function setToken(t) {
  memoryToken = t;
  try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY); } catch { /* storage blocked: memory only */ }
}

let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }

export async function api(method, path, body) {
  const token = getToken();
  let res;
  try {
    res = await fetch("/api" + path, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Cannot reach the server. Is the backend running?");
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401 && token) onUnauthorized();
  if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
  return data;
}
