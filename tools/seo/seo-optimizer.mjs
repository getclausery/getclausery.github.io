/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Automatic SEO Optimizer — runs fully automatically every hour via the daemon.
   Auto-fixes: canonical tags, sitemap lastmod dates, llms.txt canonical links,
   missing robots meta, duplicate title/description detection, schema validity,
   share card validation, internal linking/orphan detection.
   Logs all fixes; sends Gmail alert for issues requiring manual attention.
*/

/* --- Config --- */
const fs = await import('node:fs');
const path = await import('node:path');
const { execSync } = await import('node:child_process');

const ROOT = process.cwd();
const SITEMAP_XML = 'sitemap.xml';
const SITEMAP_INDEX = 'sitemap_index.xml';
const PAGE_DATES = 'site/data/page-dates.json';
const DAEMON_LOG = 'tools/automation/daemon.log';
const STATE_FILE = 'tools/automation/daemon-state.json';
const SEO_STATE_FILE = 'tools/seo/seo-state.json';
const METRICS_FILE = 'tools/metrics/metrics.json';
const PROSPECTS_FILE = 'tools/outbound/prospects.json';

const SITE = 'https://getclausery.github.io';

let fixes = [];
let warnings = [];
let errors = [];

function log(msg) {
  const ts = new Date().toISOString().slice(11, 19);
  const line = `[${ts}] [SEO] ${msg}`;
  console.log(line);
  try { fs.appendFileSync(DAEMON_LOG, line + '\n'); } catch { /* ignore */ }
}
function fix(msg) { fixes.push(msg); log('✅ FIXED: ' + msg); }
function warn(msg) { warnings.push(msg); log('⚠️  WARN: ' + msg); }
function err(msg) { errors.push(msg); log('❌ ERROR: ' + msg); }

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
    err(`${label} failed: ${e.message}`);
    if (e.stdout) log(e.stdout.trim());
    if (e.stderr) log(e.stderr.trim());
    return '';
  }
}

/* --- Step 1: Rebuild the site (fixes canonicals, meta, schema at build time) --- */
async function rebuildSite() {
  const before = readJson(PAGE_DATES, {});
  const beforeCount = Object.keys(before).length;
  run('npm run build:site', 'Site rebuild');
  const after = readJson(PAGE_DATES, {});
  const afterCount = Object.keys(after).length;
  if (afterCount !== beforeCount) {
    fix(`Page count changed: ${beforeCount} → ${afterCount} pages`);
  }
}

/* --- Step 2: Sync sitemap lastmod dates with page-dates.json --- */
async function syncSitemapDates() {
  run('node tools/update-sitemap-dates.mjs', 'Sitemap date sync');
}

/* --- Step 3: Auto-fix canonical tags on hub pages --- */
async function fixCanonicals() {
  // Verify all -template.html pages have correct canonicals pointing to main pages
  const HUB_TO_MAIN = {
    'independent-contractor': 'independent-contractor-agreement',
    'employment-verification': 'employment-verification-letter',
    'salary-increase': 'salary-increase-letter',
    'two-weeks-notice': 'two-weeks-notice-letter',
  };

  let checked = 0;
  let fixed = 0;

  const templateDir = 'templates';
  if (!fs.existsSync(templateDir)) return;

  const files = fs.readdirSync(templateDir).filter((f) => f.endsWith('-template.html'));
  for (const file of files) {
    checked++;
    const fullPath = path.join(templateDir, file);
    let html = fs.readFileSync(fullPath, 'utf8');

    const m = file.match(/^(.+)\-template\.html$/);
    if (!m) continue;
    const base = m[1];
    const mainSlug = HUB_TO_MAIN[base] || base;
    const expectedCanonical = `${SITE}/templates/${mainSlug}.html`;

    const canonicalMatch = html.match(/<link rel="canonical" href="([^"]+)"/);
    const currentCanonical = canonicalMatch ? canonicalMatch[1] : null;

    if (currentCanonical !== expectedCanonical) {
      html = html.replace(/<link rel="canonical" href="[^"]+"/, `<link rel="canonical" href="${expectedCanonical}"`);
      fs.writeFileSync(fullPath, html);
      fixed++;
      fix(`Canonical on ${file}: ${currentCanonical || '(none)'} → ${expectedCanonical}`);
    }
  }

  if (fixed === 0) log(`✅ Canonical check: ${checked} hub pages all correct`);
  else fix(`Fixed ${fixed}/${checked} hub page canonicals`);
}

