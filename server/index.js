/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Removing this notice is removal of copyright management information under 17 U.S.C. 1202.
   Source: https://github.com/getclausery/getclausery.github.io */

/* Clausery API backend — programmatic document generation.
   Run with: node server/index.js   (or deploy to any Node host: Railway, Render, Fly, etc.)
   Config via env: PORT, API_BASE_URL, CORS_ORIGIN, API_DATA_DIR */

import express from 'express';
import { createServer } from 'node:http';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { renderDocxBytes, describeTemplateError, isDocxError } from '../app/lib/render.js';
import { PLANS } from '../app/lib/license.js';

const PORT = Number(process.env.PORT || 3001);
const API_BASE_URL = process.env.API_BASE_URL || `http://localhost:${PORT}`;
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
const DATA_DIR = process.env.API_DATA_DIR || join(process.cwd(), 'server/data');
const KEYS_FILE = join(DATA_DIR, 'api-keys.json');
const USAGE_FILE = join(DATA_DIR, 'usage.json');
const FUNNEL_FILE = join(DATA_DIR, 'funnel-events.json');

mkdirSync(DATA_DIR, { recursive: true });

/* --- tiny JSON store (replace with Postgres/Redis in production) --- */
function readJson(file, fallback) {
  if (!existsSync(file)) return fallback;
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, data) { writeFileSync(file, JSON.stringify(data, null, 2)); }

let keys = readJson(KEYS_FILE, {});        // keyId -> { plan, name, createdAt, rendersThisMonth, _month }
let usage = readJson(USAGE_FILE, {});     // YYYY-MM -> { renders, byKey: { keyId: n } }
let funnelEvents = readJson(FUNNEL_FILE, { events: [] }); // { events: [{type, value, date, source}] }

function saveKeys() { writeJson(KEYS_FILE, keys); }
function saveUsage() { writeJson(USAGE_FILE, usage); }
function saveFunnel() { writeJson(FUNNEL_FILE, funnelEvents); }

/* Reset monthly quotas at the start of a new month. */
function rotateMonth() {
  const month = new Date().toISOString().slice(0, 7);
  if (!usage[month]) usage[month] = { renders: 0, byKey: {} };
  for (const k of Object.values(keys)) {
    if (k._month !== month) { k.rendersThisMonth = 0; k._month = month; }
  }
  saveKeys(); saveUsage();
}
setInterval(rotateMonth, 60000);
rotateMonth();

/* --- auth: API keys are CLSY-api-<id>  (issued by POST /api/keys after purchase) --- */
export function authenticate(req, res, next) {
  const auth = req.headers.authorization || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (!m) return res.status(401).json({ error: 'Missing Authorization: Bearer <api-key> header' });
  const key = m[1];
  if (!key.startsWith('CLSY-api-')) return res.status(401).json({ error: 'API key must start with CLSY-api-' });

  const keyId = key.slice(9);
  const record = keys[keyId];
  if (!record) return res.status(401).json({ error: 'Unknown API key' });

  const plan = PLANS[record.plan] || PLANS.free;
  if (!plan.api) return res.status(403).json({ error: 'This key does not have API access' });

  // quota check
  const quota = plan.apiRendersPerMonth || 0;
  if (quota && record.rendersThisMonth >= quota) {
    return res.status(429).json({ error: 'Monthly render quota exceeded', quota, used: record.rendersThisMonth });
  }

  req.apiKey = { id: keyId, ...record, plan: record.plan };
  next();
}

/* --- create the app --- */
const app = express();
app.use(express.json({ limit: '25mb' }));
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN);
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});
app.set('trust proxy', 1);

/* Health check */
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'clausery-api', version: '1.0.0', time: new Date().toISOString() });
});

/* List your own keys (authenticated) */
app.get('/api/keys', authenticate, (req, res) => {
  const list = Object.entries(keys).map(([id, k]) => ({
    id, plan: k.plan, name: k.name, createdAt: k.createdAt,
    rendersThisMonth: k.rendersThisMonth || 0,
    quota: (PLANS[k.plan] || PLANS.free).apiRendersPerMonth || 0,
  }));
  res.json({ keys: list });
});

