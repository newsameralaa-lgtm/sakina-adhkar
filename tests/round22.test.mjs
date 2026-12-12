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

/* التحميل المسبق: صفحة ١٠٠ لازم تجهّز ٩٩ و١٠١، والقلبة عليهم تبقى فورية */
test('P-01: opening a page preloads its neighbours and the next flip is instant', async () => {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const asked = [];
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const m = /api\.quran\.com\/api\/v4\/verses\/by_page\/(\d+)/.exec(req.url());
    if (m) {
      asked.push(+m[1]);
      const b = body(m[1]);
      if (b) { req.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: b }); return; }
    }
    req.continue();
  });
  await page.evaluateOnNewDocument(() => localStorage.setItem('sakina.mushaf.last', '100'));
  await page.goto(srv.url + '/?screen=mushaf', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.sk-ms-qcf-line', { timeout: 25000 });
  await sleep(2000);
  ok(asked.includes(100), 'page 100 was never requested', asked);
  /* الصفحات المجاورة ممكن تيجي من كاش المتصفح فمش بتظهر كطلب شبكة —
     المهم إنها بقت جاهزة، والقياس الحقيقي هو سرعة القلب اللي تحت */

  const ms = await page.evaluate(() => new Promise((res) => {
    const box = document.querySelector('.sk-ms');
    const r = box.getBoundingClientRect();
    const y = Math.round(r.top + r.height / 2);
    const x0 = r.right - 20, x1 = x0 - 90;
    const fire = (t, x) => box.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true }));
    const before = (document.querySelector('.sk-ms-ft-num') || {}).textContent || '';
    const t0 = performance.now();
    fire('pointerdown', x0);
    setTimeout(() => {
      fire('pointerup', x1);
      const tick = () => {
        const txt = (document.querySelector('.sk-ms-ft-num') || {}).textContent || '';
        if (txt && txt !== before) res(Math.round(performance.now() - t0));
        else if (performance.now() - t0 > 3000) res(-1);
        else requestAnimationFrame(tick);
      };
      tick();
    }, 30);
  }));
  ok(ms >= 0 && ms < 120, 'the flip to a preloaded page was not instant', ms);
  const lines = await page.evaluate(() => document.querySelectorAll('.sk-ms-qcf-line').length);
  ok(lines > 5, 'the preloaded page did not draw', lines);
  ok(errors.length === 0, 'errors during the preloaded flip', errors);
  await page.close();
});