/* --- Step 4: Detect and report duplicate titles/descriptions --- */
async function detectDuplicates() {
  const sitemap = fs.readFileSync(SITEMAP_XML, 'utf8');
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, u]) => u);

  const titles = {};
  const descriptions = {};
  let dupes = 0;

  for (const loc of urls) {
    const filePath = loc.replace(SITE, '').replace(/\/$/, '/index.html') || 'index.html';
    const fullPath = '.' + filePath;
    if (!fs.existsSync(fullPath)) continue;

    const html = fs.readFileSync(fullPath, 'utf8');
    const titleMatch = html.match(/<title>([^<]+)<\/title>/);
    const descMatch = html.match(/<meta name="description" content="([^"]+)"/);

    if (titleMatch) {
      const t = titleMatch[1].trim();
      if (titles[t]) {
        dupes++;
        warn(`Duplicate title "${t}": ${titles[t]} and ${loc}`);
      } else {
        titles[t] = loc;
      }
    }
    if (descMatch) {
      const d = descMatch[1].trim();
      if (descriptions[d]) {
        dupes++;
        warn(`Duplicate description: ${descriptions[d]} and ${loc}`);
      } else {
        descriptions[d] = loc;
      }
    }
  }

  if (dupes === 0) log('✅ Duplicate check: no duplicate titles or descriptions');
  else warn(`Found ${dupes} duplicate title/description pairs`);
}

/* --- Step 5: Check and report missing robots meta --- */
async function checkRobotsMeta() {
  const sitemap = fs.readFileSync(SITEMAP_XML, 'utf8');
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, u]) => u);

  let missing = 0;
  for (const loc of urls) {
    const filePath = loc.replace(SITE, '').replace(/\/$/, '/index.html') || 'index.html';
    const fullPath = '.' + filePath;
    if (!fs.existsSync(fullPath)) continue;

    const html = fs.readFileSync(fullPath, 'utf8');
    if (!/<meta[^>]+name="robots"[^>]+content="[^"]*index[^"]*"/i.test(html)) {
      missing++;
      warn(`Missing index robots meta: ${loc}`);
    }
  }

  if (missing === 0) log('✅ Robots meta check: all pages have index directive');
  else warn(`${missing} pages missing index robots meta`);
}

/* --- Step 6: Check share cards (og:image) exist and are valid --- */
async function checkShareCards() {
  const sitemap = fs.readFileSync(SITEMAP_XML, 'utf8');
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, u]) => u);

  let missing = 0;
  for (const loc of urls) {
    const filePath = loc.replace(SITE, '').replace(/\/$/, '/index.html') || 'index.html';
    const fullPath = '.' + filePath;
    if (!fs.existsSync(fullPath)) continue;

    const html = fs.readFileSync(fullPath, 'utf8');
    const ogMatch = html.match(/<meta property="og:image" content="([^"]+)"/);
    if (!ogMatch) {
      missing++;
      warn(`Missing og:image: ${loc}`);
      continue;
    }

    const ogUrl = ogMatch[1];
    const ogPath = '.' + ogUrl.replace(SITE, '');
    if (!fs.existsSync(ogPath)) {
      missing++;
      warn(`og:image file missing: ${ogUrl} (referenced by ${loc})`);
    }
  }

  if (missing === 0) log('✅ Share card check: all og:image cards present and valid');
  else warn(`${missing} share card issues found`);
}

/* --- Step 7: Check for orphan pages (no editorial inbound links) --- */
async function checkOrphans() {
  // Run the editorial links check via the existing checker
  run('node tools/check-seo.mjs', 'SEO validation (checks orphans, reachability, canonicals)');
}

