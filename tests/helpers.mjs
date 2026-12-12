import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

/** Serve the repo directory on an ephemeral port. Returns {url, close}. */
export function serve(dir = ROOT) {
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = path.join(dir, u);
    if (u === '/' || u.endsWith('/')) f = path.join(dir, 'index.html');
    /* زي الإنتاج: المسار النظيف /privacy بيخدم privacy.html من غير تحويل */
    if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
    fs.readFile(f, (err, buf) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, {
        'content-type': TYPES[path.extname(f)] || 'application/octet-stream',
        'cache-control': 'no-store',
        /* نفس رؤوس الإنتاج في _headers عشان الاختبار يمسك أي كسر من CSP */
        'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: https://verses.quran.foundation; connect-src 'self' https://api.quran.com https://verses.quran.foundation https://cdn.islamic.network https://everyayah.com https://cdn.mp3quran.net https://api.mp3quran.net; media-src 'self' blob: https://cdn.islamic.network https://everyayah.com https://cdn.mp3quran.net; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
        'x-content-type-options': 'nosniff',
      });
      res.end(buf);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    resolve({ url: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(r)) });
  }));
}

export async function launch() {
  return puppeteer.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  });
}

/** Open the app at a phone viewport, collecting console errors and page errors. */
export async function openApp(browser, baseUrl, { width = 390, height = 844, dpr = 2, path: p = '/', store = null } = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  if (store) {
    await page.evaluateOnNewDocument((kv) => {
      for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, JSON.stringify(v));
    }, store);
  }
  await page.goto(baseUrl + p, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction("document.querySelector('.sk-app') && document.querySelector('.sk-nav-item')", { timeout: 15000 });
  await sleep(600);
  return { page, errors };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Click the first element whose trimmed text equals `text` among common interactive nodes. */
export async function clickText(page, text, sel = 'button,[role=button],a,.sk-link,.sk-nav-item,.sk-chapter,.sk-card') {
  const ok = await page.evaluate((t, s) => {
    const norm = (v) => String(v || '').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').replace(/\s+/g, ' ').trim();
    const want = norm(t);
    const nodes = [...document.querySelectorAll(s)];
    const hit = nodes.find((x) => norm(x.textContent) === want) || nodes.find((x) => norm(x.textContent).startsWith(want));
    if (!hit) return false;
    hit.click();
    return true;
  }, text, sel);
  await sleep(500);
  return ok;
}

export async function navTo(page, id) {
  await page.evaluate((i) => { const n = document.querySelector(`.sk-nav-item[data-nav="${i}"]`); if (n) n.click(); }, id);
  await sleep(700);
}

export function ok(cond, msg, extra) {
  if (!cond) throw new Error(msg + (extra ? ' :: ' + JSON.stringify(extra) : ''));
}
