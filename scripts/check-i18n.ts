import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
// Lists the texts passed to t() that have no French translation (npm run i18n:check).
import { fr } from '../services/i18n.fr';
const files: string[] = [];
const walk = (d: string) => readdirSync(d).forEach((f) => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(p) && files.push(p); });
['App.tsx', 'components', 'services'].forEach((x) => (x.endsWith('.tsx') ? files.push(x) : walk(x)));
const keys = new Set<string>();
const re = /\bt\(\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g;
for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(re)) keys.add(eval(m[1]));
// Texts translated where they are rendered (t(variable)).
const dynamic = ['Stock on hand', 'Stock in transit', 'Filter parts not applied: {parts}.', 'No stock point filter: every stock point of the site.',
  'Sort criteria not simulated: {criteria} (stock points kept in the order of the list).', 'Orchestration ruleset "{name}" not found in the OMS.',
  'No stock point matches the rules of this ruleset.', 'Choose at least one stock point: without it, no order can be served.', 'Order creation date', 'Delivery date promised to the customer', 'Sales channel', 'Order type', 'Carrier', 'Destination country', 'Number of lines', 'Number of units', 'Information field',
  'Order information', 'Customer information', 'Order item information', 'Destination information', 'Carrier information',
  'in', 'not in', 'contains', 'is filled in', 'is empty', 'is', 'is not', '=', '≠', '>', '≥', '<', '≤',
  'Today', 'Yesterday', 'Last 7 days', 'D-7 to D-1', 'D-30 to D-1', 'Static', 'Dynamic',
  'Sample orders. Strategies and waves are kept in this browser.',
  'Orders from the OneStock API of the environment below. Settings, strategies and waves saved in the database.'];
dynamic.forEach((k) => keys.add(k));
const missing = [...keys].filter((k) => !(k in fr) && k !== 'c00');
const unused = Object.keys(fr).filter((k) => !keys.has(k));
console.log(`${keys.size} texts, ${missing.length} missing, ${unused.length} unused`);
missing.forEach((k) => console.log('missing:', k));
unused.forEach((k) => console.log('unused:', k));
if (missing.length) process.exit(1);
