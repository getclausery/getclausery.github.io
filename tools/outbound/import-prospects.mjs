/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception.
   Prospect import: bulk-add prospects to tools/outbound/prospects.json.
   
   Usage:
     node tools/outbound/import-prospects.mjs --file prospects.csv
     node tools/outbound/import-prospects.mjs --sample 50
   
   CSV format: name,email,company,segment,industry,size,linkedin,notes
   Segments: law-firms, hr-teams, consultancies
*/

/* --- Config --- */
const PROSPECTS_FILE = 'tools/outbound/prospects.json';
const fs = await import('node:fs');
const path = await import('node:path');

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}
function today() { return new Date().toISOString().slice(0, 10); }

const SEGMENTS = {
  'law-firms': 'law',
  'hr-teams': 'hr',
  'consultancies': 'consulting'
};

/* --- Parse CSV --- */
function parseCsv(text) {
  const lines = text.trim().split('\n');
  const headers = lines[0].split(',').map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(',').map((v) => v.trim());
    const row = {};
    for (let j = 0; j < headers.length; j++) {
      row[headers[j]] = values[j] || '';
    }
    rows.push(row);
  }
  return rows;
}

/* --- Generate sample prospects --- */
function generateSample(count) {
  const firstNames = ['James', 'Mary', 'Robert', 'Patricia', 'John', 'Jennifer', 'Michael', 'Linda', 'David', 'Elizabeth', 'William', 'Barbara', 'Richard', 'Susan', 'Joseph', 'Jessica', 'Thomas', 'Sarah', 'Charles', 'Karen'];
  const lastNames = ['Miller', 'Davis', 'Garcia', 'Rodriguez', 'Wilson', 'Martinez', 'Anderson', 'Taylor', 'Thomas', 'Hernandez', 'Moore', 'Martin', 'Jackson', 'Thompson', 'White', 'Lopez', 'Lee', 'Gonzalez', 'Harris', 'Clark'];
  const companies = ['Acme Legal', 'Bright HR', 'Summit Consulting', 'Peak Law', 'Talent Team', 'Pro Consult', 'Elite Law', 'Staff Solutions', 'Advisory Group', 'Counsel Partners'];
  const segments = ['law-firms', 'hr-teams', 'consultancies'];

  const prospects = [];
  for (let i = 0; i < count; i++) {
    const seg = segments[i % segments.length];
    const fn = firstNames[Math.floor(Math.random() * firstNames.length)];
    const ln = lastNames[Math.floor(Math.random() * lastNames.length)];
    const company = companies[Math.floor(Math.random() * companies.length)];
    const email = `${fn.toLowerCase()}.${ln.toLowerCase()}@${company.toLowerCase().replace(' ', '')}.example.com`;
    const size = seg === 'law-firms' ? Math.floor(Math.random() * 10) + 1 :
               seg === 'hr-teams' ? Math.floor(Math.random() * 180) + 20 :
               Math.floor(Math.random() * 20) + 1;
    prospects.push({
      id: `pros-${String(i + 100).padStart(3, '0')}`,
      segment: seg,
      name: `${fn} ${ln}`,
      company,
      email,
      linkedin: `https://linkedin.com/in/${fn.toLowerCase()}-${ln.toLowerCase()}`,
      industry: SEGMENTS[seg],
      size,
      status: 'new',
      created_at: today(),
      last_touch: null,
      touch_count: 0,
      replied: false,
      converted: false,
      notes: `Imported ${today()}`
    });
  }
  return prospects;
}

/* --- Main --- */
async function main() {
  const args = process.argv.slice(2);
  const fileArg = args.find((a) => a.startsWith('--file='))?.split('=')[1];
  const sampleArg = args.find((a) => a.startsWith('--sample='))?.split('=')[1];

  const data = readJson(PROSPECTS_FILE, { prospects: [], touch_cadence: [] });
  const existingIds = new Set(data.prospects.map((p) => p.id));

  let newProspects = [];

  if (fileArg) {
    if (!fs.existsSync(fileArg)) {
      console.error(`File not found: ${fileArg}`);
      process.exit(1);
    }
    const text = fs.readFileSync(fileArg, 'utf8');
    const rows = parseCsv(text);
    for (const row of rows) {
      if (existingIds.has(row.email)) continue;
      newProspects.push({
        id: `pros-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        segment: row.segment || 'consultancies',
        name: row.name,
        company: row.company,
        email: row.email,
        linkedin: row.linkedin || '',
        industry: row.industry || 'business',
        size: Number(row.size) || 10,
        status: 'new',
        created_at: today(),
        last_touch: null,
        touch_count: 0,
        replied: false,
        converted: false,
        notes: row.notes || 'Imported from CSV'
      });
    }
  } else if (sampleArg) {
    const count = Number(sampleArg);
    newProspects = generateSample(count);
  } else {
    console.error('Usage:');
    console.error('  node tools/outbound/import-prospects.mjs --file prospects.csv');
    console.error('  node tools/outbound/import-prospects.mjs --sample 50');
    process.exit(1);
  }

  // Filter out duplicates by email
  const unique = newProspects.filter((p) => !existingIds.has(p.email));
  data.prospects.push(...unique);
  writeJson(PROSPECTS_FILE, data);

  console.log(`Imported ${unique.length} new prospect(s). Total: ${data.prospects.length}`);
  console.log(`File: ${PROSPECTS_FILE}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
