// Updates lastmod dates in sitemap.xml from site/data/page-dates.json.
// Processes each <url> block individually to avoid regex over-matching.
import { readFileSync, writeFileSync } from 'node:fs';

const SITE = 'https://getclausery.github.io';

const dates = JSON.parse(readFileSync('site/data/page-dates.json', 'utf8'));
let xml = readFileSync('sitemap.xml', 'utf8');

let updated = 0;
let skipped = 0;
let notFound = 0;

// Match each complete <url>...</url> block
xml = xml.replace(
  /(<url>[\s\S]*?<\/url>)/g,
  (block) => {
    const locMatch = block.match(/<loc>([^<]+)<\/loc>/);
    if (!locMatch) return block;
    const loc = locMatch[1];
    if (!loc.startsWith(SITE)) return block;

    const path = new URL(loc).pathname.slice(1);
    const known = dates[path];
    if (!known) { notFound++; return block; }

    const newDate = known.date;
    const oldDateMatch = block.match(/<lastmod>([^<]+)<\/lastmod>/);
    if (!oldDateMatch) { skipped++; return block; }
    const oldDate = oldDateMatch[1];

    if (oldDate === newDate) { skipped++; return block; }

    updated++;
    return block.replace(/<lastmod>[^<]+<\/lastmod>/, `<lastmod>${newDate}</lastmod>`);
  }
);

writeFileSync('sitemap.xml', xml);
console.log(`Updated ${updated} lastmod date(s), skipped ${skipped}, not in page-dates: ${notFound}.`);
