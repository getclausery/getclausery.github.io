/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Automation daemon: runs the full outbound + content + metrics pipeline on a schedule.
   Start with: node tools/automation/daemon.mjs
   It loops forever, checking for due touches every hour, running strike triggers daily,
   and preparing the Gmail send queue. Works whether you're at the keyboard or not.

   Schedule:
     - Every 60 min: check due touches, prepare send queue
     - Every 24 h:   run strike trigger, generate content
     - On demand:    `node tools/automate.mjs` runs the pipeline once immediately

   Gmail sending: the daemon writes tools/outbound/outbox/send-queue.json.
   Run `node tools/automate.mjs --send` to dispatch queued emails via Gmail.
*/

/* --- Config --- */
const fs = await import('node:fs');
const path = await import('node:path');
const { execSync } = await import('node:child_process');

const CHECK_INTERVAL_MS = 60 * 60 * 1000;      // 1 hour between due-touch checks
const CONTENT_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 h between content generation
const STRIKE_INTERVAL_MS = 24 * 60 * 60 * 1000;   // 24 h between strike checks

const SEND_QUEUE = 'tools/outbound/outbox/send-queue.json';
const DAEMON_LOG = 'tools/automation/daemon.log';
const STATE_FILE = 'tools/automation/daemon-state.json';

function log(msg) {
  const ts = new Date().toISOString().slice(11, 19);
  const line = `[${ts}] ${msg}`;
  console.log(line);
  try { fs.appendFileSync(DAEMON_LOG, line + '\n'); } catch { /* ignore */ }
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}
function run(cmd, label) {
  log(`▶ ${label}`);
  try {
    const out = execSync(cmd, { encoding: 'utf8', stdio: 'pipe' });
    const trimmed = out.trim();
    if (trimmed) console.log(trimmed);
    return trimmed;
  } catch (e) {
    log(`✗ ${label} failed: ${e.message}`);
    if (e.stdout) console.error(e.stdout.trim());
    if (e.stderr) console.error(e.stderr.trim());
  }
}

/* --- Pipeline steps --- */
async function checkDueTouches() {
  log('Checking for due outbound touches...');
  run('node tools/outbound/sequence-tracker.mjs', 'Sequence tracker');
  run(`node tools/outbound/email-generator.mjs --all`, 'Email generator — prepare send queue');
}

async function generateContent() {
  log('Generating content...');
  run('node tools/content/shorts-generator.mjs', 'Shorts generator');
  run('node tools/content/linkedin-generator.mjs', 'LinkedIn generator');
}

async function checkStrikes() {
  log('Running strike trigger...');
  run('node tools/metrics/strike-trigger.mjs', 'Strike trigger');
}

/* --- Daemon state --- */
function loadState() {
  return readJson(STATE_FILE, {
    lastContentRun: 0,
    lastStrikeRun: 0,
    lastCheck: 0,
    runs: 0,
  });
}
function saveState(state) {
  writeJson(STATE_FILE, state);
}

/* --- Main loop --- */
async function main() {
  const state = loadState();
  const now = Date.now();

  log('=== CLAUSERY AUTOMATION DAEMON STARTED ===');
  log(`Check interval: ${CHECK_INTERVAL_MS / 60000} min`);
  log(`Content interval: ${CONTENT_INTERVAL_MS / 3600000} h`);
  log(`Strike interval: ${STRIKE_INTERVAL_MS / 3600000} h`);
  log('');

  // Immediate first run
  state.runs++;
  await checkDueTouches();
  state.lastCheck = now;
  saveState(state);

  // Loop
  setInterval(async () => {
    const n = Date.now();
    state.runs++;

    // Due touches — every CHECK_INTERVAL_MS
    if (n - state.lastCheck >= CHECK_INTERVAL_MS) {
      await checkDueTouches();
      state.lastCheck = n;
    }

    // Content — every CONTENT_INTERVAL_MS
    if (n - state.lastContentRun >= CONTENT_INTERVAL_MS) {
      await generateContent();
      state.lastContentRun = n;
    }

    // Strike trigger — every STRIKE_INTERVAL_MS
    if (n - state.lastStrikeRun >= STRIKE_INTERVAL_MS) {
      await checkStrikes();
      state.lastStrikeRun = n;
    }

    saveState(state);
  }, CHECK_INTERVAL_MS);

  log('Daemon loop running. Press Ctrl+C to stop.');

  // Graceful shutdown
  process.on('SIGINT', () => {
    log('Daemon stopped.');
    saveState(state);
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    log('Daemon stopped (SIGTERM).');
    saveState(state);
    process.exit(0);
  });
}

main().catch((e) => { console.error(e); process.exit(1); });
