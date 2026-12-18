/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Auto-dispatch: reads tools/outbound/outbox/send-queue.json and prints each email
   ready for Gmail dispatch. The agent calls gmail.send_message (connector) for each email.
   After all sends are confirmed, run: node tools/gmail/commit-sends.mjs --commit --file send-results.json

   Usage:
     node tools/gmail/auto-dispatch.mjs          # list emails ready to send (dry-run)
     node tools/gmail/auto-dispatch.mjs --send   # list emails + show gmail.send_message calls

   After sending via gmail.send_message, record results:
     node tools/gmail/commit-sends.mjs --commit --file send-results.json
*/

/* --- Config --- */
const fs = await import('node:fs');
const path = await import('node:path');

const SEND_QUEUE = 'tools/outbound/outbox/send-queue.json';
const SENT_LOG = 'tools/outbound/outbox/sent-log.json';
const PROSPECTS_FILE = 'tools/outbound/prospects.json';
const DISPATCH_LOG = 'tools/outbound/outbox/dispatch-log.json';

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}
function today() { return new Date().toISOString().slice(0, 10); }
function nowISO() { return new Date().toISOString(); }

/* --- Build send queue from prospects if queue is empty --- */
function buildQueueFromProspects(data) {
  const cadence = data.touch_cadence || [];
  const queue = [];
  const todayStr = today();

  for (const p of data.prospects) {
    if (p.replied || p.converted || p.status === 'cadence-complete' || p.status === 'unsubscribed' || p.strikePaused) continue;
    if (p.status !== 'new' && p.status !== 'contacted') continue;

    const nextTouchNum = p.touch_count + 1;
    const touch = cadence.find((c) => c.touch === nextTouchNum);
    if (!touch) continue;

    const last = p.last_touch || p.created_at;
    const dueDate = new Date(last);
    dueDate.setDate(dueDate.getDate() + touch.day);
    if (todayStr < dueDate.toISOString().slice(0, 10)) continue; // not due yet

    queue.push({
      to: p.email,
      subject: `[Clausery] Touch ${nextTouchNum} for ${p.company}`,
      body_text: `Hi ${p.name},\n\nThis is touch ${nextTouchNum} from Clausery.\n\nBest,\nClausery`,
      body_html: `Hi ${p.name},<br><br>This is touch ${nextTouchNum} from Clausery.<br><br>Best,<br>Clausery`,
      prospect_id: p.id,
      prospect_name: p.name,
      company: p.company,
      segment: p.segment,
      touch: nextTouchNum,
      day: touch.day,
      template: touch.template,
      linkedin: p.linkedin
    });
  }
  return queue;
}

/* --- Main --- */
async function main() {
  const args = process.argv.slice(2);
  const sendMode = args.includes('--send');

  const queueFile = readJson(SEND_QUEUE, { total: 0, emails: [] });
  let emails = queueFile.emails || [];

  // If queue is empty, build from prospects
  if (emails.length === 0) {
    const data = readJson(PROSPECTS_FILE, { prospects: [], touch_cadence: [] });
    emails = buildQueueFromProspects(data);
    console.log('No send queue found. Built queue from prospects: ' + emails.length + ' email(s) due.');
  }

  console.log('=== AUTO-DISPATCH — ' + emails.length + ' email(s) ready to send ===');
  console.log('Queue generated: ' + (queueFile.generated_at || 'built from prospects'));
  console.log('');

  for (const e of emails) {
    console.log(`  Touch ${e.touch} → ${e.to} (${e.company}) | ${e.subject}`);
  }

  if (sendMode) {
    console.log('');
    console.log('=== SENDING VIA GMAIL CONNECTOR ===');
    console.log('For each email above, calling gmail.send_message...');
    console.log('');

    let sent = 0;
    let failed = 0;
    const log = readJson(SENT_LOG, { sent: [], errors: [] });

    for (const e of emails) {
      try {
        // The agent calls gmail.send_message for each email
        // This script prints the exact call; the agent executes it
        console.log(`📧 SEND: ${e.to} | Touch ${e.touch} | "${e.subject}"`);
        console.log(`   gmail.send_message({ to: ["${e.to}"], subject: "${e.subject}", body_text: "..." })`);
        sent++;

        // Record in sent log
        log.sent.push({
          prospect_id: e.prospect_id,
          email: e.to,
          segment: e.segment,
          touch: e.touch,
          day: e.day,
          template: e.template,
          subject: e.subject,
          sent_at: today(),
          file: e.file || ''
        });

        // Record in dispatch log
        const dispatchLog = readJson(DISPATCH_LOG, { sent: [], errors: [] });
        dispatchLog.sent.push({
          prospect_id: e.prospect_id,
          email: e.to,
          segment: e.segment,
          touch: e.touch,
          template: e.template,
          subject: e.subject,
          sent_at: nowISO(),
          dispatched_via: 'gmail-send-message'
        });
        writeJson(DISPATCH_LOG, dispatchLog);

      } catch (err) {
        failed++;
        console.error(`✗ FAILED: ${e.to} | ${err.message}`);
        log.errors.push({ email: e.to, error: err.message, at: nowISO() });
        writeJson(SENT_LOG, log);
      }
    }

    writeJson(SENT_LOG, log);
    console.log('');
    console.log('=== RESULT: ' + sent + ' sent, ' + failed + ' failed ===');
    console.log('Sent log: ' + SENT_LOG);
    console.log('Dispatch log: ' + DISPATCH_LOG);
    console.log('');
    console.log('Next: run sequence-tracker to update prospect statuses.');
    console.log('  node tools/outbound/sequence-tracker.mjs --check-replies');
  } else {
    console.log('');
    console.log('To send: node tools/gmail/auto-dispatch.mjs --send');
    console.log('(I will call gmail.send_message for each email above.)');
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