/* Create a new API key (no auth — call this after purchase) */
app.post('/api/keys', (req, res) => {
  const { plan = 'api', name } = req.body || {};
  if (!PLANS[plan] || !PLANS[plan].api) return res.status(400).json({ error: 'Plan does not include API access' });
  const id = randomUUID().replace(/-/g, '').slice(0, 16);
  const key = `CLSY-api-${id}`;
  keys[id] = { plan, name: name || '', createdAt: new Date().toISOString(), rendersThisMonth: 0, _month: new Date().toISOString().slice(0, 7) };
  saveKeys();
  res.status(201).json({ key, id, plan, name: keys[id].name, note: 'Store this key. It cannot be shown again.' });
});

/* Render a document (authenticated, metered) */
app.post('/api/render', authenticate, async (req, res) => {
  const { templateBytes, data, filename } = req.body || {};
  if (!templateBytes) return res.status(400).json({ error: 'templateBytes (base64 .docx) is required' });
  if (!data || typeof data !== 'object') return res.status(400).json({ error: 'data (JSON object of answers) is required' });

  let template;
  try { template = Uint8Array.from(Buffer.from(templateBytes, 'base64'), (c) => c); } catch {
    return res.status(400).json({ error: 'templateBytes must be base64-encoded' });
  }

  let rendered;
  try { rendered = await renderDocxBytes(template, data); } catch (err) {
    if (isDocxError(err)) return res.status(400).json({ error: describeTemplateError(err).join('; ') });
    return res.status(500).json({ error: String(err.message || err) });
  }

  const record = keys[req.apiKey.id];
  record.rendersThisMonth = (record.rendersThisMonth || 0) + 1;
  const month = new Date().toISOString().slice(0, 7);
  usage[month] = usage[month] || { renders: 0, byKey: {} };
  usage[month].renders++;
  usage[month].byKey[req.apiKey.id] = (usage[month].byKey[req.apiKey.id] || 0) + 1;
  saveKeys(); saveUsage();

  const outName = filename || 'document.docx';
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="${outName}"`);
  res.setHeader('X-Clausery-Renders-This-Month', String(record.rendersThisMonth));
  res.send(Buffer.from(rendered));
});

/* Funnel event webhook — records trial_start, paid_close, site_visit, etc.
   Called by the frontend (app/main.js) and by automation tools.
   No auth required — events are append-only and idempotent by (type, date, source). */
app.post('/api/funnel', (req, res) => {
  const { type, value = 1, date, source = 'web', label } = req.body || {};
  if (!type) return res.status(400).json({ error: 'type is required' });
  const d = date || new Date().toISOString().slice(0, 10);
  // Idempotency: don't duplicate identical events same day/source
  const exists = funnelEvents.events.some((e) => e.type === type && e.date === d && e.source === source);
  if (!exists) {
    funnelEvents.events.push({ type, value: Number(value), date: d, source, label: label || '', recordedAt: new Date().toISOString() });
    saveFunnel();
  }
  res.json({ ok: true, recorded: !exists, total: funnelEvents.events.length });
});

/* Automation trigger endpoint — called by external systems or cron
   to start the outbound + content + metrics pipeline. Returns immediately;
   the pipeline runs asynchronously via the daemon or automate.mjs. */
app.post('/api/automation/trigger', (req, res) => {
  const { type = 'daily' } = req.body || {};
  const event = {
    type: 'automation_triggered',
    value: 1,
    date: new Date().toISOString().slice(0, 10),
    source: 'webhook',
    label: type,
    recordedAt: new Date().toISOString()
  };
  funnelEvents.events.push(event);
  saveFunnel();
  res.json({ ok: true, triggered: type, pipeline: 'clausery-automation', event_id: event.recordedAt });
});

/* Usage report (authenticated) */
app.get('/api/usage', authenticate, (req, res) => {
  const key = req.apiKey;
  const month = new Date().toISOString().slice(0, 7);
  const plan = PLANS[key.plan] || PLANS.free;
  const quota = plan.apiRendersPerMonth || 0;
  res.json({
    keyId: key.id, plan: key.plan, month,
    rendersThisMonth: key.rendersThisMonth || 0,
    quota, remaining: Math.max(0, quota - (key.rendersThisMonth || 0)),
    overagePer1000: 8,
    allTime: Object.values(usage).reduce((a, m) => a + m.renders, 0),
  });
});

/* --- start --- */
const server = createServer(app);
server.listen(PORT, () => {
  console.log(`Clausery API listening on ${API_BASE_URL} (port ${PORT})`);
  console.log(`Data dir: ${DATA_DIR}`);
});

export default app;
