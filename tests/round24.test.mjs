import test from 'node:test';
import { serve, launch, sleep, ok } from './helpers.mjs';
import fs from 'node:fs';

let srv, browser;
test.before(async () => { srv = await serve(); browser = await launch(); });
test.after(async () => { await browser.close(); await srv.close(); });

const API = JSON.parse(fs.readFileSync(new URL('../tools/api-cache.json', import.meta.url), 'utf8'));
const body = (n) => {
  const vs = API[String(n)];
  if (!vs) return null;
  return JSON.stringify({ verses: vs.map((v) => ({ verse_key: v.k, juz_number: v.j, text_uthmani: v.t,
    words: v.w.map((w) => ({ position: w[0], code_v2: w[1], page_number: w[2], char_type_name: w[3] })) })) });
};

test('P-02: a fast flip through a cancelled prefetch retries instead of showing load failure', async () => {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  let delayed = false, page101Count = 0;
  let first101Resolve;
  const first101 = new Promise((resolve) => { first101Resolve = resolve; });
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const m = /api\.quran\.com\/api\/v4\/verses\/by_page\/(\d+)/.exec(req.url());
    if (m) {
      const n = +m[1];
      if (n === 101) {
        page101Count++;
        if (!delayed) {
          first101Resolve();
          delayed = true;
          setTimeout(() => {
            if (!req.isInterceptResolutionHandled()) {
              const b = body(n);
              if (b) req.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: b }).catch(() => {});
              else req.continue().catch(() => {});
            }
          }, 700);
          return;
        }
      }
      const b = body(n);
      if (b) { req.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: b }).catch(() => {}); return; }
    }
    req.continue().catch(() => {});
  });
  await page.evaluateOnNewDocument(() => localStorage.setItem('sakina.mushaf.last', '100'));
  await page.goto(srv.url + '/?screen=mushaf', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.sk-ms-qcf-line', { timeout: 25000 });
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('sakina.mushaf.last') || '0') === 100, { timeout: 5000 });
  await first101;
  const before = await page.evaluate(() => document.querySelector('.sk-ms-ft-num')?.textContent || '');
  await page.evaluate(() => {
    const b = document.querySelector('.sk-ms'); const r = b.getBoundingClientRect();
    const y = Math.round(r.top + r.height / 2), x0 = r.left + 20, x1 = x0 + 90;
    const fire = (type, x) => b.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true }));
    fire('pointerdown', x0); setTimeout(() => fire('pointerup', x1), 30);
  });
  await page.waitForFunction((old) => {
    const t = document.querySelector('.sk-ms-ft-num')?.textContent || '';
    return t && t !== old;
  }, { timeout: 8000 }, before);
  const state = await page.evaluate(() => ({
    page: document.querySelector('.sk-ms-ft-num')?.textContent || '',
    fail: [...document.querySelectorAll('.skx-empty')].some((x) => /مش قادر أحمّل الصفحة/.test(x.textContent || '')),
    lines: document.querySelectorAll('.sk-ms-qcf-line').length,
  }));
  ok(page101Count >= 2, 'cancelled preload did not trigger a new request', page101Count);
  ok(!state.fail && state.lines > 5, 'the page showed load failure instead of drawing', state);
  ok(errors.length === 0, 'errors during the cancelled-preload retry', errors);
  await page.close();
});
