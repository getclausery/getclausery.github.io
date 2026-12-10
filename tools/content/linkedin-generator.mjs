/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery.
   LinkedIn post generator. Turns Clausery templates and guides into LinkedIn posts.
   Usage: node tools/content/linkedin-generator.mjs [--template <slug>|--guide <slug>|--customer <story>|--list] */

/* --- Config --- */
const OUTPUT_DIR = 'tools/content/out/linkedin';

const fs = await import('node:fs');
const path = await import('node:path');

function mkdirp(dir) { fs.mkdirSync(dir, { recursive: true }); }

/* --- LinkedIn post templates --- */
function templatePost(templateName, industry, cta) {
  return `I just helped a ${industry} stop typing their ${templateName}s from scratch.

They were using Word templates but still copying and pasting client details into every document. Now they use Clausery — fill in 4 questions, download a finished Word doc in 30 seconds.

Free to start. 14-day Pro trial, no card.

Link in comments. #legaltech #hrtech #smallbusiness #documentautomation

${cta}`;
}

function guidePost(guideTitle, topic, cta) {
  return `The 5 most common mistakes ${topic} teams make in their documents — and how to avoid them.

I wrote this guide after seeing the same errors come up again and again: missing clauses, wrong dates, math errors on invoices, unsigned NDAs.

Clausery fixes all of this with tagged Word templates. Fill in the answers once, generate a clean document every time.

Free guide: https://getclausery.github.io/guides/

${cta}`;

}

function customerStory(name, company, industry, result, cta) {
  return `${name} at ${company} (${industry}) was spending 2 hours a week on ${result}.

Now it takes 10 minutes.

They use Clausery templates — tagged Word documents that their team fills in and downloads. No software subscription. No learning curve. Just finished documents.

Free to try: https://getclausery.github.io/app/#/trial

${cta}`;
}

function comparisonPost(competitor, price, cta) {
  return `You\'re paying $${price}/month for ${competitor}. You don\'t need to.

Clausery is free. Tag a Word template once, fill in answers, download finished documents forever.

No subscription. No per-document fees. Your documents stay on your device.

See the comparison: https://getclausery.github.io/compare/

${cta}`;
}

const CTA = 'Free templates: https://getclausery.github.io/templates/\nStart your trial: https://getclausery.github.io/app/#/trial';

const POSTS = [
  { type: 'template', name: 'NDA', industry: 'law firm', cta: CTA },
  { type: 'template', name: 'offer letter', industry: 'HR team', cta: CTA },
  { type: 'template', name: 'invoice', industry: 'consultancy', cta: CTA },
  { type: 'guide', title: 'NDA mistakes', topic: 'law', cta: CTA },
  { type: 'guide', title: 'invoice errors', topic: 'small business', cta: CTA },
  { type: 'customer', name: 'Jane Smith', company: 'Smith & Associates', industry: 'law', result: 'drafting NDAs', cta: CTA },
  { type: 'comparison', competitor: 'document automation software', price: '50', cta: CTA }
];

async function main() {
  const args = process.argv.slice(2);
  const list = args.includes('--list');
  const templateSlug = args.find((a) => a.startsWith('--template='))?.split('=')[1];
  const guideSlug = args.find((a) => a.startsWith('--guide='))?.split('=')[1];
  const customer = args.find((a) => a.startsWith('--customer='))?.split('=')[1];
  const comparison = args.find((a) => a.startsWith('--comparison='))?.split('=')[1];

  if (list) {
    console.log('Available LinkedIn posts:');
    console.log('  Templates: NDA, offer letter, invoice');
    console.log('  Guides: NDA mistakes, invoice errors');
    console.log('  Customer: Jane Smith (Smith & Associates)');
    console.log('  Comparison: document automation software ($50)');
    console.log('\nRun: node tools/content/linkedin-generator.mjs --template NDA');
    return;
  }

  const dir = path.join(OUTPUT_DIR);
  mkdirp(dir);

  if (templateSlug) {
    const post = POSTS.find((p) => p.type === 'template' && p.name.toLowerCase() === templateSlug.toLowerCase());
    if (!post) { console.error(`Template post not found: ${templateSlug}`); process.exit(1); }
    const content = templatePost(post.name, post.industry, post.cta);
    const safe = post.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    fs.writeFileSync(path.join(dir, `template-${safe}.txt`), content);
    console.log(content);
    console.log(`\nSaved to tools/content/out/linkedin/template-${safe}.txt`);
    return;
  }

  if (guideSlug) {
    const post = POSTS.find((p) => p.type === 'guide' && p.title.toLowerCase().includes(guideSlug.toLowerCase()));
    if (!post) { console.error(`Guide post not found: ${guideSlug}`); process.exit(1); }
    const content = guidePost(post.title, post.topic, post.cta);
    const safe = guideSlug.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    fs.writeFileSync(path.join(dir, `guide-${safe}.txt`), content);
    console.log(content);
    console.log(`\nSaved to tools/content/out/linkedin/guide-${safe}.txt`);
    return;
  }

  if (customer) {
    const [name, company] = customer.split(',').map((s) => s.trim());
    const content = customerStory(name, company, 'law firm', 'drafting client documents', CTA);
    fs.writeFileSync(path.join(dir, 'customer-story.txt'), content);
    console.log(content);
    console.log(`\nSaved to tools/content/out/linkedin/customer-story.txt`);
    return;
  }

  if (comparison) {
    const content = comparisonPost(comparison, '50', CTA);
    fs.writeFileSync(path.join(dir, 'comparison.txt'), content);
    console.log(content);
    console.log(`\nSaved to tools/content/out/linkedin/comparison.txt`);
    return;
  }

  // Generate all
  let count = 0;
  for (const p of POSTS) {
    let content;
    if (p.type === 'template') content = templatePost(p.name, p.industry, p.cta);
    else if (p.type === 'guide') content = guidePost(p.title, p.topic, p.cta);
    else if (p.type === 'customer') content = customerStory(p.name, p.company, p.industry, p.name.toLowerCase(), p.cta);
    else if (p.type === 'comparison') content = comparisonPost(p.competitor || 'document automation software', p.price || '50', p.cta);
    const safe = (p.name || p.title || p.competitor || 'post').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    fs.writeFileSync(path.join(dir, `${p.type}-${safe}.txt`), content);
    count++;
  }
  console.log(`Generated ${count} LinkedIn posts in ${dir}/`);
  console.log('\nNext: Post one per day on LinkedIn. Engage with comments same day.');
}

main().catch((e) => { console.error(e); process.exit(1); });
