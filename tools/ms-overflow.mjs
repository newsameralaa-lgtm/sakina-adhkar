#!/usr/bin/env node
/* فحص القص البصري لصفحات المصحف.
   لكل سطر في .sk-ms-qcf-line بناخد Range على محتواه (بعد scaleX) وبنقارن
   مستطيله المحيط بحدود .sk-ms-flow. السطر بيتحسب مقصوص لو عدّى أي طرف
   بأكتر من 1.5px. الافتراضي: 604 صفحة × عرضين (390 و320).
   الاستخدام:
     node tools/ms-overflow.mjs                 # كل المصحف، 390 و320
     node tools/ms-overflow.mjs --from 580 --to 595 --widths 390
     node tools/ms-overflow.mjs --pages 122,144,588 --widths 390,320
   ردّ الفشل: exit 1 لو فيه أي سطر مقصوص. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const puppeteer = createRequire(path.join(ROOT, 'tests', 'package.json'))('puppeteer-core');
const CACHE = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'api-cache.json'), 'utf8'));
const TOL = 1.5;

function arg(name, dflt) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}
const widths = arg('widths', '390,320').split(',').map(Number);
const pagesArg = arg('pages', '');
const from = +arg('from', 1), to = +arg('to', 604);
const tabs = +arg('tabs', 3);
const pages = pagesArg ? pagesArg.split(',').map(Number) : Array.from({ length: to - from + 1 }, (_, i) => from + i);

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
function serve() {
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = path.join(ROOT, u);
    if (u === '/' || u.endsWith('/')) f = path.join(ROOT, 'index.html');
    if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
    fs.readFile(f, (err, buf) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store',
        'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: https://verses.quran.foundation; connect-src 'self' https://api.quran.com https://verses.quran.foundation; worker-src 'self'",
        'x-content-type-options': 'nosniff' });
      res.end(buf);
    });
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ url: 'http://127.0.0.1:' + server.address().port, close: () => new Promise((d) => server.close(d)) })));
}
function apiBody(n) {
  const vs = CACHE[String(n)];
  if (!vs) return null;
  return JSON.stringify({ verses: vs.map((v) => ({ verse_key: v.k, juz_number: v.j, text_uthmani: v.t,
    words: v.w.map((w) => ({ position: w[0], code_v2: w[1], page_number: w[2], char_type_name: w[3] })) })) });
}

const { url: BASE, close } = await serve();
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--font-render-hinting=none'] });
async function openTabs(W) {
  const list = [];
  for (let i = 0; i < tabs; i++) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: W, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.setRequestInterception(true);
  p.on('request', (req) => {
    const m = /api\.quran\.com\/api\/v4\/verses\/by_page\/(\d+)/.exec(req.url());
    if (m) {
      const body = apiBody(m[1]);
      if (body) { req.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body }); return; }
    }
    req.continue();
  });
  await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await p.evaluate(() => { localStorage.setItem('sakina.install.hide.v1', '1'); });
  list.push(p);
  }
  return list;
}

async function scanPage(p, pg) {
  await p.evaluate((n) => localStorage.setItem('sakina.mushaf.last', String(n)), pg);
  await p.goto(BASE + '/?screen=mushaf', { waitUntil: 'domcontentloaded' });
  try { await p.waitForSelector('.sk-ms-qcf-line', { timeout: 20000 }); } catch (e) { return { pg, fail: 'no-lines' }; }
  await new Promise((r) => setTimeout(r, 500));
  return p.evaluate((pg) => {
    const flow = document.querySelector('.sk-ms-flow');
    if (!flow) return { pg, fail: 'no-flow' };
    const fr = flow.getBoundingClientRect();
    const clipped = [];
    document.querySelectorAll('.sk-ms-qcf-line').forEach((ln, i) => {
      const r = document.createRange(); r.selectNodeContents(ln);
      const rs = [...r.getClientRects()].filter((x) => x.width > 0 || x.height > 0);
      if (!rs.length) return;
      const left = Math.min(...rs.map((x) => x.left)), right = Math.max(...rs.map((x) => x.right));
      const overL = fr.left - left, overR = right - fr.right;
      if (overL > 1.5 || overR > 1.5) clipped.push({ line: i, overL: +overL.toFixed(1), overR: +overR.toFixed(1) });
    });
    const lastAy = [...document.querySelectorAll('.sk-ms-qcf-line span[data-a]')].pop();
    let lastOut = null;
    if (lastAy) { const lr = lastAy.getBoundingClientRect(); if (lr.left < fr.left - 1.5 || lr.right > fr.right + 1.5) lastOut = { l: +(lr.left - fr.left).toFixed(1), r: +(lr.right - fr.right).toFixed(1) }; }
    return { pg, clipped, lastOut };
  }, pg);
}

const report = [];
const t0 = Date.now();
for (const W of widths) {
  const tabsList = await openTabs(W);
  const queue = pages.slice();
  const results = {};
  await Promise.all(tabsList.map(async (p) => { while (queue.length) { const pg = queue.shift(); try { results[pg] = await scanPage(p, pg); } catch (e) { results[pg] = { pg, fail: String(e).slice(0, 80) }; } } }));
  for (const pg of pages) {
    const r = results[pg] || { pg, fail: 'missing' };
    if (r.fail) report.push({ width: W, page: pg, fail: r.fail });
    else if (r.clipped.length || r.lastOut) report.push({ width: W, page: pg, lines: r.clipped.length, detail: r.clipped, lastOut: r.lastOut });
  }
  process.stderr.write(`[${W}] scanned ${pages.length} pages\n`);
  for (const p of tabsList) { try { await p.close(); } catch (e) {} }
}
await browser.close(); await close();
const secs = ((Date.now() - t0) / 1000).toFixed(1);
console.log(JSON.stringify({ widths, pages: pages.length, totalRenders: pages.length * widths.length, seconds: +secs, problems: report.length, report }, null, 1));
process.exit(report.length ? 1 : 0);
