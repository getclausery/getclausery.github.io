/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Automation daemon: runs the full outbound + content + metrics pipeline on a schedule.
   SELF-HEALING: uncaught exceptions are caught and logged; the loop never stops.
   Start with: node tools/automation/daemon.mjs
   It loops forever, checking for due touches every hour, running strike triggers daily,
   and preparing the Gmail send queue. Works whether you're at the keyboard or not.

   Schedule:
     - Every 60 min: check due touches, prepare send queue
     - Every 24 h:   run strike trigger, generate content
     - Every 30 min: sync funnel metrics from server
     - On demand:    `node tools/automate.mjs` runs the pipeline once immediately

   Gmail sending: the daemon writes tools/outbound/outbox/send-queue.json.
   Run `node tools/gmail/dispatch.mjs --send` to dispatch queued emails via Gmail connector.
   Run `node tools/gmail/check-replies.mjs --process` after checking Gmail for replies.

   Auto-strike enforcement: miss target 2 consecutive weeks → cut or rewrite channel.
   New Cash = $0 for 3 consecutive days → code freeze (outbound only).
*/

/* --- Config --- */
const fs = await import('node:fs');
const path = await import('node:path');
const { execSync } = await import('node:child_process');

const CHECK_INTERVAL_MS = 60 * 60 * 1000;      // 1 hour between due-touch checks
const SEO_INTERVAL_MS = 60 * 60 * 1000;        // 1 hour between SEO optimization runs
const CONTENT_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 h between content generation
const STRIKE_INTERVAL_MS = 24 * 60 * 60 * 1000;   // 24 h between strike checks
const FUNNEL_SYNC_INTERVAL_MS = 30 * 60 * 1000;   // 30 min between funnel syncs
const HEARTBEAT_INTERVAL_MS = 15 * 60 * 1000;     // 15 min heartbeat log

const SEND_QUEUE = 'tools/outbound/outbox/send-queue.json';
const DAEMON_LOG = 'tools/automation/daemon.log';
const STATE_FILE = 'tools/automation/daemon-state.json';
const SEO_STATE_FILE = 'tools/seo/seo-state.json';
const FUNNEL_FILE = 'server/data/funnel-events.json';
const METRICS_FILE = 'tools/metrics/metrics.json';
const DISPATCH_LOG = 'tools/outbound/outbox/dispatch-log.json';
const PROSPECTS_FILE = 'tools/outbound/prospects.json';

let heartbeat = 0;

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

