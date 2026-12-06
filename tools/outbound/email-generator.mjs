/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Automated outbound email generator. Reads tools/outbound/prospects.json and generates personalized cold emails.
   Usage: node tools/outbound/email-generator.mjs [--prospect <id>|--segment <id>|--all] [--dry-run]
   Output: tools/outbound/outbox/<prospect-id>/touch-<n>.html  +  tools/outbound/outbox/sent-log.json */

/* --- Config --- */
const PROSPECTS_FILE = 'tools/outbound/prospects.json';
const OUTBOX_DIR = 'tools/outbound/outbox';
const EMAIL_EXT = '.txt';
const SENT_LOG = 'tools/outbound/outbox/sent-log.json';
const MAX_DAILY = 40; // non-negotiable daily outbound quota

/* --- Templates (word-for-word, no emotion) --- */
const TEMPLATES = {
  initial: {
    subject: 'Word templates for {{company}}',
    body: `Hi {{name}},

I run Clausery — we make free Word document templates for small businesses (invoices, contracts, NDAs, offer letters, etc.).

I noticed {{company}} is a {{industry}} of about {{size}} people. Most teams your size are still typing documents from scratch or paying $50+/month for document automation they don't need.

I can send you 3 templates your team actually uses — customized for your workflow — and have them set up in Clausery in 24 hours. You fill in the blanks, download a finished Word doc, send it. No account required to start.

Interested? I'll pick the 3 templates and set them up for free.

Best,
{{sender_name}}
getclausery@gmail.com`
  },
  followup: {
    subject: 'Quick bump — did this get buried?',
    body: `Hi {{name}},

Quick bump — did my last email get buried?

I can still set up 3 free Word templates for {{company}} (NDA, engagement letter, invoice — whatever you use most) and have them ready in 24 hours. No account, no credit card.

Want me to send them over?

{{sender_name}}`
  },
  specific: {
    subject: 'A {{template_type}} for {{industry}}',
    body: `Hi {{name}},

One more attempt — here's something specific.

I put together a {{template_type}} template for {{industry}} businesses like {{company}}. It's pre-tagged with {{company}}'s likely fields (client names, dates, amounts, terms) so your team just fills in the blanks and downloads a finished Word doc.

Free to use. 14-day trial if you want Pro features, no card.

Want me to send the link?

{{sender_name}}`
  },
  closing: {
    subject: 'Closing the loop',
    body: `Hi {{name}},

Closing the loop on this.

If now isn't a good time, when should I follow up? Or if you'd rather not hear from me, just say so and I'll remove you from my list.

{{sender_name}}`
  },
  'value-add': {
    subject: 'Guide: {{guide_topic}}',
    body: `Hi {{name}},

No pressure — just wanted to share something useful.

I wrote a {{guide_topic}} guide for {{industry}} teams. It covers the 5 most common mistakes I see in {{industry}} documents and how to avoid them.

Free, no email required: https://getclausery.github.io/guides/

If you're ready to try the templates, reply and I'll set up your 3 free ones.

{{sender_name}}`
  },
  final: {
    subject: 'Last attempt — remove you from my list',
    body: `Hi {{name}},

This is my last attempt.

If you're not interested, reply "unsubscribe" and I'll remove you from my list permanently. No hard feelings.

If you change your mind, the templates are still free: https://getclausery.github.io/app/

{{sender_name}}`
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
const { execSync } = await import('node:child_process');

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { sent: [], errors: [] }; }
}
function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}
function mkdirp(dir) {
  fs.mkdirSync(dir, { recursive: true });
}
function today() { return new Date().toISOString().slice(0, 10); }
function addDays(d, n) { const date = new Date(d); date.setDate(date.getDate() + n); return date.toISOString().slice(0, 10); }

/* --- Fill template variables --- */
function fill(template, prospect, touch) {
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
function nextTouch(prospect) {
  if (prospect.replied || prospect.converted) return null;
  const cadence = readJson(PROSPECTS_FILE).touch_cadence;
  const t = touch_count_to_cadence(prospect.touch_count, cadence);
  if (!t) return null; // all touches done
  const due = prospect.last_touch ? addDays(prospect.last_touch, t.day) : prospect.created_at;
  if (today() < due) return null; // not due yet
  return t;
}
function touch_count_to_cadence(count, cadence) {
  return cadence.find((c) => c.touch === count + 1);
}

/* --- Main --- */
async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const prospectId = args.find((a) => a.startsWith('--prospect='))?.split('=')[1];
  const segmentId = args.find((a) => a.startsWith('--segment='))?.split('=')[1];
  const all = args.includes('--all');

  mkdirp(OUTBOX_DIR);

  const data = readJson(PROSPECTS_FILE);
  const prospects = prospectId
    ? data.prospects.filter((p) => p.id === prospectId)
    : segmentId
      ? data.prospects.filter((p) => p.segment === segmentId)
      : data.prospects.filter((p) => p.status === 'new' || p.status === 'contacted');

  let sent = 0;
  const log = dryRun ? readJson(SENT_LOG) : { sent: [], errors: [] };

  for (const p of prospects) {
    if (sent >= MAX_DAILY) {
      console.log(`Daily quota (${MAX_DAILY}) reached. Stopping.`);
      break;
    }
    const touch = nextTouch(p);
    if (!touch) continue;

    const template = TEMPLATES[touch.template];
    if (!template) {
      console.error(`No template for touch ${touch.template}`);
      continue;
    }

    const filled = fill(template, p, touch);
    const dir = path.join(OUTBOX_DIR, p.id);
    mkdirp(dir);
    const file = path.join(dir, `touch-${touch.touch}.txt`);
    const content = `TOUCH ${touch.touch} — DAY ${touch.day} — ${p.segment}
========================================

To: ${p.email}
Subject: ${filled.subject}
LinkedIn: ${p.linkedin}

${filled.body}

---
Prospect: ${p.id} | Created: ${p.created_at} | Last touch: ${p.last_touch || 'none'} | Touch count: ${p.touch_count}`;
    fs.writeFileSync(file, content);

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
    } else {
      log.sent.push(logEntry);
      // Update prospect state
      p.last_touch = today();
      p.touch_count += 1;
      p.status = 'contacted';
      if (touch.touch >= 6) p.status = 'cadence-complete';
      console.log(`Sent touch ${touch.touch} to ${p.email}: "${filled.subject}"`);
    }
    sent++;
  }

  if (!dryRun) {
    writeJson(SENT_LOG, log);
    writeJson(PROSPECTS_FILE, data);
    console.log(`\nSent ${sent} email(s). Daily quota: ${MAX_DAILY - sent} remaining.`);
    console.log(`Outbox: ${OUTBOX_DIR}/`);
    console.log(`Sent log: ${SENT_LOG}`);
  } else {
    console.log(`\nDry run: ${sent} email(s) would be sent.`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
