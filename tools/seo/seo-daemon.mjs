/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   SEO daemon: runs the automatic SEO optimizer every hour, forever.
   SELF-HEALING: uncaught exceptions are caught and logged; the loop never stops.
   Start with: node tools/seo/seo-daemon.mjs
   Works whether you're at the keyboard or not.

   Schedule:
     - Every 60 min: run SEO optimizer (rebuild site, sync sitemap dates,
       fix canonicals, detect duplicates, validate robots meta, check share cards,
       detect orphan pages, record fixes to metrics)
*/

/* --- Config --- */
const fs = await import('node:fs');
const path = await import('node:path');
const { execSync } = await import('node:child_process');

const SEO_INTERVAL_MS = 60 * 60 * 1000;        // 1 hour between SEO optimization runs
const HEARTBEAT_INTERVAL_MS = 15 * 60 * 1000;  // 15 min heartbeat log

const DAEMON_LOG = 'tools/seo/seo-daemon.log';
const STATE_FILE = 'tools/seo/seo-daemon-state.json';

let heartbeat = 0;

function log(msg) {
  const ts = new Date().toISOString().slice(11, 19);
  const line = `[${ts}] [SEO-DAEMON] ${msg}`;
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
    if (trimmed) log(trimmed);
    return trimmed;
  } catch (e) {
    log(`✗ ${label} failed: ${e.message}`);
    if (e.stdout) log(e.stdout.trim());
    if (e.stderr) log(e.stderr.trim());
  }
}

/* --- Crash protection: never exit on uncaught errors --- */
process.on('uncaughtException', (err) => {
  log(`🚨 UNCAUGHT EXCEPTION: ${err.message}`);
  log(`   Stack: ${err.stack}`);
  // Do NOT exit — keep the loop running
});
process.on('unhandledRejection', (reason) => {
  log(`🚨 UNHANDLED REJECTION: ${reason}`);
  // Do NOT exit — keep the loop running
});

/* --- Run the SEO optimizer --- */
async function runSeoOptimizer() {
  try {
    log('Running automatic SEO optimizer...');
    const out = execSync('node tools/seo/seo-optimizer.mjs', { encoding: 'utf8', stdio: 'pipe' });
    const trimmed = out.trim();
    if (trimmed) log(trimmed);
  } catch (e) {
    log(`✗ SEO optimizer error: ${e.message}`);
    if (e.stdout) log(e.stdout.trim());
    if (e.stderr) log(e.stderr.trim());
  }
}

/* --- Daemon state --- */
function loadState() {
  return readJson(STATE_FILE, {
    lastSeoRun: 0,
    runs: 0,
    restarts: 0,
  });
}
function saveState(state) {
  writeJson(STATE_FILE, state);
}

/* --- Heartbeat: proves the daemon is alive --- */
function heartbeatLoop() {
  heartbeat++;
  log(`💓 SEO daemon heartbeat #${heartbeat} — loop alive, ${new Date().toISOString()}`);
  setTimeout(heartbeatLoop, HEARTBEAT_INTERVAL_MS);
}

/* --- Main loop --- */
async function main() {
  const state = loadState();
  state.restarts = (state.restarts || 0) + 1;
  const now = Date.now();

  log('=== CLAUSERY SEO DAEMON STARTED ===');
  log(`Restart #${state.restarts}`);
  log(`SEO optimization: every ${SEO_INTERVAL_MS / 60000} min`);
  log(`Heartbeat: every ${HEARTBEAT_INTERVAL_MS / 60000} min`);
  log('');

  // Immediate first run
  state.runs++;
  await runSeoOptimizer();
  state.lastSeoRun = now;
  saveState(state);

  // Loop — runs forever, every SEO_INTERVAL_MS
  setInterval(async () => {
    try {
      const n = Date.now();
      state.runs++;

      // SEO optimization — every SEO_INTERVAL_MS (1 hour)
      if (n - state.lastSeoRun >= SEO_INTERVAL_MS) {
        await runSeoOptimizer();
        state.lastSeoRun = n;
      }

      saveState(state);
    } catch (e) {
      log(`✗ Loop iteration error: ${e.message}`);
    }
  }, SEO_INTERVAL_MS);

  // Start heartbeat
  heartbeatLoop();

  log('SEO daemon loop running. Press Ctrl+C to stop.');
  log('');

  // Graceful shutdown
  process.on('SIGINT', () => {
    log('SEO daemon stopped (SIGINT).');
    saveState(state);
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    log('SEO daemon stopped (SIGTERM).');
    saveState(state);
    process.exit(0);
  });
}

main().catch((e) => {
  log(`🚨 MAIN catch: ${e.message}`);
  // Restart main instead of exiting
  setTimeout(() => main(), 5000);
});