function todayStr() { return new Date().toISOString().slice(0, 10); }
function requireWeekKey(d) {
  const now = new Date(d);
  const start = new Date(now.getFullYear(), 0, 1);
  const diff = now - start + (start.getDay() || 7) * 86400000;
  const weekNo = Math.ceil(diff / (7 * 86400000));
  return `${now.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/* --- Auto-strike enforcement: cut channels that miss 2 consecutive weeks --- */
async function autoStrikeEnforcement() {
  try {
    const metrics = readJson(METRICS_FILE, { weeks: {} });
    const data = readJson(PROSPECTS_FILE, { prospects: [] });
    const wk = requireWeekKey(todayStr());
    const week = metrics.weeks?.[wk];

    if (!week) return;

    const TARGETS = {
      outbound_replies_per_week: 4,
      new_cash_per_day: 350,
      paid_closes_per_day: 2,
      trial_starts_per_day: 14
    };

    let changed = false;

    for (const [metric, target] of Object.entries(TARGETS)) {
      const actual = week[metric];
      if (actual === undefined) continue;

      const hit = metric.includes('rate') ? actual >= target : actual >= target;
      const history = week.strike_history || {};
      const strikes = history[metric] || 0;

      if (!hit && strikes >= 2) {
        // Auto-cut: pause all prospects in the underperforming segment
        if (metric === 'outbound_replies_per_week') {
          // Pause all new prospects (stop sending to cold list)
          const paused = data.prospects.filter((p) => p.status === 'new' && !p.strikePaused);
          for (const p of paused) {
            p.strikePaused = true;
            p.status = 'strike-paused';
            changed = true;
          }
          log(`🔴 AUTO-CUT: Outbound replies ${actual}/${target} — paused ${paused.length} new prospects`);
        }
        if (metric === 'new_cash_per_day' && actual === 0) {
          // Zero cash for 2+ weeks: code freeze flag
          week.codeFreeze = true;
          changed = true;
          log(`🔴 CODE FREEZE: New cash $0 for 2+ weeks — feature work paused, outbound only`);
        }
      }
    }

    if (changed) {
      writeJson(PROSPECTS_FILE, data);
      writeJson(METRICS_FILE, metrics);
    }
  } catch (e) {
    log(`✗ autoStrikeEnforcement error: ${e.message}`);
  }
}

/* --- Record dispatched emails in funnel + dispatch log --- */
async function recordDispatch(email) {
  try {
    const today = todayStr();
    const wk = requireWeekKey(today);

    // Record in dispatch log
    const dispatchLog = readJson(DISPATCH_LOG, { sent: [], errors: [] });
    dispatchLog.sent.push({
      prospect_id: email.prospect_id,
      email: email.to,
      segment: email.segment,
      touch: email.touch,
      template: email.template,
      subject: email.subject,
      sent_at: new Date().toISOString(),
      dispatched_via: 'gmail-send-message'
    });
    writeJson(DISPATCH_LOG, dispatchLog);

    // Record in funnel metrics
    const metrics = readJson(METRICS_FILE, { weeks: {} });
    if (!metrics.weeks) metrics.weeks = {};
    if (!metrics.weeks[wk]) metrics.weeks[wk] = {};
    const w = metrics.weeks[wk];
    w.outbound_sent = (w.outbound_sent || 0) + 1;
    writeJson(METRICS_FILE, metrics);

    // Record in server funnel webhook data
    const funnel = readJson(FUNNEL_FILE, { events: [] });
    funnel.events.push({
      type: 'outbound_sent',
      value: 1,
      date: today,
      source: 'gmail-send-message',
      label: email.prospect_id + ' touch-' + email.touch,
      recordedAt: new Date().toISOString()
    });
    writeJson(FUNNEL_FILE, funnel);

    log(`📊 Recorded dispatch: ${email.to} touch-${email.touch}`);
  } catch (e) {
    log(`✗ recordDispatch error: ${e.message}`);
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

/* --- Pipeline steps (each wrapped in try/catch so one failure never stops the loop) --- */
async function checkDueTouches() {
  try {
    log('Checking for due outbound touches...');
    run('node tools/outbound/sequence-tracker.mjs', 'Sequence tracker');
    run(`node tools/outbound/email-generator.mjs --all`, 'Email generator — prepare send queue');

    const queue = readJson(SEND_QUEUE, { total: 0, emails: [] });
    if (queue.emails && queue.emails.length > 0) {
      log(`📧 ${queue.emails.length} email(s) ready to send via Gmail:`);
      for (const e of queue.emails) {
        log(`   Touch ${e.touch} → ${e.to}: "${e.subject}"`);
      }
      log(`   Dispatch: node tools/gmail/dispatch.mjs --send`);
    } else {
      log('No emails due to send this cycle.');
    }
  } catch (e) {
    log(`✗ checkDueTouches error: ${e.message}`);
  }
}

async function generateContent() {
  try {
    log('Generating content...');
    run('node tools/content/shorts-generator.mjs', 'Shorts generator');
    run('node tools/content/linkedin-generator.mjs', 'LinkedIn generator');
  } catch (e) {
    log(`✗ generateContent error: ${e.message}`);
  }
}

async function checkStrikes() {
  try {
    log('Running strike trigger...');
    run('node tools/metrics/strike-trigger.mjs', 'Strike trigger');
  } catch (e) {
    log(`✗ checkStrikes error: ${e.message}`);
  }
}

async function syncFunnelMetrics() {
  try {
    log('Syncing funnel metrics from server...');
    const funnel = readJson(FUNNEL_FILE, { events: [] });
    const events = funnel.events || [];

    if (events.length === 0) {
      log('No new funnel events to sync.');
      return;
    }

    const d = todayStr();
    const todayEvents = events.filter((e) => e.date === d);
    const counts = {};
    for (const e of todayEvents) {
      counts[e.type] = (counts[e.type] || 0) + e.value;
    }

    let summary = '';
    for (const [type, count] of Object.entries(counts)) {
      summary += ` ${type}:${count}`;
    }
    log(`Synced ${todayEvents.length} funnel event(s) today:${summary}`);

    const metrics = readJson(METRICS_FILE, { weeks: {} });
    const wk = requireWeekKey(d);
    if (!metrics.weeks) metrics.weeks = {};
    if (!metrics.weeks[wk]) metrics.weeks[wk] = {};

    const w = metrics.weeks[wk];
    if (counts.trial_start) w.trial_starts = (w.trial_starts || 0) + counts.trial_start;
    if (counts.paid_close) {
      w.paid_closes = (w.paid_closes || 0) + counts.paid_close;
      w.new_cash = (w.new_cash || 0) + counts.paid_close * 19;
    }
    if (counts.site_visit) w.site_visits = (w.site_visits || 0) + counts.site_visit;
    if (counts.app_open) w.app_opens = (w.app_opens || 0) + counts.app_open;
    if (counts.outbound_sent) w.outbound_sent = (w.outbound_sent || 0) + counts.outbound_sent;
    if (counts.outbound_reply) w.outbound_replies = (w.outbound_replies || 0) + counts.outbound_reply;
    if (counts.zero_cash_day) w.zero_cash_days = (w.zero_cash_days || 0) + counts.zero_cash_day;

    writeJson(METRICS_FILE, metrics);
  } catch (e) {
    log(`✗ syncFunnelMetrics error: ${e.message}`);
  }
}

/* --- SEO Optimizer: runs automatically every hour --- */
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
    lastContentRun: 0,
    lastStrikeRun: 0,
    lastCheck: 0,
    lastSeoRun: 0,
    lastFunnelSync: 0,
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
  log(`💓 Daemon heartbeat #${heartbeat} — loop alive, ${new Date().toISOString()}`);
  setTimeout(heartbeatLoop, HEARTBEAT_INTERVAL_MS);
}

