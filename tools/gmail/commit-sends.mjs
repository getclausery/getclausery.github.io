/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Commit sends: after gmail.send_message has been called for each email in the send queue,
   this script records the confirmed sends in prospects.json, sent-log.json, and metrics.json.
   
   Usage:
     node tools/gmail/commit-sends.mjs --commit        # record all queued emails as sent
     node tools/gmail/commit-sends.mjs --commit --file <send-results.json>  # use explicit send results
*/

/* --- Config --- */
const fs = await import('node:fs');
const path = await import('node:path');

const PROSPECTS_FILE = 'tools/outbound/prospects.json';
const SEND_QUEUE = 'tools/outbound/outbox/send-queue.json';
const SENT_LOG = 'tools/outbound/outbox/sent-log.json';
const DISPATCH_LOG = 'tools/outbound/outbox/dispatch-log.json';
const METRICS_FILE = 'tools/metrics/metrics.json';
const FUNNEL_FILE = 'server/data/funnel-events.json';

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}
function today() { return new Date().toISOString().slice(0, 10); }
function nowISO() { return new Date().toISOString(); }
function weekKey(d = today()) {
  const now = new Date(d);
  const start = new Date(now.getFullYear(), 0, 1);
  const diff = now - start + (start.getDay() || 7) * 86400000;
  const weekNo = Math.ceil(diff / (7 * 86400000));
  return `${now.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/* --- Main --- */
async function main() {
  const args = process.argv.slice(2);
  const commit = args.includes('--commit');
  const resultsFileArg = args.find((a) => a.startsWith('--file='))?.split('=')[1] || args[args.indexOf('--file') + 1];
const resultsFile = resultsFileArg;

  const queue = readJson(SEND_QUEUE, { total: 0, emails: [] });
  const emails = queue.emails || [];

  if (emails.length === 0) {
    console.log('No emails in send queue. Run: node tools/outbound/email-generator.mjs --all --queue-only');
    return;
  }

  console.log(`=== COMMIT SENDS — ${emails.length} email(s) in queue ===`);

  // Load send results if provided (from gmail.send_message calls)
  let sendResults = {};
  if (resultsFile && fs.existsSync(resultsFile)) {
    const raw = readJson(resultsFile, {});
    for (const r of raw.results || []) {
      sendResults[r.to] = r;
    }
    console.log(`Loaded ${Object.keys(sendResults).length} send result(s) from ${resultsFile}`);
  }

  const data = readJson(PROSPECTS_FILE, { prospects: [], touch_cadence: [] });
  const prospectsById = {};
  for (const p of data.prospects) prospectsById[p.id] = p;

  const log = readJson(SENT_LOG, { sent: [], errors: [] });
  const dispatchLog = readJson(DISPATCH_LOG, { sent: [], errors: [] });
  const metrics = readJson(METRICS_FILE, { weeks: {} });
  const wk = weekKey();
  if (!metrics.weeks) metrics.weeks = {};
  if (!metrics.weeks[wk]) metrics.weeks[wk] = {};

  let sent = 0;
  let failed = 0;

  for (const e of emails) {
    const result = sendResults[e.to];
    const p = prospectsById[e.prospect_id];

    if (result && result.status === 'sent') {
      // Record in sent log
      log.sent.push({
        prospect_id: e.prospect_id,
        email: e.to,
        segment: e.segment,
        touch: e.touch,
        day: e.day,
        template: e.template,
        subject: e.subject,
        sent_at: result.sent_at || nowISO(),
        message_id: result.message_id || '',
        thread_id: result.thread_id || '',
        file: e.file || ''
      });

      // Update prospect
      if (p) {
        p.last_touch = today();
        p.touch_count += 1;
        p.status = 'contacted';
        if (e.touch >= 6) p.status = 'cadence-complete';
      }

      // Record in dispatch log
      dispatchLog.sent.push({
        prospect_id: e.prospect_id,
        email: e.to,
        segment: e.segment,
        touch: e.touch,
        template: e.template,
        subject: e.subject,
        sent_at: result.sent_at || nowISO(),
        dispatched_via: 'gmail-send-message',
        message_id: result.message_id || '',
        thread_id: result.thread_id || ''
      });

      // Funnel event
      const funnel = readJson(FUNNEL_FILE, { events: [] });
      funnel.events.push({
        type: 'outbound_sent',
        value: 1,
        date: today(),
        source: 'gmail-send-message',
        label: e.prospect_id + ' touch-' + e.touch,
        recordedAt: nowISO()
      });
      writeJson(FUNNEL_FILE, funnel);

      // Metrics
      metrics.weeks[wk].outbound_sent = (metrics.weeks[wk].outbound_sent || 0) + 1;

      sent++;
      console.log(`✓ ${e.to} touch-${e.touch} sent (message_id: ${result.message_id || 'n/a'})`);
    } else {
      // Send failed or not confirmed
      failed++;
      log.errors.push({
        prospect_id: e.prospect_id,
        email: e.to,
        error: result ? result.error || 'send not confirmed' : 'send not confirmed',
        at: nowISO()
      });
      dispatchLog.errors.push({
        prospect_id: e.prospect_id,
        email: e.to,
        error: result ? result.error || 'send not confirmed' : 'send not confirmed',
        at: nowISO()
      });
      console.error(`✗ ${e.to} touch-${e.touch} failed: ${result ? result.error || 'not confirmed' : 'not confirmed'}`);
    }
  }

  writeJson(SENT_LOG, log);
  writeJson(DISPATCH_LOG, dispatchLog);
  writeJson(PROSPECTS_FILE, data);
  writeJson(METRICS_FILE, metrics);

  console.log(`\n=== RESULT: ${sent} committed, ${failed} failed ===`);
  console.log(`Sent log: ${SENT_LOG}`);
  console.log(`Dispatch log: ${DISPATCH_LOG}`);
  console.log(`Prospects: ${PROSPECTS_FILE}`);
  console.log(`Metrics: ${METRICS_FILE}`);
}

main().catch((e) => { console.error(e); process.exit(1); });