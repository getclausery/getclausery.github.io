/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Auto-reply detection: processes Gmail messages (from your list_messages call)
   to find replies from prospects, marks them as replied, and records funnel events.
   
   Workflow:
     1. You call: gmail.list_messages with q="from:<prospect-domain>" 
     2. Pass message results to: node tools/gmail/check-replies.mjs --process
     3. Script matches messages to prospects, marks them replied, records outbound_reply
   
   Or run without --process to see the Gmail search queries to run.
*/

/* --- Config --- */
const fs = await import('node:fs');
const path = await import('node:path');

const PROSPECTS_FILE = 'tools/outbound/prospects.json';
const SENT_LOG = 'tools/outbound/outbox/sent-log.json';
const METRICS_FILE = 'tools/metrics/metrics.json';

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

/* --- Build Gmail search queries for each unreplied prospect --- */
function buildQueries() {
  const data = readJson(PROSPECTS_FILE, { prospects: [] });
  const unreplied = data.prospects.filter((p) => !p.replied && !p.converted && p.status === 'contacted');

  console.log('=== GMAIL REPLY CHECK — Search Queries ===');
  console.log('Run these in Gmail (or via gmail.list_messages connector):');
  console.log('');

  for (const p of unreplied) {
    const domain = p.email.split('@')[1];
    console.log(`# ${p.email} (${p.company})`);
    console.log(`  q="from:${domain}"`);
    console.log(`  q="from:${p.email}"`);
    console.log('');
  }

  if (unreplied.length === 0) {
    console.log('No unreplied prospects found.');
  } else {
    console.log(`=== Found ${unreplied.length} prospect(s) awaiting response ===');
    console.log('');
    console.log('After running the searches, pass results to:');
    console.log('  node tools/gmail/check-replies.mjs --process');
  }
}

/* --- Process Gmail messages and mark replied prospects --- */
function processReplies(messageResults) {
  const data = readJson(PROSPECTS_FILE, { prospects: [] });
  const log = readJson(SENT_LOG, { sent: [] });
  const metrics = readJson(METRICS_FILE, { weeks: {} });

  const prospectsByEmail = {};
  for (const p of data.prospects) {
    prospectsByEmail[p.email.toLowerCase()] = p;
  }

  const sentByEmail = {};
  for (const s of (log.sent || [])) {
    if (!sentByEmail[s.email]) sentByEmail[s.email] = [];
    sentByEmail[s.email].push(s);
  }

  let repliedCount = 0;
  let convertedCount = 0;

  for (const msg of messageResults) {
    const sender = (msg.sender || '').toLowerCase();
    const subject = (msg.subject || '').toLowerCase();

    // Match sender to a prospect email
    const matchedProspect = Object.entries(prospectsByEmail).find(([email, p]) =>
      sender === email.toLowerCase() || sender.includes(email.split('@')[0].toLowerCase())
    );

    if (!matchedProspect) continue;

    const [prospectEmail, prospect] = matchedProspect;
    if (prospect.replied || prospect.converted) continue;

    // Check if it's an unsubscribe request
    const isUnsubscribe = subject.includes('unsubscribe') || subject.includes('stop');
    const isInterested = subject.includes('interested') || subject.includes('yes') ||
                         subject.includes('reply') || subject.includes('templates');

    prospect.replied = true;
    if (isUnsubscribe) {
      prospect.status = 'unsubscribed';
      console.log(`📪 ${prospectEmail} — UNSUBSCRIBED (removed from list)`);
    } else if (isInterested) {
      prospect.status = 'interested';
      convertedCount++;
      console.log(`✅ ${prospectEmail} — INTERESTED (marked for follow-up)`);
    } else {
      prospect.status = 'replied';
      repliedCount++;
      console.log(`📬 ${prospectEmail} — REPLIED (${subject.slice(0, 50)}...)`);
    }

    // Record outbound_reply funnel event
    const wk = weekKey();
    if (!metrics.weeks) metrics.weeks = {};
    if (!metrics.weeks[wk]) metrics.weeks[wk] = {};
    if (!metrics.weeks[wk].outbound_replies) metrics.weeks[wk].outbound_replies = 0;
    metrics.weeks[wk].outbound_replies += 1;
  }

  writeJson(PROSPECTS_FILE, data);
  writeJson(METRICS_FILE, metrics);

  console.log('');
  console.log(`=== RESULT: ${repliedCount} replied, ${convertedCount} interested ===');
  console.log('Prospects updated. Funnel event outbound_reply recorded.');
}

/* --- Main --- */
async function main() {
  const args = process.argv.slice(2);
  const processMode = args.includes('--process');

  if (processMode) {
    // Read message results from stdin or a file
    let input;
    if (args.includes('--file')) {
      const fileIdx = args.indexOf('--file');
      const file = args[fileIdx + 1];
      input = JSON.parse(fs.readFileSync(file, 'utf8'));
    } else {
      // Try to read from a replies file if it exists
      const repliesFile = 'tools/gmail/replies.json';
      if (fs.existsSync(repliesFile)) {
        input = readJson(repliesFile, { messages: [] });
      } else {
        console.error('No reply messages provided.');
        console.error('Usage:');
        console.error('  1. Save Gmail list_messages results to tools/gmail/replies.json');
        console.error('  2. Run: node tools/gmail/check-replies.mjs --process --file tools/gmail/replies.json');
        process.exit(1);
      }
    }

    const messages = input.messages || input || [];
    processReplies(messages);
  } else {
    buildQueries();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
