/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery.
   Sequence tracker: checks which prospects are due for their next touch,
   flags replied/converted prospects, and reports daily outbound status.
   Usage: node tools/outbound/sequence-tracker.mjs */

/* --- Config --- */
const PROSPECTS_FILE = 'tools/outbound/prospects.json';
const SENT_LOG = 'tools/outbound/outbox/sent-log.json';
const MAX_DAILY = 40;

const fs = await import('node:fs');

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
}
function today() { return new Date().toISOString().slice(0, 10); }

async function main() {
  const args = process.argv.slice(2);
  const checkReplies = args.includes('--check-replies');

  const data = readJson(PROSPECTS_FILE);
  const log = readJson(SENT_LOG);
  const sent = log.sent || [];
  const todayStr = today();

  // Count today's sends
  const todaySends = sent.filter((s) => s.sent_at === todayStr).length;
  const remaining = Math.max(0, MAX_DAILY - todaySends);

  // Determine due touches for each prospect
  const cadence = data.touch_cadence || [];
  const due = [];
  const overdue = [];
  const completed = [];
  const replied = [];
  const converted = [];

  for (const p of data.prospects) {
    if (p.replied) { replied.push(p); continue; }
    if (p.converted) { converted.push(p); continue; }
    if (p.status === 'cadence-complete') { completed.push(p); continue; }

    const nextTouchNum = p.touch_count + 1;
    const touch = cadence.find((c) => c.touch === nextTouchNum);
    if (!touch) { completed.push(p); continue; }

    const last = p.last_touch || p.created_at;
    const dueDate = new Date(last);
    dueDate.setDate(dueDate.getDate() + touch.day);

    if (todayStr >= dueDate.toISOString().slice(0, 10)) {
      if (todayStr > dueDate.toISOString().slice(0, 10)) overdue.push({ prospect: p, touch });
      else due.push({ prospect: p, touch });
    }
  }

  console.log('=== CLAUSERY OUTBOUND SEQUENCE TRACKER ===');
  console.log(`Date: ${todayStr}`);
  console.log(`Sends today: ${todaySends} / ${MAX_DAILY} (remaining: ${remaining})`);
  console.log(`Total prospects: ${data.prospects.length}`);
  console.log(`Replied: ${replied.length} | Converted: ${converted.length} | Cadence complete: ${completed.length}`);
  console.log(`Due today: ${due.length} | Overdue: ${overdue.length}`);
  console.log('');

  if (due.length > 0) {
    console.log('--- DUE TODAY (send now) ---');
    for (const { prospect, touch } of due) {
      console.log(`  Touch ${touch.touch} (day ${touch.day}) → ${prospect.email} (${prospect.company})`);
    }
    console.log('');
  }

  if (overdue.length > 0) {
    console.log('--- OVERDUE (send immediately) ---');
    for (const { prospect, touch } of overdue) {
      console.log(`  Touch ${touch.touch} (day ${touch.day}) → ${prospect.email} (${prospect.company}) — OVERDUE`);
    }
    console.log('');
  }

  if (remaining <= 0) {
    console.log('⚠️  DAILY QUOTA EXHAUSTED — no more sends today.');
  } else if (due.length + overdue.length > remaining) {
    console.log(`⚠️  ${due.length + overdue.length} sends due but only ${remaining} quota remaining.`);
  } else {
    console.log(`✅ All due touches can be sent today.`);
  }

  // Reply/conversion tracking from sent log
  const repliesByProspect = {};
  for (const s of sent) {
    if (!repliesByProspect[s.prospect_id]) repliesByProspect[s.prospect_id] = [];
    repliesByProspect[s.prospect_id].push(s);
  }

  console.log('');
  console.log('--- SENT HISTORY (last 10) ---');
  const recent = sent.slice(-10);
  for (const s of recent) {
    console.log(`  ${s.sent_at} | Touch ${s.touch} | ${s.email} | ${s.subject}`);
  }

  // Reply check: prospects sent to but not yet marked replied/converted
  if (checkReplies) {
    const unreplied = data.prospects.filter((p) => !p.replied && !p.converted && p.status === 'contacted');
    console.log('');
    console.log('--- REPLY CHECK (prospects awaiting response) ---');
    if (unreplied.length === 0) {
      console.log('No prospects awaiting response.');
    } else {
      for (const p of unreplied) {
        const lastSend = sent
          .filter((s) => s.prospect_id === p.id)
          .sort((a, b) => (a.sent_at || '') < (b.sent_at || '') ? 1 : -1)[0];
        console.log(`  ${p.email} (${p.company}) — last touch ${lastSend?.touch || '?'} on ${lastSend?.sent_at || 'unknown'}`);
      }
      console.log('');
      console.log('To check for replies via Gmail:');
      console.log('  1. Run: gmail.list_messages with q="from:' + unreplied.map((p) => p.email.split('@')[1]).join(' OR from:') + '"');
      console.log('  2. Mark replied prospects: update tools/outbound/prospects.json (replied: true)');
      console.log('  3. Record replies: node tools/funnel/trial-tracker.mjs --event outbound_reply --value <n>');
    }
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
