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

async function openMushaf(width = 390, store = null) {
  const page = await browser.newPage();
  await page.setViewport({ width, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const m = /api\.quran\.com\/api\/v4\/verses\/by_page\/(\d+)/.exec(req.url());
    if (m) { const b = body(m[1]); if (b) { req.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: b }); return; } }
    req.continue();
  });
  if (store) await page.evaluateOnNewDocument((kv) => { for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, JSON.stringify(v)); }, store);
  await page.goto(srv.url + '/?screen=mushaf', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.sk-ms-qcf-line', { timeout: 25000 });
  await sleep(1200);
  return { page, errors };
}

/* ضغطة مطوّلة على نص الصفحة (٦٠٠م.ث، من غير حركة) */
const press = (page, { ms = 600, dx = 0, dy = 0 } = {}) => page.evaluate((ms, dx, dy) => new Promise((res) => {
  const box = document.querySelector('.sk-ms');
  const r = box.getBoundingClientRect();
  const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
  const fire = (t, px, py) => box.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: px, clientY: py, pointerId: 1, pointerType: 'touch', isPrimary: true }));
  fire('pointerdown', x, y);
  if (dx || dy) setTimeout(() => { fire('pointermove', x + dx, y + dy); }, 120);
  setTimeout(() => { fire('pointerup', x + dx, y + dy); res(); }, ms);
}), ms, dx, dy);

const sheetOpen = (page) => page.evaluate(() => {
  const f = document.querySelector('.sk-ms-find');
  return !!f && f.style.display !== 'none';
});
const type = (page, v) => page.evaluate((v) => {
  const i = document.querySelector('.sk-ms-find input');
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  set.call(i, v);
  i.dispatchEvent(new Event('input', { bubbles: true }));
}, v);
const rows = (page) => page.evaluate(() => [...document.querySelectorAll('.sk-ms-find-item')].map((r) => r.textContent));

test('S-01: no search button on the page; a long press opens a compact sheet', async () => {
  const { page, errors } = await openMushaf(390, { 'sakina.mushaf.findhint.v1': true });
  ok(await page.evaluate(() => document.querySelectorAll('.sk-ms-tool.is-find, .sk-ms-bar .sk-chip').length) >= 0, 'x');
  ok(await page.evaluate(() => !document.querySelector('.sk-ms-tool.is-find')), 'a search button is still drawn on the page');
  ok(!(await sheetOpen(page)), 'the sheet is open before any gesture');
  await press(page);
  await sleep(400);
  ok(await sheetOpen(page), 'a long press did not open the search sheet');
  const box = await page.evaluate(() => {
    const c = document.querySelector('.sk-ms-find-card').getBoundingClientRect();
    return { h: Math.round(c.height), vh: innerHeight };
  });
  ok(box.h < box.vh * 0.5, 'the sheet covers half the screen or more', box);
  ok(errors.length === 0, 'errors while opening the sheet', errors);
  await page.close();
});

test('S-02: a long press that moves more than 10px is a flip, not a search', async () => {
  const { page } = await openMushaf(390, { 'sakina.mushaf.findhint.v1': true });
  const before = await page.evaluate(() => (document.querySelector('.sk-ms-ft-num') || {}).textContent);
  await press(page, { ms: 600, dx: 70 });
  await sleep(600);
  const st = await page.evaluate(() => ({ open: document.querySelector('.sk-ms-find').style.display !== 'none', page: (document.querySelector('.sk-ms-ft-num') || {}).textContent }));
  ok(!st.open, 'a moving press opened the search sheet', st);
  ok(st.page !== before, 'a horizontal drag no longer flips the page', { before, st });
  await page.close();
});

test('S-03: word, ayah number and surah name all find the right place, and the ayah is marked', async () => {
  const { page, errors } = await openMushaf(320, { 'sakina.mushaf.findhint.v1': true });
  await press(page);
  await sleep(300);
  /* رقم آية */
  await type(page, '٢:٢٥٥');
  await sleep(500);
  let r = await rows(page);
  ok(r.length === 1 && /البقرة/.test(r[0]) && /٢٥٥/.test(r[0]) && /صفحة ٤٢/.test(r[0]), '٢:٢٥٥ did not resolve to البقرة ٢٥٥ صفحة ٤٢', r);
  /* اسم سورة + رقم */
  await type(page, 'البقرة ٢٥٥');
  await sleep(500);
  r = await rows(page);
  ok(r.length === 1 && /٢٥٥/.test(r[0]), '"البقرة ٢٥٥" did not resolve', r);
  /* كلمة: التشكيل والهمزات ما تفرقش */
  await type(page, 'الكهف');
  await sleep(500);
  r = await rows(page);
  ok(r.length === 1 && /صفحة ٢٩٣/.test(r[0]), 'the surah name did not resolve to صفحة ٢٩٣', r);
  /* آية بكلمة مع تشكيل */
  await type(page, 'ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ');
  await sleep(600);
  r = await rows(page);
  ok(r.length > 0, 'a word with diacritics found nothing', r.length);
  /* ارجع لرقم آية وأدوس النتيجة */
  await type(page, '٢:٢٥٥');
  await sleep(500);
  await page.evaluate(() => document.querySelector('.sk-ms-find-item').click());
  await sleep(1500);
  const st = await page.evaluate(() => ({
    page: (document.querySelector('.sk-ms-ft-num') || {}).textContent,
    found: document.querySelectorAll('.sk-ms-ay.is-found').length,
    open: document.querySelector('.sk-ms-find').style.display !== 'none',
  }));
  ok(st.page === '٤٢', 'the result did not open صفحة ٤٢', st);
  ok(st.found === 1, 'the ayah was not marked after the jump', st);
  ok(!st.open, 'the sheet stayed open after jumping', st);
  /* آخر بحث بيتحفظ ويرجع */
  await press(page);
  await sleep(300);
  const last = await page.evaluate(() => document.querySelector('.sk-ms-find input').value);
  ok(last === '٢:٢٥٥', 'the last search was not restored', last);
  ok(errors.length === 0, 'errors during the search flow', errors);
  await page.close();
});

test('S-05: a long press on a word searches for that word', async () => {
  const { page, errors } = await openMushaf(390, { 'sakina.mushaf.findhint.v1': true });
  /* بنلمس كلمة في نص الصفحة ونستنى الضغطة المطوّلة */
  const word = await page.evaluate(() => new Promise((res) => {
    const ay = [...document.querySelectorAll('.sk-ms-ay')].find((x) => (x.textContent || '').trim().length > 8);
    const r = ay.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
    const fire = (t) => document.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true }));
    const before = ay.textContent;
    fire('pointerdown');
    setTimeout(() => {
      fire('pointerup');
      setTimeout(() => res({ before, after: ay.textContent, marked: !!ay.querySelector('.sk-ms-word-hit') }), 300);
    }, 600);
  }));
  await sleep(300);
  const st = await page.evaluate(() => ({
    open: document.querySelector('.sk-ms-find').style.display !== 'none',
    q: document.querySelector('.sk-ms-find input').value,
    rows: document.querySelectorAll('.sk-ms-find-item').length,
  }));
  ok(st.open, 'the word long press did not open the search sheet', st);
  ok(st.q.length > 1, 'the search box is empty after a word long press', st);
  ok(!/[\u064B-\u065F\u0670]/.test(st.q), 'the searched word still carries diacritics', st.q);
  ok(st.rows > 0, 'the word search returned nothing', st);
  ok(errors.length === 0, 'errors during the word search', errors);
  await page.close();
});
