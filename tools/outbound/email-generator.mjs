/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Automated outbound email generator. Reads tools/outbound/prospects.json and generates personalized cold emails.
   Modes:
     --all               Generate all due touches (default)
     --prospect <id>     Generate for one prospect
     --segment <id>      Generate for one segment
     --dry-run           Don't write anything, just print what would be sent
     --queue-only        Write send-queue.json + outbox files, but do NOT update prospects.json or sent-log.json (prospects are marked as sent only after Gmail dispatch confirms)
   Output:
     tools/outbound/outbox/<prospect-id>/touch-<n>.txt   (human-readable copy)
     tools/outbound/outbox/send-queue.json                (machine-readable queue for Gmail dispatch)
     tools/outbound/outbox/sent-log.json                  (sent history — written only by commit-sends.mjs after Gmail confirms)
*/

/* --- Config --- */
const PROSPECTS_FILE = 'tools/outbound/prospects.json';
const OUTBOX_DIR = 'tools/outbound/outbox';
const EMAIL_EXT = '.txt';
const SENT_LOG = 'tools/outbound/outbox/sent-log.json';
const SEND_QUEUE = 'tools/outbound/outbox/send-queue.json';
const MAX_DAILY = 40; // non-negotiable daily outbound quota

/* --- Templates (word-for-word, no emotion) --- */
const TEMPLATES = {
  initial: {
    subject: 'Word templates for {{company}}',
    body: `Hi {{name}},\n\nI run Clausery — we make free Word document templates for small businesses (invoices, contracts, NDAs, offer letters, etc.).\n\nI noticed {{company}} is a {{industry}} of about {{size}} people. Most teams your size are still typing documents from scratch or paying $50+/month for document automation they don't need.\n\nI can send you 3 templates your team actually uses — customized for your workflow — and have them set up in Clausery in 24 hours. You fill in the blanks, download a finished Word doc, send it. No account required to start.\n\nInterested? I'll pick the 3 templates and set them up for free.\n\nBest,\n{{sender_name}}\ngetclausery@gmail.com`
  },
  followup: {
    subject: 'Quick bump — did this get buried?',
    body: `Hi {{name}},\n\nQuick bump — did my last email get buried?\n\nI can still set up 3 free Word templates for {{company}} (NDA, engagement letter, invoice — whatever you use most) and have them ready in 24 hours. No account, no credit card.\n\nWant me to send them over?\n\n{{sender_name}}`
  },
  specific: {
    subject: 'A {{template_type}} for {{industry}}',
    body: `Hi {{name}},\n\nOne more attempt — here's something specific.\n\nI put together a {{template_type}} template for {{industry}} businesses like {{company}}. It's pre-tagged with {{company}}'s likely fields (client names, dates, amounts, terms) so your team just fills in the blanks and downloads a finished Word doc.\n\nFree to use. 14-day trial if you want Pro features, no card.\n\nWant me to send the link?\n\n{{sender_name}}`
  },
  closing: {
    subject: 'Closing the loop',
    body: `Hi {{name}},\n\nClosing the loop on this.\n\nIf now isn't a good time, when should I follow up? Or if you'd rather not hear from me, just say so and I'll remove you from my list.\n\n{{sender_name}}`
  },
  'value-add': {
    subject: 'Guide: {{guide_topic}}',
    body: `Hi {{name}},\n\nNo pressure — just wanted to share something useful.\n\nI wrote a {{guide_topic}} guide for {{industry}} teams. It covers the 5 most common mistakes I see in {{industry}} documents and how to avoid them.\n\nFree, no email required: https://getclausery.github.io/guides/\n\nIf you're ready to try the templates, reply and I'll set up your 3 free ones.\n\n{{sender_name}}`
  },
  final: {
    subject: 'Last attempt — remove you from my list',
    body: `Hi {{name}},\n\nThis is my last attempt.\n\nIf you're not interested, reply "unsubscribe" and I'll remove you from my list permanently. No hard feelings.\n\nIf you change your mind, the templates are still free: https://getclausery.github.io/app/\n\n{{sender_name}}`
  }
};

/* --- Segment template mapping --- */
const SEGMENT_TEMPLATES = {
  'law-firms': { template_type: 'engagement letter', guide_topic: 'legal document mistakes law firms make' },
  'hr-teams': { template_type: 'offer letter', guide_topic: 'HR letter templates small businesses need' },
  'consultancies': { template_type: 'statement of work', guide_topic: 'consulting SOW mistakes and how to avoid them' }
};

/* --- Helpers --- */
const fs = await import('node:fs');
const path = await import('node:path');

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { sent: [], errors: [] }; }
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}
function mkdirp(dir) { fs.mkdirSync(dir, { recursive: true }); }
function today() { return new Date().toISOString().slice(0, 10); }
function addDays(d, n) { const date = new Date(d); date.setDate(date.getDate() + n); return date.toISOString().slice(0, 10); }

/* --- Fill template variables --- */
function fill(template, prospect) {
  const seg = SEGMENT_TEMPLATES[prospect.segment] || {};
  let s = template.subject;
  let b = template.body;
  const vars = {
    name: prospect.name,
    company: prospect.company,
    industry: prospect.industry,
    size: prospect.size,
    sender_name: 'Clausery',
    template_type: seg.template_type || 'document template',
    guide_topic: seg.guide_topic || 'small business documents'
  };
  for (const [k, v] of Object.entries(vars)) {
    s = s.replace(new RegExp(`{{${k}}}`, 'g'), v);
    b = b.replace(new RegExp(`{{${k}}}`, 'g'), v);
  }
  return { subject: s, body: b };
}

