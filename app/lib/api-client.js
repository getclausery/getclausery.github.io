/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Removing this notice is removal of copyright management information under 17 U.S.C. 1202.
   Source: https://github.com/getclausery/getclausery.github.io */

/* Client for the Clausery API backend (server/index.js).
   Used by the API plan: generate documents programmatically over HTTP without opening a browser.
   Import in the app: import { apiRender, apiUsage, createApiKey } from '../lib/api-client.js';
   The API base URL defaults to the same origin; set CLAUSERY_API_BASE to override. */

const BASE = (typeof globalThis !== 'undefined' && globalThis.location)
  ? (globalThis.process?.env?.CLAUSERY_API_BASE || `${globalThis.location.protocol}//${globalThis.location.hostname}${globalThis.location.port ? ':' + globalThis.location.port : ''}`)
  : process.env.CLAUSERY_API_BASE || 'http://localhost:3001';

function headers(apiKey) {
  return { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
}

async function json(path, { method = 'GET', body, apiKey } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method, headers: headers(apiKey), body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

/* Generate a document from a template over the API.
   templateBytes: Uint8Array of a .docx file
   data: object of answers keyed by tag name
   filename: optional output filename
   Returns a Blob (application/vnd.openxmlformats-officedocument.wordprocessingml.document) */
export async function apiRender(templateBytes, data, { apiKey, filename } = {}) {
  if (!apiKey) throw new Error('apiKey is required');
  const b64 = bytes => {
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  };
  const res = await fetch(`${BASE}/api/render`, {
    method: 'POST',
    headers: { ...headers(apiKey) },
    body: JSON.stringify({ templateBytes: b64(templateBytes), data, filename }),
  });
  if (!res.ok) {
    let msg;
    try { msg = (await res.json()).error || `HTTP ${res.status}`; } catch { msg = `HTTP ${res.status}`; }
    throw new Error(msg);
  }
  return res.blob();
}

/* Get usage for the current API key */
export async function apiUsage(apiKey) {
  if (!apiKey) throw new Error('apiKey is required');
  return json('/api/usage', { apiKey });
}

/* List all API keys for the authenticated user */
export async function apiKeys(apiKey) {
  if (!apiKey) throw new Error('apiKey is required');
  return json('/api/keys', { apiKey });
}

/* Create a new API key (call after purchasing the API plan) */
export async function createApiKey({ plan = 'api', name } = {}) {
  const res = await fetch(`${BASE}/api/keys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan, name }),
  });
  if (!res.ok) {
    let msg;
    try { msg = (await res.json()).error || `HTTP ${res.status}`; } catch { msg = `HTTP ${res.status}`; }
    throw new Error(msg);
  }
  return res.json();
}

/* Record a funnel event (trial start, paid close, site visit, etc.) */
export async function recordFunnelEvent({ type, value, source, label } = {}) {
  try {
    const res = await fetch(`${BASE}/api/funnel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, value: value || 1, source: source || 'frontend', label: label || '' }),
    });
    return await res.json();
  } catch (e) {
    // Never throw — funnel tracking is best-effort on the static frontend
    return { ok: false, error: e.message };
  }
}

/* Health check */
export async function apiHealth() {
  return json('/api/health');
}

export { BASE };
