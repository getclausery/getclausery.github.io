/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery.
   Daily automation runner. Executes the full outbound + content + metrics pipeline.
   Usage: node tools/automate.mjs [--dry-run] */

/* --- Config --- */
const fs = await import('node:fs');
const { execSync } = await import('node:child_process');
const path = await import('node:path');

const DRY_RUN = process.argv.includes('--dry-run');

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

async function main() {
  log('=== CLAUSERY DAILY AUTOMATION ===');
  log(`Mode: ${DRY_RUN ? 'DRY-RUN' : 'LIVE'}`);
  log('');

  // 1. Check which prospects are due for touches
  await run(`node tools/outbound/sequence-tracker.mjs`, 'Sequence tracker — check due touches');

  // 2. Send due emails
  await run(`node tools/outbound/email-generator.mjs --all ${DRY_RUN ? '--dry-run' : ''}`, 'Email generator — send due touches');

  // 3. Re-check sequence after sends
  await run(`node tools/outbound/sequence-tracker.mjs`, 'Sequence tracker — post-send status');

  // 4. Generate content (Shorts + LinkedIn)
  await run(`node tools/content/shorts-generator.mjs`, 'Shorts generator — create scripts');
  await run(`node tools/content/linkedin-generator.mjs`, 'LinkedIn generator — create posts');

  // 5. Run strike trigger monitor
  await run(`node tools/metrics/strike-trigger.mjs`, 'Strike trigger — check metrics');

  log('');
  log('=== AUTOMATION COMPLETE ===');
  log('Next steps:');
  log('  1. Review outbox: tools/outbound/outbox/');
  log('  2. Record funnel events: node tools/funnel/trial-tracker.mjs --event <type>');
  log('  3. Post LinkedIn content from tools/content/out/linkedin/');
  log('  4. Record Shorts videos from tools/content/out/shorts/');
  log('  5. If New Cash = $0 for 3 days: code freeze, outbound only');
}

main().catch((e) => { console.error(e); process.exit(1); });
