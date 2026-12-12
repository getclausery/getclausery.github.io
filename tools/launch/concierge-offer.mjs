/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Concierge offer: done-for-you document template setup service.
   Offered to outbound prospects who reply interested — we set up 3 free templates
   customized for their workflow in 24 hours, then upsell Pro/Lifetime.

   Usage: node tools/launch/concierge-offer.mjs --prospect <email>
   Generates a concierge offer email and setup checklist.
*/

/* --- Config --- */
const fs = await import('node:fs');
const path = await import('node:path');

const PROSPECTS_FILE = 'tools/outbound/prospects.json';

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

/* --- Concierge offer email template --- */
function conciergeEmail(prospect) {
  const segTemplates = {
    'law-firms': ['mutual NDA', 'engagement letter', 'invoice'],
    'hr-teams': ['offer letter', 'NDA', 'employee handbook'],
    'consultancies': ['statement of work', 'NDA', 'invoice']
  };
  const templates = segTemplates[prospect.segment] || ['NDA', 'invoice', 'engagement letter'];

  return `Subject: Your 3 free templates — ready to set up

Hi ${prospect.name},

Thanks for replying. I'd be happy to set up 3 free Word templates for ${prospect.company}:

1. ${templates[0]}
2. ${templates[1]}
3. ${templates[2]}

Here's how it works:

**Step 1 (you):** Reply with the 3 template types you use most (or I'll pick the ones above).
**Step 2 (us):** We tag them with your fields (client names, dates, amounts, terms) and set them up in Clausery.
**Step 3 (you):** Fill in 4 questions, download a finished Word doc in 30 seconds.

No account required. No credit card. Free forever for library templates.

If you want Pro features (no "Made with Clausery" line, unlimited own templates, spreadsheet bulk generation), it's $19/month after a 14-day free trial. Or Lifetime Pro for $99 one-time — pay once, never renew.

Interested? Just reply "yes" and I'll get started today.

Best,
Clausery
getclausery@gmail.com`;
}

/* --- Concierge setup checklist (internal) --- */
function conciergeChecklist(prospect) {
  return `=== CONCIERGE SETUP: ${prospect.name} (${prospect.company}) ===
Prospect: ${prospect.email}
Segment: ${prospect.segment}
Industry: ${prospect.industry}
Size: ${prospect.size}
Created: ${prospect.created_at}

Templates to set up:
  [ ] Template 1: ____________________
  [ ] Template 2: ____________________
  [ ] Template 3: ____________________

Steps:
  [ ] Tag template with {{variables}} for ${prospect.company}'s fields
  [ ] Set up in Clausery app
  [ ] Test: fill in answers, download .docx
  [ ] Send link to prospect
  [ ] Follow up in 3 days: "How are the templates working?"
  [ ] Upsell: Pro ($19/mo) or Lifetime ($99 one-time)

Notes: ________________________________________________________
`;
}

/* --- Main --- */
async function main() {
  const args = process.argv.slice(2);
  const prospectEmail = args.find((a) => a.startsWith('--email='))?.split('=')[1];

  if (!prospectEmail) {
    console.log('=== CLAUSERY CONCIERGE OFFER ===');
    console.log('');
    console.log('Usage: node tools/launch/concierge-offer.mjs --email <prospect-email>');
    console.log('');
    console.log('The concierge offer is a done-for-you document template setup service.');
    console.log('We set up 3 free templates customized for the prospect in 24 hours,');
    console.log('then upsell Pro ($19/month) or Lifetime Pro ($99 one-time).');
    console.log('');
    console.log('This is offered to prospects who reply "interested" to outbound emails.');
    return;
  }

  const data = readJson(PROSPECTS_FILE, { prospects: [] });
  const prospect = data.prospects.find((p) => p.email === prospectEmail);

  if (!prospect) {
    console.error(`Prospect not found: ${prospectEmail}`);
    process.exit(1);
  }

  console.log('=== CONCIERGE OFFER EMAIL ===');
  console.log(conciergeEmail(prospect));
  console.log('');
  console.log('=== INTERNAL SETUP CHECKLIST ===');
  console.log(conciergeChecklist(prospect));
}

main().catch((e) => { console.error(e); process.exit(1); });
