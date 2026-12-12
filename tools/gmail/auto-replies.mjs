/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Auto-reply detection: calls gmail.list_messages to find replies from prospects,
   marks them as replied/interested/unsubscribed, and records funnel events.
   Designed for fully automated operation — no manual steps required.

   Usage:
     node tools/gmail/auto-replies.mjs          # show Gmail search queries to run
     node tools/gmail/auto-replies.mjs --process  # process reply messages (from gmail.list_results)

   The agent calls gmail.list_messages for each search query, saves results to
   tools/gmail/replies.json, then runs this script with --process to update prospects.
*/

/* --- Config --- */
const fs = await import('node:fs');
const path = await import('node:path');

const PROSPECTS_FILE = 'tools/outbound/prospects.json';
const SENT_LOG = 'tools/outbound/outbox/sent-log.json';
const METRICS_FILE = 'tools/metrics/metrics.json';
const REPLIES_FILE = 'tools/gmail/replies.json';

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}
function today() { return new Date().toISOString().slice(0, 10); }
function weekKey(d = today()) {
  const now = new Date(d);
  const start = new Date(now.getFullYear(), 0, 1);
  const diff = now - start + (start.getDay() || 7) * 86400000;
  const weekNo = Math.ceil(diff / (7 * 86400000));
  return `${now.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/* --- Build Gmail search queries for all unreplied contacted prospects --- */
function buildQueries() {
  const data = readJson(PROSPECTS_FILE, { prospects: [] });
  const unreplied = data.prospects.filter((p) => !p.replied && !p.converted && p.status === 'contacted');

  console.log('=== AUTO-REPLY DETECTION — Gmail Search Queries ===');
  console.log('Run these via gmail.list_messages connector:');
  console.log('');

  const domains = [...new Set(unreplied.map((p) => p.email.split('@')[1]))];

  // One query per domain
  for (const domain of domains) {
    console.log('gmail.list_messages({ q: "from:' + domain + '" })');
  }

  // Also individual queries for high-value prospects
  for (const p of unreplied.slice(0, 10)) {
    console.log('gmail.list_messages({ q: "from:' + p.email + '" })');
  }

  if (unreplied.length === 0) {
    console.log('No unreplied prospects found.');
  } else {
    console.log('');
    console.log('=== ' + unreplied.length + ' prospect(s) awaiting response ===');
    console.log('');
    console.log('After running the searches:');
    console.log('  1. Save results to tools/gmail/replies.json');
    console.log('  2. Run: node tools/gmail/auto-replies.mjs --process');
  }
}

/* --- Process Gmail messages and mark replied prospects --- */
function processReplies(messageResults) {
  const data = readJson(PROSPECTS_FILE, { prospects: [] });
  const metrics = readJson(METRICS_FILE, { weeks: {} });

  const prospectsByEmail = {};
  for (const p of data.prospects) {
    prospectsByEmail[p.email.toLowerCase()] = p;
  }

  let repliedCount = 0;
  let interestedCount = 0;
  let unsubscribedCount = 0;

  const messages = messageResults.messages || messageResults || [];

  for (const msg of messages) {
    const sender = (msg.sender || msg.from || '').toLowerCase();
    const subject = (msg.subject || '').toLowerCase();
    const snippet = (msg.snippet || '').toLowerCase();

    // Match sender to a prospect email
    const matched = Object.entries(prospectsByEmail).find(([email, p]) =>
      sender === email.toLowerCase() ||
      sender.includes(email.split('@')[0].toLowerCase())
    );

    if (!matched) continue;

    const [prospectEmail, prospect] = matched;
    if (prospect.replied || prospect.converted) continue;

    prospect.replied = true;

    const isUnsubscribe = subject.includes('unsubscribe') || subject.includes('stop') ||
                          snippet.includes('unsubscribe') || snippet.includes('stop');
    const isInterested = subject.includes('interested') || subject.includes('yes') ||
                         subject.includes('reply') || subject.includes('templates') ||
                         snippet.includes('interested') || snippet.includes('yes') ||
                         snippet.includes('templates');

    if (isUnsubscribe) {
      prospect.status = 'unsubscribed';
      unsubscribedCount++;
      console.log('📪 ' + prospectEmail + ' — UNSUBSCRIBED');
    } else if (isInterested) {
      prospect.status = 'interested';
      interestedCount++;
      console.log('✅ ' + prospectEmail + ' — INTERESTED');
    } else {
      prospect.status = 'replied';
      repliedCount++;
      console.log('📬 ' + prospectEmail + ' — REPLIED');
    }
  }

  // Record outbound_reply funnel event
  const wk = weekKey();
  if (!metrics.weeks) metrics.weeks = {};
  if (!metrics.weeks[wk]) metrics.weeks[wk] = {};
  const totalReplies = repliedCount + interestedCount + unsubscribedCount;
  if (!metrics.weeks[wk].outbound_replies) metrics.weeks[wk].outbound_replies = 0;
  metrics.weeks[wk].outbound_replies += totalReplies;

  writeJson(PROSPECTS_FILE, data);
  writeJson(METRICS_FILE, metrics);

  console.log('');
  console.log('=== RESULT: ' + repliedCount + ' replied, ' + interestedCount + ' interested, ' + unsubscribedCount + ' unsubscribed ===');
  console.log('Prospects updated. Funnel event outbound_reply recorded.');
}

/* --- Main --- */
async function main() {
  const args = process.argv.slice(2);
  const processMode = args.includes('--process');

  if (processMode) {
    let input;
    if (args.includes('--file')) {
      const fileIdx = args.indexOf('--file');
      const file = args[fileIdx + 1];
      input = JSON.parse(fs.readFileSync(file, 'utf8'));
    } else if (fs.existsSync(REPLIES_FILE)) {
      input = readJson(REPLIES_FILE, { messages: [] });
    } else {
      console.error('No reply messages provided.');
      console.error('Usage:');
      console.error('  1. Run gmail.list_messages for each search query above');
      console.error('  2. Save results to tools/gmail/replies.json');
      console.error('  3. Run: node tools/gmail/auto-replies.mjs --process');
      process.exit(1);
    }

    processReplies(input);
  } else {
    buildQueries();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
