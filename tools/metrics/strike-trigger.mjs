/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery.
   Strike trigger monitor: checks conversion metrics against targets and flags
   channels/pages/offers that miss targets 2 consecutive weeks.
   Usage: node tools/metrics/strike-trigger.mjs [--week <YYYY-WW>] */

/* --- Config --- */
const METRICS_FILE = 'tools/metrics/metrics.json';
const TARGETS = {
  outbound_replies_per_week: 4,
  trial_to_paid_close_rate: 0.03, // 3%
  site_conversion_visit_to_trial: 0.12, // 12%
  youtube_short_views: 500,
  linkedin_engagement_rate: 0.05, // 5%
  new_cash_per_day: 350, // $350/day
  paid_closes_per_day: 2,
  trial_starts_per_day: 14,
  app_opens_per_day: 96,
  site_visits_per_day: 120,
  search_impressions_per_day: 4000
};

const fs = await import('node:fs');

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
}
function writeJson(file, data) { fs.writeFileSync(file, JSON.stringify(data, null, 2)); }

function weekKey() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 1);
  const diff = now - start + (start.getDay() || 7) * 86400000;
  const weekNo = Math.ceil(diff / (7 * 86400000));
  return `${now.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

async function main() {
const args = process.argv.slice(2);
function getArg(name) {
  const eq = args.find((a) => a.startsWith(`${name}=`))?.split('=')[1];
  if (eq) return eq;
  const idx = args.indexOf(name);
  return idx >= 0 ? args[idx + 1] : undefined;
}
const week = getArg('--week') || weekKey();
  const metrics = readJson(METRICS_FILE);
  const weeks = metrics.weeks || {};
  const current = weeks[week];

  if (!current) {
    console.log(`No metrics recorded for week ${week}.`);
    console.log(`Run: echo '{"weeks":{"${week}":{...}}}' > tools/metrics/metrics.json`);
    return;
  }

  console.log(`=== STRIKE TRIGGER REPORT — Week ${week} ===`);
  console.log('');

  const strikes = [];
  const warnings = [];

  for (const [metric, target] of Object.entries(TARGETS)) {
    const actual = current[metric];
    if (actual === undefined) {
      console.log(`⚪ ${metric}: no data (target: ${target})`);
      continue;
    }

    let hit = false;
    let ratio = 0;
    if (metric.includes('rate')) {
      ratio = actual;
      hit = actual >= target;
    } else {
      ratio = actual / target;
      hit = actual >= target;
    }

    const status = hit ? '✅' : '❌';
    const pct = Math.round(ratio * 100);
    console.log(`${status} ${metric}: ${actual} / ${target} (${pct}%)`);

    // Check strike history
    const history = current.strike_history || {};
    const strikesSoFar = history[metric] || 0;

    if (!hit) {
      const newStrikes = strikesSoFar + 1;
      if (newStrikes >= 2) {
        strikes.push({ metric, actual, target, strikes: newStrikes, action: 'CUT OR REWRITE' });
      } else {
        warnings.push({ metric, actual, target, strikes: newStrikes, action: 'Try one variation' });
      }
    }
  }

  console.log('');
  console.log('=== STRIKES (miss 2 consecutive weeks) ===');
  if (strikes.length === 0) {
    console.log('None. All channels within targets.');
  } else {
    for (const s of strikes) {
      console.log(`🔴 ${s.metric}: ${s.actual} vs ${s.target} — ${s.action}`);
    }
  }

  console.log('');
  console.log('=== WARNINGS (miss 1 week) ===');
  if (warnings.length === 0) {
    console.log('None.');
  } else {
    for (const w of warnings) {
      console.log(`🟡 ${w.metric}: ${w.actual} vs ${w.target} — ${w.action}`);
    }
  }

  console.log('');
  console.log('=== NEW CASH SCORECARD ===');
  const nc = current.new_cash_per_day || 0;
  const ncTarget = TARGETS.new_cash_per_day;
  const ncPct = Math.round((nc / ncTarget) * 100);
  console.log(`New Cash/day: $${nc} / $${ncTarget} (${ncPct}%)`);
  console.log(`Paid closes/day: ${current.paid_closes_per_day || 0} / ${TARGETS.paid_closes_per_day}`);
  console.log(`Trial starts/day: ${current.trial_starts_per_day || 0} / ${TARGETS.trial_starts_per_day}`);

  if (nc === 0) {
    const zeros = (current.zero_cash_days || 0) + 1;
    console.log(`\n🚨 ZERO CASH DAYS: ${zeros} consecutive`);
    if (zeros >= 3) {
      console.log('🚨 CODE FREEZE: No feature work. Outbound only until New Cash > $0.');
    }
  }

  // Auto-update strike history
  for (const [metric, target] of Object.entries(TARGETS)) {
    const actual = current[metric];
    if (actual === undefined) continue;
    const hit = metric.includes('rate') ? actual >= target : actual >= target;
    const history = current.strike_history || {};
    history[metric] = hit ? 0 : (history[metric] || 0) + 1;
    current.strike_history = history;
  }

  writeJson(METRICS_FILE, metrics);
}

main().catch((e) => { console.error(e); process.exit(1); });
