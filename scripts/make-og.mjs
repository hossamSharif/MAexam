// Renders public/og-image.png (1200x630) with Playwright. Run once after changing the design:
//   node scripts/make-og.mjs
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const font = (f) => readFileSync(join(root, 'node_modules/@fontsource/ibm-plex-sans-arabic/files', f)).toString('base64');
const face = (w, sub) =>
  `@font-face{font-family:P;font-weight:${w};src:url(data:font/woff2;base64,${font(`ibm-plex-sans-arabic-${sub}-${w}-normal.woff2`)}) format('woff2')}`;
const emblem = readFileSync(join(root, 'public/favicon.svg'), 'utf8');

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
${face(400, 'arabic')}${face(600, 'arabic')}${face(400, 'latin')}${face(600, 'latin')}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:#1F3A5F;color:#fff;font-family:P,sans-serif;display:flex;flex-direction:column;justify-content:center;padding:0 96px;position:relative}
.rule{position:absolute;inset-inline:0;bottom:0;height:16px;background:#C9A227}
.row{display:flex;align-items:center;gap:40px}
.logo{width:150px;height:150px;flex:none}
h1{font-size:84px;font-weight:600;line-height:1.2}
.ar{font-size:40px;margin-top:8px;opacity:.92}
.en{direction:ltr;text-align:left;font-size:34px;color:#C9A227;margin-top:48px;font-weight:600}
.facts{direction:ltr;text-align:left;font-size:26px;opacity:.85;margin-top:8px}
</style></head><body>
<div class="row"><div class="logo">${emblem}</div><div><h1>تدرّب على القيد</h1><p class="ar">اختبار اللغة الإنكليزية للماجستير</p></div></div>
<p class="en">Master's admission English test · Qayd Practice</p>
<p class="facts">25 model tests · 65 questions · 75 minutes</p>
<div class="rule"></div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
writeFileSync(join(root, 'public/og-image.png'), await page.screenshot({ type: 'png' }));
await browser.close();
console.log('wrote public/og-image.png');