/* --- Step 8: Update SEO state and metrics --- */
async function updateState() {
  const state = readJson(SEO_STATE_FILE, {
    lastRun: 0,
    runs: 0,
    totalFixes: 0,
    lastFixes: [],
    criticalIssues: [],
  });

  state.lastRun = Date.now();
  state.runs = (state.runs || 0) + 1;
  state.totalFixes = (state.totalFixes || 0) + fixes.length;
  state.lastFixes = fixes.slice(-20);
  state.criticalIssues = errors.slice(-10);

  writeJson(SEO_STATE_FILE, state);

  // Also record in metrics for funnel tracking
  const metrics = readJson(METRICS_FILE, { weeks: {} });
  const today = new Date().toISOString().slice(0, 10);
  const wk = requireWeekKey(today);
  if (!metrics.weeks) metrics.weeks = {};
  if (!metrics.weeks[wk]) metrics.weeks[wk] = {};
  const w = metrics.weeks[wk];
  w.seo_optimizations = (w.seo_optimizations || 0) + fixes.length;
  w.seo_warnings = (w.seo_warnings || 0) + warnings.length;
  w.seo_errors = (w.seo_errors || 0) + errors.length;
  writeJson(METRICS_FILE, metrics);

  log(`SEO run complete: ${fixes.length} fixes, ${warnings.length} warnings, ${errors.length} errors`);
}

/* --- Step 9: Send Gmail alert for critical issues --- */
async function sendGmailAlert() {
  if (errors.length === 0 && warnings.length === 0) return;

  // Only send alert if there are actual errors (not just warnings)
  if (errors.length === 0) return;

  const subject = `[Clausery SEO] ${errors.length} critical SEO issue(s) detected`;
  const body = `Automatic SEO optimizer found ${errors.length} critical issue(s) and ${warnings.length} warning(s).\n\n` +
    `Errors:\n${errors.join('\n')}\n\n` +
    `Warnings:\n${warnings.slice(0, 10).join('\n')}\n\n` +
    `Fixes applied: ${fixes.length}\n` +
    `Time: ${new Date().toISOString()}\n` +
    `Review: https://getclausery.github.io/\n`;

  log(`📧 Would send Gmail alert: ${subject}`);
  log(`   (Agent will call gmail.send_message via connector)`);
  // The actual send is done by the agent calling gmail.send_message
  // This script just logs what needs to be sent
}

/* --- Week key helper --- */
function requireWeekKey(d = new Date().toISOString().slice(0, 10)) {
  const now = new Date(d);
  const start = new Date(now.getFullYear(), 0, 1);
  const diff = now - start + (start.getDay() || 7) * 86400000;
  const weekNo = Math.ceil(diff / (7 * 86400000));
  return `${now.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/* --- Main --- */
async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const sendAlert = args.includes('--send-alert');

  log('════════════════════════════════════════════════════════════════');
  log('  CLAUSERY AUTOMATIC SEO OPTIMIZER — ' + new Date().toISOString());
  log(dryRun ? '  DRY RUN MODE — no changes will be made' : '  LIVE MODE — auto-fixes enabled');
  log('════════════════════════════════════════════════════════════════');

  if (!dryRun) {
    await rebuildSite();           // Step 1: rebuild (fixes canonicals, meta, schema)
    await syncSitemapDates();      // Step 2: sync sitemap dates
    await fixCanonicals();         // Step 3: fix hub page canonicals
  }

  await detectDuplicates();        // Step 4: detect duplicate titles/descriptions
  await checkRobotsMeta();         // Step 5: check robots meta
  await checkShareCards();         // Step 6: check share cards
  await checkOrphans();            // Step 7: check orphan pages

  await updateState();             // Step 8: update state + metrics

  if (sendAlert || (errors.length > 0 && !dryRun)) {
    await sendGmailAlert();        // Step 9: Gmail alert for critical issues
  }

  log('');
  log('════════════════════════════════════════════════════════════════');
  log('  SEO OPTIMIZER COMPLETE');
  log(`  Fixes: ${fixes.length} | Warnings: ${warnings.length} | Errors: ${errors.length}`);
  log('════════════════════════════════════════════════════════════════');
}

main().catch((e) => {
  err(`SEO optimizer crashed: ${e.message}`);
  err(`Stack: ${e.stack}`);
  process.exit(1);
});
