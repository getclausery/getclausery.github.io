/* Fix internal links that point to -template.html hub pages.
   These should point to the main template pages instead, since hub pages
   canonicalize to main pages. Linking to hub pages dilutes link equity.
   
   Usage: node tools/seo/fix-hub-links.mjs --apply   (actually make changes)
          node tools/seo/fix-hub-links.mjs             (dry-run, just list)
*/

import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';

const SITE_DIR = 'site';
const HUB_TO_MAIN = {
  'independent-contractor': 'independent-contractor-agreement',
  'employment-verification': 'employment-verification-letter',
  'salary-increase': 'salary-increase-letter',
  'two-weeks-notice': 'two-weeks-notice-letter',
};

function hubToMain(file) {
  // Match templates/X-template.html -> templates/X.html
  const m = file.match(/^templates\/(.+)\-template\.html$/);
  if (!m) return null;
  const base = m[1];
  const mainSlug = HUB_TO_MAIN[base] || base;
  return `templates/${mainSlug}.html`;
}

// Find all site/*.mjs files that contain links to templates/*-template.html
const files = readdirSync(SITE_DIR).filter((f) => f.endsWith('.mjs'));

let totalChanges = 0;
let filesChanged = 0;

for (const file of files) {
  const fullPath = `${SITE_DIR}/${file}`;
  let content = readFileSync(fullPath, 'utf8');
  const original = content;

  // Replace all href="${rel}templates/X-template.html" with href="${rel}templates/X.html"
  content = content.replace(
    /\$\{rel\}templates\/(.+)\-template\.html"/g,
    (match, base) => {
      const main = hubToMain(`templates/${base}-template.html`);
      if (!main) return match;
      totalChanges++;
      return `\$\{rel\}${main}"`;
    }
  );

  if (content !== original) {
    writeFileSync(fullPath, content);
    filesChanged++;
    console.log(`Updated: ${fullPath}`);
  }
}

console.log(`\n${filesChanged} file(s) changed, ${totalChanges} link(s) updated.`);
