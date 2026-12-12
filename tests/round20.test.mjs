import test from 'node:test';
import { serve, launch, openApp, navTo, sleep, ok } from './helpers.mjs';

let srv, browser;
test.before(async () => { srv = await serve(); browser = await launch(); });
test.after(async () => { await browser.close(); await srv.close(); });

const CACHE = (await import('node:fs')).readFileSync(new URL('../tools/api-cache.json', import.meta.url), 'utf8');
const API = JSON.parse(CACHE);
function apiBody(n) {
  const vs = API[String(n)];
  if (!vs) return null;
  return JSON.stringify({ verses: vs.map((v) => ({ verse_key: v.k, juz_number: v.j, text_uthmani: v.t,
    words: v.w.map((w) => ({ position: w[0], code_v2: w[1], page_number: w[2], char_type_name: w[3] })) })) });
}

/* بيحسب طلبات api.quran.com عشان نتأكد إن البحث مش بيسأل الشبكة لكل حرف */
async function openMushaf({ width = 390, intercept = true } = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  let apiCalls = 0;
  if (intercept) {
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const m = /api\.quran\.com\/api\/v4\/verses\/by_page\/(\d+)/.exec(req.url());
      if (m) {
        apiCalls++;
        const body = apiBody(m[1]);
        if (body) { req.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body }); return; }
      }
      req.continue();
    });
  }
  await page.goto(srv.url + '/?screen=mushaf', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.sk-ms-tool.is-find', { timeout: 25000 });
  await sleep(900);
  return { page, errors, calls: () => apiCalls };
}

const setInput = (page, sel, value) => page.evaluate((s, v) => {
  const i = document.querySelector(s);
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  set.call(i, v);
  i.dispatchEvent(new Event('input', { bubbles: true }));
}, sel, value);

const pageNo = (page) => page.evaluate(() => (document.querySelector('.sk-ms-ft-num') || {}).textContent || '');

test('S-01: the search button is always visible in the mushaf and opens on the page tab', async () => {
  const { page, errors } = await openMushaf();
  /* مش جوه شريط الأدوات اللي بيختفي: الزر في شريط أسفل الصفحة وظاهر دايماً */
  const where = await page.evaluate(() => {
    const b = document.querySelector('.sk-ms-tool.is-find');
    return { inBar: !!b.closest('.sk-ms-bar'), visible: b.getBoundingClientRect().width > 0 };
  });
  ok(where.visible, 'the search button is not visible', where);
  ok(!where.inBar, 'the search button sits in the auto-hiding toolbar', where);
  await page.evaluate(() => document.querySelector('.sk-ms-tool.is-find').click());
  await sleep(250);
  const st = await page.evaluate(() => ({
    open: document.querySelector('.sk-ms-find').style.display !== 'none',
    active: (document.querySelector('.sk-ms-find-tab.is-on') || {}).getAttribute('data-find-tab'),
    tabs: [...document.querySelectorAll('.sk-ms-find-tab')].map((b) => b.getAttribute('data-find-tab')),
  }));
  ok(st.open, 'the sheet did not open');
  ok(st.active === 'page', 'the sheet did not open on the page tab', st);
  ok(st.tabs.join(',') === 'page,surah,text', 'the three tabs are not there', st);

  /* انتقال برقم الصفحة */
  await setInput(page, '[data-find-pane="page"] input', '٣٠٠');
  await page.evaluate(() => document.querySelector('[data-find-pane="page"] .sk-primary').click());
  await sleep(1200);
  ok((await pageNo(page)).includes('٣٠٠'), 'the page jump did not land on ٣٠٠', await pageNo(page));
  ok(await page.evaluate(() => document.querySelector('.sk-ms-find').style.display === 'none'), 'the sheet stayed open after jumping');
  ok(errors.length === 0, 'errors while using the search sheet', errors);
  await page.close();
});

test('S-02: a surah name jumps to the first mushaf page of that surah', async () => {
  const { page } = await openMushaf({ width: 320 });
  await page.evaluate(() => document.querySelector('.sk-ms-tool.is-find').click());
  await sleep(200);
  await page.evaluate(() => document.querySelector('.sk-ms-find-tab[data-find-tab="surah"]').click());
  await setInput(page, '[data-find-pane="surah"] input', 'الكهف');
  await sleep(300);
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-find-pane="surah"] .sk-ms-find-item')].map((r) => r.textContent));
  ok(rows.length === 1 && rows[0].includes('الكهف'), 'the surah filter did not narrow to الكهف', rows);
  await page.evaluate(() => document.querySelector('[data-find-pane="surah"] .sk-ms-find-item').click());
  await sleep(1200);
  ok((await pageNo(page)).includes('٢٩٣'), 'الكهف did not open on page ٢٩٣', await pageNo(page));
  await page.close();
});

test('S-03: ayah text search is local, offline-safe and lands on the ayah page', async () => {
  const { page, errors, calls } = await openMushaf();
  await page.evaluate(() => document.querySelector('.sk-ms-tool.is-find').click());
  await sleep(200);
  await page.evaluate(() => document.querySelector('.sk-ms-find-tab[data-find-tab="text"]').click());
  const before = calls();
  await setInput(page, '[data-find-pane="text"] input', 'الكهف');
  await sleep(700);
  const hits = await page.evaluate(() => [...document.querySelectorAll('[data-find-pane="text"] .sk-ms-find-item')]
    .map((r) => ({ meta: (r.querySelector('.sk-ms-find-meta') || {}).textContent || '', text: (r.querySelector('.sk-ms-find-text') || {}).textContent || '' })));
  ok(hits.length > 0, 'the ayah text search returned nothing', hits.length);
  ok(/صفحة\s/.test(hits[0].meta), 'the result row has no page number', hits[0]);
  ok(hits[0].text.trim().length > 0, 'the result row has no ayah text', hits[0]);
  ok(calls() === before, 'typing in the ayah search hit the network', { before, after: calls() });
  /* أول نتيجة الكهف ٩ على صفحة ٢٩٤ */
  const want = hits[0].meta;
  await page.evaluate(() => document.querySelector('[data-find-pane="text"] .sk-ms-find-item').click());
  await sleep(1400);
  const m = /صفحة\s+([٠-٩]+)/.exec(want);
  const got = await pageNo(page);
  ok(m && got === m[1], 'the result did not land on its page', { want, got });
  ok(errors.length === 0, 'errors while searching the ayah text', errors);
  await page.close();
});
