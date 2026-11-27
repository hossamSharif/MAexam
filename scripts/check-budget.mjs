// Checks the gzipped JavaScript shipped by key pages against the performance budget.
// Runs automatically after `npm run build`.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const BUDGETS = [
  { page: 'index.html', label: 'Landing (ar)', maxKb: 15 },
  { page: 'en/index.html', label: 'Landing (en)', maxKb: 15 },
  { page: 'exams/exam-01/index.html', label: 'Exam (ar)', maxKb: 35 },
  { page: 'en/exams/exam-01/index.html', label: 'Exam (en)', maxKb: 35 },
];

const gz = (s) => gzipSync(s, { level: 9 }).length;

/** Collects every JS module a page loads: <script src>, inline scripts, island component/renderer URLs and their static imports. */
function jsFor(html) {
  const files = new Set();
  const inline = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const attrs = m[1];
    if (/type="application\/(ld\+)?json"/.test(attrs)) continue;
    const src = attrs.match(/\bsrc="([^"]+)"/);
    if (src) files.add(src[1]);
    else if (m[2].trim()) inline.push(m[2]);
  }
  for (const m of html.matchAll(/\b(?:component-url|renderer-url)="([^"]+)"/g)) files.add(m[1]);
  const queue = [...files];
  while (queue.length) {
    const url = queue.pop();
    const path = join(dist, url.replace(/^\//, ''));
    if (!existsSync(path)) continue;
    const code = readFileSync(path, 'utf8');
    for (const m of code.matchAll(/(?:import|from)\s*["'](\.{1,2}\/[^"']+\.js)["']/g)) {
      const next = new URL(m[1], `http://x${url}`).pathname;
      if (!files.has(next)) {
        files.add(next);
        queue.push(next);
      }
    }
  }
  let bytes = inline.reduce((n, s) => n + gz(s), 0);
  for (const f of files) {
    const p = join(dist, f.replace(/^\//, ''));
    if (existsSync(p)) bytes += gz(readFileSync(p));
  }
  return { bytes, files: [...files], inline: inline.length };
}

let failed = false;
for (const b of BUDGETS) {
  const p = join(dist, b.page);
  if (!existsSync(p)) {
    console.error(`budget: ${b.page} not found`);
    failed = true;
    continue;
  }
  const html = readFileSync(p, 'utf8');
  const r = jsFor(html);
  const kb = r.bytes / 1024;
  const ok = kb <= b.maxKb;
  if (!ok) failed = true;
  console.log(
    `budget: ${ok ? 'OK  ' : 'FAIL'} ${b.label.padEnd(13)} ${kb.toFixed(1).padStart(5)} KB JS gzip (max ${b.maxKb} KB; ${r.files.length} file(s), ${r.inline} inline) | HTML ${(gz(html) / 1024).toFixed(1)} KB gzip`,
  );
}
if (failed) process.exit(1);
