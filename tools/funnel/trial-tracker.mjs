/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery.
   Funnel tracker: records trial starts, paid closes, and conversion metrics.
   Reads from Lemon Squeezy webhook data or manual input.
   Usage: node tools/funnel/trial-tracker.mjs --record <event> [--value <n>] [--date <YYYY-MM-DD>] */

/* --- Config --- */
const METRICS_FILE = 'tools/metrics/metrics.json';

const fs = await import('node:fs');

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
}
function writeJson(file, data) { fs.writeFileSync(file, JSON.stringify(data, null, 2)); }
function today() { return new Date().toISOString().slice(0, 10); }
function weekKey(d = today()) {
  const now = new Date(d);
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
const event = getArg('--event');
const value = Number(getArg('--value') || 1);
const date = getArg('--date') || today();
  const report = args.includes('--report');

  const metrics = readJson(METRICS_FILE);
  const weeks = metrics.weeks || {};
  const wk = weekKey(date);
  if (!weeks[wk]) weeks[wk] = {};

  const w = weeks[wk];

  // Initialize counters
  for (const k of ['trial_starts', 'paid_closes', 'new_cash', 'site_visits', 'app_opens', 'search_impressions', 'outbound_replies', 'outbound_sent', 'youtube_views', 'linkedin_engagement', 'zero_cash_days']) {
    if (w[k] === undefined) w[k] = 0;
  }

  switch (event) {
    case 'trial_start':
      w.trial_starts += value;
      console.log(`Recorded ${value} trial start(s) on ${date}. Week total: ${w.trial_starts}`);
      break;
    case 'paid_close':
      w.paid_closes += value;
      w.new_cash += value * 19; // assume Pro $19/mo default
      console.log(`Recorded ${value} paid close(s) on ${date}. Week total: ${w.paid_closes}. New cash: $${w.new_cash}`);
      break;
    case 'site_visit':
      w.site_visits += value;
      console.log(`Recorded ${value} site visit(s) on ${date}.`);
      break;
    case 'app_open':
      w.app_opens += value;
      console.log(`Recorded ${value} app open(s) on ${date}.`);
      break;
    case 'search_impression':
      w.search_impressions += value;
      console.log(`Recorded ${value} search impression(s) on ${date}.`);
      break;
    case 'outbound_sent':
      w.outbound_sent += value;
      console.log(`Recorded ${value} outbound email(s) sent on ${date}.`);
      break;
    case 'outbound_reply':
      w.outbound_replies += value;
      console.log(`Recorded ${value} outbound reply(ies) on ${date}.`);
      break;
    case 'youtube_view':
      w.youtube_views += value;
      console.log(`Recorded ${value} YouTube view(s) on ${date}.`);
      break;
    case 'linkedin_engagement':
      w.linkedin_engagement += value;
      console.log(`Recorded ${value} LinkedIn engagement(s) on ${date}.`);
      break;
    case 'zero_cash_day':
      w.zero_cash_days = (w.zero_cash_days || 0) + 1;
      console.log(`Zero cash day recorded. Consecutive: ${w.zero_cash_days}`);
      break;
    case 'reset_zero_cash':
      w.zero_cash_days = 0;
      console.log('Zero cash streak reset.');
      break;
    default:
      if (report) {
        // Fall through to report
      } else {
        console.error(`Unknown event: ${event}`);
        console.log('Events: trial_start, paid_close, site_visit, app_open, search_impression, outbound_sent, outbound_reply, youtube_view, linkedin_engagement, zero_cash_day, reset_zero_cash');
        process.exit(1);
      }
  }

  if (report || !event) {
    console.log(`\n=== FUNNEL REPORT — Week ${wk} (${date}) ===`);
    console.log(`Trial starts: ${w.trial_starts}`);
    console.log(`Paid closes: ${w.paid_closes}`);
    console.log(`Trial-to-paid close rate: ${w.trial_starts > 0 ? ((w.paid_closes / w.trial_starts) * 100).toFixed(1) : 0}%`);
    console.log(`New cash (week): $${w.new_cash}`);
    console.log(`New cash/day: $${(w.new_cash / 7).toFixed(0)}`);
    console.log(`Site visits: ${w.site_visits}`);
    console.log(`App opens: ${w.app_opens}`);
    console.log(`Search impressions: ${w.search_impressions}`);
    console.log(`Outbound sent: ${w.outbound_sent}`);
    console.log(`Outbound replies: ${w.outbound_replies}`);
    console.log(`YouTube views: ${w.youtube_views}`);
    console.log(`LinkedIn engagement: ${w.linkedin_engagement}`);
    console.log(`Zero cash days: ${w.zero_cash_days}`);

    const visitToTrial = w.site_visits > 0 ? ((w.trial_starts / w.site_visits) * 100).toFixed(1) : 0;
    const trialToPaid = w.trial_starts > 0 ? ((w.paid_closes / w.trial_starts) * 100).toFixed(1) : 0;
    console.log(`\nVisit→Trial: ${visitToTrial}% (target: 12%)`);
    console.log(`Trial→Paid: ${trialToPaid}% (target: 3%)`);

    const targetNewCash = 350 * 7;
    console.log(`\nWeekly new cash target: $${targetNewCash}. Actual: $${w.new_cash} (${Math.round((w.new_cash / targetNewCash) * 100)}%)`);
  }

  writeJson(METRICS_FILE, metrics);
}

main().catch((e) => { console.error(e); process.exit(1); });
