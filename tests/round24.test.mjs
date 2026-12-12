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

test('P-02: a cancelled neighbouring-page request does not leave a load-failure state', async () => {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const m = /api\.quran\.com\/api\/v4\/verses\/by_page\/(\d+)/.exec(req.url());
    if (m) {
      const b = body(+m[1]);
      if (b) { req.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: b }).catch(() => {}); return; }
    }
    req.continue().catch(() => {});
  });
  await page.evaluateOnNewDocument(() => {
    const NativeFontFace = window.FontFace;
    window.FontFace = class {
      constructor(family) { this.family = family; }
      load() { return Promise.resolve(this); }
    };
    try { Object.defineProperty(document.fonts, 'add', { configurable: true, value: () => {} }); } catch (e) {}
    const nativeFetch = window.fetch.bind(window);
    let aborted = false;
    window.__abortApiCalls = 0;
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : input.url;
      if (/api\.quran\.com\/api\/v4\/verses\/by_page\/101/.test(url)) {
        window.__abortApiCalls++;
        if (!aborted) {
          aborted = true;
          return Promise.reject(new DOMException('simulated cancelled preload', 'AbortError'));
        }
      }
      return nativeFetch(input, init);
    };
    localStorage.setItem('sakina.mushaf.last', '100');
  });
  await page.goto(srv.url + '/?screen=mushaf', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('sakina.mushaf.last') || '0') === 100, { timeout: 15000 });
  await page.waitForFunction(() => window.__abortApiCalls >= 1, { timeout: 15000 });
  await sleep(300);
  const before = await page.evaluate(() => document.querySelector('.sk-ms-ft-num')?.textContent || '');
  await page.evaluate(() => {
    const b = document.querySelector('.sk-ms'); const r = b.getBoundingClientRect();
    const y = Math.round(r.top + r.height / 2), x0 = r.left + r.width / 2;
    const fire = (type, x) => b.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true }));
    fire('pointerdown', x0); setTimeout(() => fire('pointerup', x0 + 90), 30);
  });
  await page.waitForFunction((old) => {
    const t = document.querySelector('.sk-ms-ft-num')?.textContent || '';
    return t && t !== old;
  }, { timeout: 15000 }, before);
  await page.waitForSelector('.sk-ms-qcf-line', { timeout: 25000 });
  await sleep(400);
  const state = await page.evaluate(() => ({
    page: document.querySelector('.sk-ms-ft-num')?.textContent || '',
    abortApiCalls: window.__abortApiCalls,
    fail: [...document.querySelectorAll('.skx-empty')].some((x) => /مش قادر أحمّل الصفحة/.test(x.textContent || '')),
    fallbackText: document.querySelectorAll('.sk-ms-text').length,
    qcfLines: document.querySelectorAll('.sk-ms-qcf-line').length,
  }));
  ok(state.abortApiCalls >= 2, 'the aborted current-page request was not retried', state);
  ok(!state.fail && (state.fallbackText > 0 || state.qcfLines > 0), 'the page did not draw after retry', state);
  ok(errors.length === 0, 'errors during the AbortError retry', errors);
  await page.close();
});
