/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Master automation pipeline: runs the full outbound + content + metrics pipeline in one pass.
   Designed for fully automated operation — the agent calls gmail connector tools for sends/replies.

   Usage:
     node tools/automation/run-pipeline.mjs          # full pipeline (dry-run, shows what to do)
     node tools/automation/run-pipeline.mjs --send   # dispatch queued emails via gmail.send_message
     node tools/automation/run-pipeline.mjs --replies # check for replies via gmail.list_messages

   Steps:
     1. Sequence tracker — find due touches
     2. Email generator — prepare send queue
     3. Auto-dispatch — send via gmail.send_message (agent executes)
     4. Auto-replies — check via gmail.list_messages (agent executes)
     5. Strike trigger — check metrics against targets
     6. Content generation — Shorts + LinkedIn
     7. Funnel sync — record events to metrics
*/

/* --- Config --- */
const fs = await import('node:fs');
const path = await import('node:path');
const { execSync } = await import('node:child_process');

function run(cmd, label) {
  try {
    const out = execSync(cmd, { encoding: 'utf8', stdio: 'pipe' });
    const trimmed = out.trim();
    if (trimmed) console.log(trimmed);
    return trimmed;
  } catch (e) {
    console.error(`✗ ${label} failed: ${e.message}`);
    if (e.stdout) console.error(e.stdout.trim());
    if (e.stderr) console.error(e.stderr.trim());
  }
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

async function main() {
  const args = process.argv.slice(2);
  const sendMode = args.includes('--send');
  const repliesMode = args.includes('--replies');

  console.log('═════════════════════════════════════════════════════════════════');
  console.log('  CLAUSERY AUTOMATION PIPELINE — ' + new Date().toISOString());
  console.log('═════════════════════════════════════════════════════════════════');
  console.log('');

  /* --- Step 1: Sequence tracker --- */
  console.log('┌ Step 1: Sequence tracker — find due touches');
  run('node tools/outbound/sequence-tracker.mjs --check-replies', 'Sequence tracker');

  /* --- Step 2: Email generator --- */
  console.log('');
  console.log('┌ Step 2: Email generator — prepare send queue');
  run('node tools/outbound/email-generator.mjs --all', 'Email generator');

  /* --- Step 3: Auto-dispatch --- */
  console.log('');
  console.log('┌ Step 3: Auto-dispatch — send via Gmail');
  run('node tools/gmail/auto-dispatch.mjs' + (sendMode ? ' --send' : ''), 'Auto-dispatch');

  if (sendMode) {
    console.log('');
    console.log('  ▶ Agent action: call gmail.send_message for each email listed above.');
    console.log('  ▶ After sending, run: node tools/automation/run-pipeline.mjs --replies');
  }

  /* --- Step 4: Auto-replies --- */
  console.log('');
  console.log('┌ Step 4: Auto-replies — check via Gmail');
  run('node tools/gmail/auto-replies.mjs' + (repliesMode ? ' --process' : ''), 'Auto-replies');

  if (!repliesMode) {
    console.log('');
    console.log('  ▶ Agent action: call gmail.list_messages for each search query above.');
    console.log('  ▶ Save results to tools/gmail/replies.json, then run: node tools/automation/run-pipeline.mjs --replies');
  }

  /* --- Step 5: Strike trigger --- */
  console.log('');
  console.log('┌ Step 5: Strike trigger — check metrics against targets');
  run('node tools/metrics/strike-trigger.mjs', 'Strike trigger');

  /* --- Step 6: Content generation --- */
  console.log('');
  console.log('┌ Step 6: Content generation — Shorts + LinkedIn');
  run('node tools/content/shorts-generator.mjs', 'Shorts generator');
  run('node tools/content/linkedin-generator.mjs', 'LinkedIn generator');

  /* --- Step 7: Summary --- */
  console.log('');
  console.log('═════════════════════════════════════════════════════════════════');
  console.log('  PIPELINE COMPLETE');
  console.log('═════════════════════════════════════════════════════════════════');
  console.log('');
  console.log('Next agent actions:');
  console.log('  1. If emails queued: call gmail.send_message for each (see Step 3 output)');
  console.log('  2. If checking replies: call gmail.list_messages (see Step 4 output)');
  console.log('  3. Re-run this pipeline hourly: node tools/automation/run-pipeline.mjs');
  console.log('');
  console.log('Daemon alternative: node tools/automation/daemon.mjs (runs this loop automatically)');
}

main().catch((e) => { console.error(e); process.exit(1); });