/* --- Main loop --- */
async function main() {
  const state = loadState();
  state.restarts = (state.restarts || 0) + 1;
  const now = Date.now();

  log('=== CLAUSERY AUTOMATION DAEMON STARTED ===');
  log(`Restart #${state.restarts}`);
  log(`Due-touch check: every ${CHECK_INTERVAL_MS / 60000} min`);
  log(`SEO optimization: every ${SEO_INTERVAL_MS / 60000} min`);
  log(`Content generation: every ${CONTENT_INTERVAL_MS / 3600000} h`);
  log(`Strike trigger: every ${STRIKE_INTERVAL_MS / 3600000} h`);
  log(`Funnel sync: every ${FUNNEL_SYNC_INTERVAL_MS / 60000} min`);
  log(`Heartbeat: every ${HEARTBEAT_INTERVAL_MS / 60000} min`);
  log('');

  // Immediate first run
  state.runs++;
  await checkDueTouches();
  await syncFunnelMetrics();
  await runSeoOptimizer();
  state.lastCheck = now;
  state.lastSeoRun = now;
  state.lastFunnelSync = now;
  saveState(state);

  // Loop
  setInterval(async () => {
    try {
      const n = Date.now();
      state.runs++;

      // Due touches — every CHECK_INTERVAL_MS
      if (n - state.lastCheck >= CHECK_INTERVAL_MS) {
        await checkDueTouches();
        state.lastCheck = n;
      }

      // SEO optimization — every SEO_INTERVAL_MS (1 hour)
      if (n - state.lastSeoRun >= SEO_INTERVAL_MS) {
        await runSeoOptimizer();
        state.lastSeoRun = n;
      }

      // Funnel sync — every FUNNEL_SYNC_INTERVAL_MS
      if (n - state.lastFunnelSync >= FUNNEL_SYNC_INTERVAL_MS) {
        await syncFunnelMetrics();
        state.lastFunnelSync = n;
      }

      // Content — every CONTENT_INTERVAL_MS
      if (n - state.lastContentRun >= CONTENT_INTERVAL_MS) {
        await generateContent();
        state.lastContentRun = n;
      }

    // Strike trigger — every STRIKE_INTERVAL_MS
    if (n - state.lastStrikeRun >= STRIKE_INTERVAL_MS) {
      await checkStrikes();
      await autoStrikeEnforcement();
      state.lastStrikeRun = n;
    }

      saveState(state);
    } catch (e) {
      log(`✗ Loop iteration error: ${e.message}`);
    }
  }, CHECK_INTERVAL_MS);

  // Start heartbeat
  heartbeatLoop();

  log('Daemon loop running. Press Ctrl+C to stop.');
  log('');
  log('Manual commands:');
  log('  node tools/automate.mjs              # run full pipeline once');
  log('  node tools/gmail/dispatch.mjs --send # dispatch queued emails via Gmail');
  log('  node tools/gmail/check-replies.mjs   # see Gmail search queries for replies');
  log('  node tools/funnel/trial-tracker.mjs --event paid_close --value 1  # record sale');

  // Graceful shutdown
  process.on('SIGINT', () => {
    log('Daemon stopped (SIGINT).');
    saveState(state);
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    log('Daemon stopped (SIGTERM).');
    saveState(state);
    process.exit(0);
  });
}

main().catch((e) => {
  log(`🚨 MAIN catch: ${e.message}`);
  // Restart main instead of exiting
  setTimeout(() => main(), 5000);
});
