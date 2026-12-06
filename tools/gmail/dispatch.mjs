/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Gmail dispatch: reads tools/outbound/outbox/send-queue.json and formats each email
   for sending via the Gmail send_message connector.
   
   Usage:
     node tools/gmail/dispatch.mjs          # list emails ready to send
     node tools/gmail/dispatch.mjs --send   # (agent dispatches each via Gmail connector)
   
   The agent calls gmail.send_message for each email in the queue.
   After sending, update prospect status in tools/outbound/prospects.json.
*/

/* --- Config --- */
const fs = await import('node:fs');
const path = await import('node:path');

const SEND_QUEUE = 'tools/outbound/outbox/send-queue.json';
const SENT_LOG = 'tools/outbound/outbox/sent-log.json';
const PROSPECTS_FILE = 'tools/outbound/prospects.json';

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function today() { return new Date().toISOString().slice(0, 10); }

async function main() {
  const args = process.argv.slice(2);
  const sendMode = args.includes('--send');

  const queue = readJson(SEND_QUEUE, { total: 0, emails: [] });
  const emails = queue.emails || [];

  if (emails.length === 0) {
    console.log('No emails in send queue. Run: node tools/automate.mjs (to prepare)');
    return;
  }

  console.log(`=== GMAIL DISPATCH — ${emails.length} email(s) ready to send ===`);
  console.log(`Queue generated: ${queue.generated_at}`);
  console.log('');

  for (const e of emails) {
    console.log(`--- Touch ${e.touch} → ${e.email} (${e.company}) ---`);
    console.log(`  Subject: ${e.subject}`);
    console.log(`  Template: ${e.template} | Day ${e.day}`);
    console.log(`  Prospect: ${e.prospect_id} (${e.segment})`);
    console.log(`  LinkedIn: ${e.linkedin}`);
    console.log('');
  }

  if (sendMode) {
    console.log('=== DISPATCH INSTRUCTIONS ===');
    console.log('For each email above, call:');
    console.log('  gmail.send_message({');
    console.log('    to: ["<email>"],');
    console.log('    cc: [], bcc: [],');
    console.log('    subject: "<subject>",');
    console.log('    body_text: "<body_text>",');
    console.log('    body_html: "<body_html>",');
    console.log('    attachments: null,');
    console.log('    reply_to: null, from_address: null,');
    console.log('    in_reply_to: null, references: null, thread_id: null');
    console.log('  })');
    console.log('');
    console.log('After all sends, mark prospects as sent:');
    console.log('  node tools/outbound/sequence-tracker.mjs --check-replies');
    console.log('  node tools/funnel/trial-tracker.mjs --event outbound_sent --value <n>');
  } else {
    console.log('To dispatch: node tools/gmail/dispatch.mjs --send');
    console.log('(I will call gmail.send_message for each email above.)');
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