/* --- Determine next touch for a prospect --- */
function nextTouch(prospect, cadence) {
  if (prospect.replied || prospect.converted) return null;
  const t = cadence.find((c) => c.touch === prospect.touch_count + 1);
  if (!t) return null; // all touches done
  const due = prospect.last_touch ? addDays(prospect.last_touch, t.day) : prospect.created_at;
  if (today() < due) return null; // not due yet
  return t;
}

/* --- Main --- */
async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const queueOnly = args.includes('--queue-only');
  const prospectId = args.find((a) => a.startsWith('--prospect='))?.split('=')[1];
  const segmentId = args.find((a) => a.startsWith('--segment='))?.split('=')[1];
  const all = args.includes('--all');

  mkdirp(OUTBOX_DIR);

  const data = readJson(PROSPECTS_FILE);
  const cadence = data.touch_cadence || [];
  const prospects = prospectId
    ? data.prospects.filter((p) => p.id === prospectId)
    : segmentId
      ? data.prospects.filter((p) => p.segment === segmentId)
      : data.prospects.filter((p) => p.status === 'new' || p.status === 'contacted');

  const queue = [];
  let sent = 0;
  const log = dryRun ? readJson(SENT_LOG) : { sent: [], errors: [] };

  for (const p of prospects) {
    if (sent >= MAX_DAILY) {
      console.log(`Daily quota (${MAX_DAILY}) reached. Stopping.`);
      break;
    }
    const touch = nextTouch(p, cadence);
    if (!touch) continue;

    const template = TEMPLATES[touch.template];
    if (!template) {
      console.error(`No template for touch ${touch.template}`);
      continue;
    }

    const filled = fill(template, p);
    const dir = path.join(OUTBOX_DIR, p.id);
    mkdirp(dir);
    const file = path.join(dir, `touch-${touch.touch}.txt`);
    const content = `TOUCH ${touch.touch} — DAY ${touch.day} — ${p.segment}\n========================================\n\nTo: ${p.email}\nSubject: ${filled.subject}\nLinkedIn: ${p.linkedin}\n\n${filled.body}\n\n---\nProspect: ${p.id} | Created: ${p.created_at} | Last touch: ${p.last_touch || 'none'} | Touch count: ${p.touch_count}`;
    fs.writeFileSync(file, content);

    const queueEntry = {
      to: p.email,
      subject: filled.subject,
      body_text: filled.body,
      body_html: filled.body.replace(/\n/g, '<br>'),
      prospect_id: p.id,
      prospect_name: p.name,
      company: p.company,
      segment: p.segment,
      touch: touch.touch,
      day: touch.day,
      template: touch.template,
      linkedin: p.linkedin,
      file
    };
    queue.push(queueEntry);

    const logEntry = {
      prospect_id: p.id,
      email: p.email,
      segment: p.segment,
      touch: touch.touch,
      day: touch.day,
      template: touch.template,
      subject: filled.subject,
      sent_at: today(),
      file
    };

    if (dryRun) {
      console.log(`[DRY-RUN] Would send touch ${touch.touch} to ${p.email}: "${filled.subject}"`);
    } else if (!queueOnly) {
      log.sent.push(logEntry);
      p.last_touch = today();
      p.touch_count += 1;
      p.status = 'contacted';
      if (touch.touch >= 6) p.status = 'cadence-complete';
      console.log(`Prepared touch ${touch.touch} → ${p.email}: "${filled.subject}"`);
    } else {
      console.log(`Queued touch ${touch.touch} → ${p.email}: "${filled.subject}"`);
    }
    sent++;
  }

  if (queueOnly) {
    // Write send-queue.json and outbox files, but do NOT update prospects.json or sent-log.json.
    // Prospects are marked as sent only after Gmail dispatch confirms via commit-sends.mjs.
    writeJson(SEND_QUEUE, {
      generated_at: new Date().toISOString(),
      total: queue.length,
      emails: queue
    });
    console.log(`\nQueued ${sent} email(s) for Gmail dispatch. Daily quota: ${MAX_DAILY - sent} remaining.`);
    console.log(`Send queue: ${SEND_QUEUE}`);
    console.log(`Outbox: ${OUTBOX_DIR}/`);
    console.log('\nNext: send via Gmail (gmail.send_message), then run: node tools/gmail/commit-sends.mjs --commit');
  } else if (!dryRun) {
    writeJson(SENT_LOG, log);
    writeJson(PROSPECTS_FILE, data);
    writeJson(SEND_QUEUE, {
      generated_at: new Date().toISOString(),
      total: queue.length,
      emails: queue
    });
    console.log(`\nPrepared ${sent} email(s). Daily quota: ${MAX_DAILY - sent} remaining.`);
    console.log(`Send queue: ${SEND_QUEUE}`);
    console.log(`Sent log: ${SENT_LOG}`);
    console.log(`Outbox: ${OUTBOX_DIR}/`);
    console.log('\nTo dispatch via Gmail: node tools/automate.mjs --send');
  } else {
    console.log(`\nDry run: ${sent} email(s) would be sent.`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
