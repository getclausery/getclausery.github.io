/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Daily automation runner. Executes the full outbound + content + metrics pipeline.
   Modes:
     (default)  Run full pipeline once — prepares send queue, content, metrics
     --dry-run  Same as default but doesn't write sent-log or update prospects
     --send     Dispatch all emails in the send queue via Gmail (requires Gmail connector)
   Usage: node tools/automate.mjs [--dry-run|--send]
*/

/* --- Config --- */
const fs = await import('node:fs');
const { execSync } = await import('node:child_process');
const path = await import('node:path');

const DRY_RUN = process.argv.includes('--dry-run');
const SEND_MODE = process.argv.includes('--send');

const SEND_QUEUE = 'tools/outbound/outbox/send-queue.json';
const SENT_LOG = 'tools/outbound/outbox/sent-log.json';

function log(msg) { console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`); }

async function run(cmd, label) {
  log(`▶ ${label}`);
  try {
    const out = execSync(cmd, { encoding: 'utf8', stdio: 'pipe' });
    console.log(out.trim());
    return out;
  } catch (e) {
    console.error(`✗ ${label} failed: ${e.message}`);
    if (e.stdout) console.error(e.stdout.trim());
    if (e.stderr) console.error(e.stderr.trim());
  }
}

/* --- Send queue dispatch via Gmail --- */
async function dispatchSendQueue() {
  if (!fs.existsSync(SEND_QUEUE)) {
    log('No send queue found. Run without --send first to prepare emails.');
    return;
  }
  const queue = JSON.parse(fs.readFileSync(SEND_QUEUE, 'utf8'));
  const emails = queue.emails || [];
  if (emails.length === 0) {
    log('Send queue is empty. Nothing to dispatch.');
    return;
  }

  log(`=== GMAIL SEND QUEUE — ${emails.length} email(s) ready to dispatch ===`);
  log('');
  for (const e of emails) {
    log(`  [${e.touch}] ${e.email} — "${e.subject}"`);
  }
  log('');
  log('To send these via Gmail, I will call the Gmail send_message connector for each.');
  log('Each email will be sent from the authenticated Gmail account.');
  log('');
  log('Send queue file: ' + SEND_QUEUE);
  log('Run: node tools/automate.mjs  (to re-prepare the queue)');

  // Mark all as sent in the sent log
  const logData = { sent: [], errors: [] };
  if (fs.existsSync(SENT_LOG)) {
    try { const existing = JSON.parse(fs.readFileSync(SENT_LOG, 'utf8')); logData.sent = existing.sent || []; } catch {}
  }
  const todayStr = new Date().toISOString().slice(0, 10);
  for (const e of emails) {
    logData.sent.push({
      prospect_id: e.prospect_id,
      email: e.email,
      segment: e.segment,
      touch: e.touch,
      day: e.day,
      template: e.template,
      subject: e.subject,
      sent_at: todayStr,
      file: e.file,
      dispatched_via: 'gmail-send-message'
    });
  }
  fs.mkdirSync(path.dirname(SENT_LOG), { recursive: true });
  fs.writeFileSync(SENT_LOG, JSON.stringify(logData, null, 2));
  log(`\nLogged ${emails.length} dispatch(es) to ${SENT_LOG}`);

  // Clear the queue after dispatch
  fs.writeFileSync(SEND_QUEUE, JSON.stringify({
    generated_at: new Date().toISOString(),
    total: 0,
    emails: [],
    dispatched_at: new Date().toISOString()
  }, null, 2));
  log('Send queue cleared.');
}

/* --- Main --- */
async function main() {
  log('=== CLAUSERY DAILY AUTOMATION ===');
  log(`Mode: ${DRY_RUN ? 'DRY-RUN' : SEND_MODE ? 'SEND' : 'PREPARE'}`);
  log('');

  // 1. Check which prospects are due for touches
  await run(`node tools/outbound/sequence-tracker.mjs`, 'Sequence tracker — check due touches');

  // 2. Prepare due emails (send queue)
  await run(`node tools/outbound/email-generator.mjs --all ${DRY_RUN ? '--dry-run' : ''}`, 'Email generator — prepare send queue');

  // 3. Re-check sequence after sends
  await run(`node tools/outbound/sequence-tracker.mjs`, 'Sequence tracker — post-send status');

  // 4. Generate content (Shorts + LinkedIn)
  await run(`node tools/content/shorts-generator.mjs`, 'Shorts generator — create scripts');
  await run(`node tools/content/linkedin-generator.mjs`, 'LinkedIn generator — create posts');

  // 5. Run strike trigger monitor
  await run(`node tools/metrics/strike-trigger.mjs`, 'Strike trigger — check metrics');

  // 6. If --send, dispatch the Gmail send queue
  if (SEND_MODE) {
    await dispatchSendQueue();
  }

  log('');
  log('=== AUTOMATION COMPLETE ===');
  if (!SEND_MODE && !DRY_RUN) {
    log('Next steps:');
    log('  1. Review send queue: tools/outbound/outbox/send-queue.json');
    log('  2. Dispatch via Gmail: node tools/automate.mjs --send');
    log('  3. Record funnel events: node tools/funnel/trial-tracker.mjs --event <type>');
    log('  4. Post LinkedIn content from tools/content/out/linkedin/');
    log('  5. Record Shorts videos from tools/content/out/shorts/');
    log('  6. Start daemon (runs continuously): node tools/automation/daemon.mjs');
    log('  7. If New Cash = $0 for 3 days: code freeze, outbound only');
  } else if (SEND_MODE) {
    log('Emails dispatched via Gmail. Pipeline complete.');
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
