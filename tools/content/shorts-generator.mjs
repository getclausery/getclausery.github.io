/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery.
   YouTube Shorts script generator. Reads templates from site/library.mjs and site/docs.mjs
   and outputs 60-second Shorts scripts ready to record.
   Usage: node tools/content/shorts-generator.mjs [--template <slug>|--guide <slug>|--list] */

/* --- Config --- */
const OUTPUT_DIR = 'tools/content/out/shorts';

const fs = await import('node:fs');
const path = await import('node:path');

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
}
function mkdirp(dir) { fs.mkdirSync(dir, { recursive: true }); }

/* --- Shorts script template (60 seconds) --- */
function script(hook, demo, pain, cta, title) {
  return `[TITLE] ${title}
[TIME] 60 seconds
[FORMAT] Vertical 9:16, talking head + screen recording

[0-5s] HOOK (visual: point to camera, then screen share)
"${hook}"

[5-30s] DEMO (visual: screen recording of Clausery app)
"${demo}"

[30-45s] PAIN (visual: back to talking head, frustrated expression then relief)
"${pain}"

[45-60s] CTA (visual: URL on screen, point down)
"${cta}"

--- 
NOTES:
- Hook must pattern-interrupt in first 2 seconds.
- Demo shows: Open app → pick template → fill 3 questions → download .docx.
- No music, no stock footage. Real screen recording only.
- End screen: getclausery.github.io/app/#/trial`
}

/* --- Scripts by template --- */
const SHORTS = [
  {
    title: 'How to write an NDA in 60 seconds',
    hook: 'You\'re writing your NDAs wrong.',
    demo: 'Open Clausery. Pick the mutual NDA template. Type in the two parties, the term, and the governing state. Click generate. Download a finished Word NDA in 30 seconds.',
    pain: 'No formatting errors. No missing clauses. No $50/month legal software you\'ll forget to cancel.',
    cta: 'Free to start. 14-day Pro trial, no card. getclausery.github.io'
  },
  {
    title: 'How to write an offer letter in 60 seconds',
    hook: 'Stop typing offer letters from scratch.',
    demo: 'Open Clausery. Pick the offer letter template. Type the candidate name, role, salary, start date. Click generate. Download a finished Word offer letter.',
    pain: 'Your HR team is copying and pasting candidate details into every document. This fixes it.',
    cta: 'Free to start. 14-day Pro trial, no card. getclausery.github.io'
  },
  {
    title: 'How to write an invoice in 60 seconds',
    hook: 'You\'re invoicing wrong.',
    demo: 'Open Clausery. Pick the invoice template. Type your business, the client, line items, tax rate. Totals calculate automatically. Download a finished Word invoice.',
    pain: 'No math errors. No missing line items. No unprofessional-looking PDFs.',
    cta: 'Free to start. 14-day Pro trial, no card. getclausery.github.io'
  },
  {
    title: 'Clausery vs $50 document software',
    hook: 'You\'re paying $50/month for document software you don\'t need.',
    demo: 'Clausery is free. Tag a Word template once, fill in answers, download finished documents forever. No subscription.',
    pain: 'Most small businesses don\'t need enterprise document automation. They need a template and 30 seconds.',
    cta: 'Free to start. getclausery.github.io'
  },
  {
    title: 'Made with Clausery — no branding',
    hook: 'Your documents shouldn\'t say "Made with [software]".',
    demo: 'Clausery Pro removes the "Made with Clausery" line. Your documents look like they came from you, not from software.',
    pain: 'Free plan includes the line. Pro removes it. $19/month, cancel anytime.',
    cta: 'Start your free trial. getclausery.github.io/app/#/trial'
  }
];

async function main() {
  const args = process.argv.slice(2);
  const list = args.includes('--list');
  const templateSlug = args.find((a) => a.startsWith('--template='))?.split('=')[1];
  const guideSlug = args.find((a) => a.startsWith('--guide='))?.split('=')[1];

  if (list) {
    console.log('Available Shorts scripts:');
    for (const s of SHORTS) {
      console.log(`  - ${s.title}`);
    }
    console.log(`\nRun: node tools/content/shorts-generator.mjs --template <title-keyword>`);
    return;
  }

  let target;
  if (templateSlug) {
    target = SHORTS.find((s) => s.title.toLowerCase().includes(templateSlug.toLowerCase()));
  } else if (guideSlug) {
    // Generate a Short from a guide — extract the first how-to step
    target = {
      title: `How to ${guideSlug.replace(/-/g, ' ')} in 60 seconds`,
      hook: `Most people get ${guideSlug.replace(/-/g, ' ')} wrong.`,
      demo: `Open Clausery. Find the ${guideSlug.replace(/-/g, ' ')} template. Fill in the questions. Download the document.`,
      pain: `Stop guessing. Use a template that\'s already been reviewed.`,
      cta: `Free templates at getclausery.github.io. Start your trial.`
    };
  } else {
    // Generate all scripts
    const dir = path.join(OUTPUT_DIR);
    mkdirp(dir);
    let count = 0;
    for (const s of SHORTS) {
      const safe = s.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      const file = path.join(dir, `${safe}.txt`);
      fs.writeFileSync(file, script(s.hook, s.demo, s.pain, s.cta, s.title));
      count++;
    }
    console.log(`Generated ${count} Shorts scripts in ${dir}/`);
    console.log('\nNext: Record each script (60 seconds), upload as YouTube Short with #clausery #documentautomation #smallbusiness');
    return;
  }

  if (!target) {
    console.error(`No Shorts script found for: ${templateSlug || guideSlug}`);
    console.log('Run with --list to see available scripts.');
    process.exit(1);
  }

  console.log(script(target.hook, target.demo, target.pain, target.cta, target.title));
}

main().catch((e) => { console.error(e); process.exit(1); });
