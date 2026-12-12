import test from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, openApp, navTo, sleep } from './helpers.mjs';

/* نموذج التفاعل المعتمد (قرار سامر ١٢ ديسمبر):
   - مفيش ضغطة قصيرة بتفتح حاجة.
   - ضغطة مطوّلة (٤٦٠م.ث) على كلمة → تبويب البحث بالكلمة.
   - على علامة نهاية الآية → تبويب «الآية».
   - على مكان فاضي → تبويب البحث فاضي.
   - الحركة أكتر من ١٠px بتلغي الضغطة، والسحب الأفقي بيقلّب. */

const PAGE = 440;

async function openMushaf(browser, url, w, h) {
  const { page, errors } = await openApp(browser, url, { width: w, height: h, store: { 'sakina.mushaf.last': PAGE, 'sakina.mushaf.findhint.v1': true } });
  await navTo(page, 'quran');
  await page.waitForFunction("document.querySelectorAll('.sk-ms-ay').length > 5", { timeout: 30000 });
  await sleep(1200);
  return { page, errors };
}

const findOpen = (page) => page.evaluate(() => {
  const f = document.querySelector('.sk-ms-find');
  return !!f && f.style.display !== 'none';
});
const activeTab = (page) => page.evaluate(() => {
  const b = document.querySelector('.sk-ms-find-tab.is-on');
  return b ? b.getAttribute('data-find-tab') : null;
});
const barOpen = (page) => page.evaluate(() => !!document.querySelector('.sk-aybar'));

const pointOn = (page, kind) => page.evaluate((kind) => {
  const w = window.innerWidth;
  const inView = (r) => r.top > 120 && r.bottom < window.innerHeight - 120 && r.left > w * 0.2 && r.right < w * 0.8;
  if (kind === 'word') {
    /* الرسم مابقاش بيحفظ بيانات لكل كلمة (بند السرعة) — بنجيب أول عقدة كلمة
       جوّه آية ظاهرة من الشجرة نفسها */
    const GLYPH = /[\uFB50-\uFDFF\uFE70-\uFEFF]/;
    const ay = [...document.querySelectorAll('.sk-ms-ay')].find((a) => !a.__bad && GLYPH.test(a.textContent || '') && inView(a.getBoundingClientRect()));
    let tn = null;
    const wk = document.createTreeWalker(ay, NodeFilter.SHOW_TEXT, null);
    let n;
    while ((n = wk.nextNode())) { if (GLYPH.test(n.data || '')) { tn = n; break; } }
    const rr = document.createRange(); rr.selectNodeContents(tn);
    const b = rr.getBoundingClientRect();
    return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) };
  }
  if (kind === 'marker') {
    const m = [...document.querySelectorAll('.tj-end')].find((e) => inView(e.getBoundingClientRect()));
    const b = m.getBoundingClientRect();
    return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) };
  }
  /* مكان فاضي: تحت آخر سطر في الصفحة */
  const flow = document.querySelector('.sk-ms-flow').getBoundingClientRect();
  const last = [...document.querySelectorAll('.sk-ms-qcf-line')].pop().getBoundingClientRect();
  return { x: Math.round(flow.left + flow.width / 2), y: Math.round(Math.min(last.bottom + 30, window.innerHeight - 140)) };
}, kind);

async function hold(page, x, y, { drift = 0, ms = 700 } = {}) {
  await page.touchscreen.touchStart(x, y);
  if (drift) { await sleep(90); await page.touchscreen.touchMove(x + drift, y); }
  await sleep(ms);
  await page.touchscreen.touchEnd();
  await sleep(450);
}
async function tap(page, x, y) {
  await page.touchscreen.touchStart(x, y);
  await sleep(90);
  await page.touchscreen.touchEnd();
  await sleep(450);
}

for (const [w, h] of [[390, 844], [320, 720]]) {
  test(`ضغطة مطوّلة على كلمة على ${w} تفتح البحث بالكلمة`, async () => {
    const srv = await serve();
    const browser = await launch();
    try {
      const { page, errors } = await openMushaf(browser, srv.url, w, h);
      const { x, y } = await pointOn(page, 'word');
      await hold(page, x, y);
      assert.equal(await findOpen(page), true, 'لوحة البحث ما فتحتش');
      assert.equal(await activeTab(page), 'search', 'التبويب مش بحث وفهرس');
      const q = await page.evaluate(() => document.querySelector('.sk-ms-find input').value);
      assert.ok(q && q.length > 1, 'الكلمة ما دخلتش البحث');
      assert.equal(await barOpen(page), false, 'شريط الآية لسه بيفتح');
      assert.equal(errors.length, 0, 'خطأ كونسول: ' + errors.join(' | '));
      await page.close();
    } finally { await browser.close(); await srv.close(); }
  });

  test(`تبويب «الآية» على ${w} بيعرض أدوات الآية اللي اتضغطت`, async () => {
    const srv = await serve();
    const browser = await launch();
    try {
      const { page } = await openMushaf(browser, srv.url, w, h);
      const { x, y } = await pointOn(page, 'word');
      await hold(page, x, y);
      assert.equal(await findOpen(page), true, 'اللوحة ما فتحتش');
      /* من البحث لتبويب الآية: نفس الآية اللي تحت الإصبع */
      await page.evaluate(() => document.querySelector('.sk-ms-find-tab[data-find-tab="ayah"]').click());
      await sleep(300);
      assert.equal(await activeTab(page), 'ayah', 'التبويب ما اتحولش للآية');
      const rows = await page.evaluate(() => [...document.querySelectorAll('.sk-ms-find-list .sk-ms-find-item')].map((r) => r.textContent));
      assert.ok(rows.some((r) => /تفسير الآية/.test(r)), 'مفيش زرار تفسير في تبويب الآية');
      await page.close();
    } finally { await browser.close(); await srv.close(); }
  });
}

test('الضغطة القصيرة على الآية مابتفتحش أي حاجة', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openMushaf(browser, srv.url, 390, 844);
    const { x, y } = await pointOn(page, 'word');
    await tap(page, x, y);
    assert.equal(await barOpen(page), false, 'شريط الآية فتح بضغطة قصيرة');
    assert.equal(await findOpen(page), false, 'اللوحة فتحت بضغطة قصيرة');
    await page.close();
  } finally { await browser.close(); await srv.close(); }
});

test('الحركة أكتر من ١٠px بتلغي الضغطة والسحب بيقلّب', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openMushaf(browser, srv.url, 390, 844);
    const before = await page.evaluate(() => (document.querySelector('.sk-ms-ft-num') || {}).textContent);
    const { x, y } = await pointOn(page, 'word');
    await page.touchscreen.touchStart(x, y);
    for (let i = 1; i <= 5; i++) { await sleep(40); await page.touchscreen.touchMove(x - i * 16, y); }
    await page.touchscreen.touchEnd();
    await sleep(1200);
    const st = await page.evaluate(() => ({ open: document.querySelector('.sk-ms-find').style.display !== 'none', page: (document.querySelector('.sk-ms-ft-num') || {}).textContent }));
    assert.equal(st.open, false, 'السحب فتح البحث');
    assert.notEqual(st.page, before, 'السحب ما قلّبش الصفحة');
    await page.close();
  } finally { await browser.close(); await srv.close(); }
});

test('شيت التفسير من تبويب الآية على ٣٢٠×٧٢٠: «إغلاق» ظاهر بالكامل', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openMushaf(browser, srv.url, 320, 720);
    const { x, y } = await pointOn(page, 'word');
    await hold(page, x, y);
    await page.evaluate(() => document.querySelector('.sk-ms-find-tab[data-find-tab="ayah"]').click());
    await sleep(300);
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('.sk-ms-find-item')].find((r) => /تفسير الآية/.test(r.textContent));
      if (b) b.click();
    });
    await page.waitForFunction("!!document.querySelector('.sk-taf-sheet')", { timeout: 8000 });
    await sleep(500);
    const m = await page.evaluate(() => {
      const card = document.querySelector('.sk-taf-sheet').firstElementChild;
      const vh = window.innerHeight;
      const close = [...card.querySelectorAll('button')].map((b) => {
        const r = b.getBoundingClientRect();
        return { t: (b.textContent || '').trim(), top: Math.round(r.top), bottom: Math.round(r.bottom) };
      }).find((b) => b.t === 'إغلاق');
      return { vh, close, scrollable: card.scrollHeight > card.clientHeight + 1 };
    });
    assert.ok(m.close, 'زرار الإغلاق مش موجود');
    assert.ok(m.close.bottom <= m.vh - 16, `الإغلاق لازق في الحد السفلي: ${m.close.bottom} من ${m.vh}`);
    assert.equal(m.scrollable, false, 'الشيت محتاج سكرول على ٣٢٠');
    await page.close();
  } finally { await browser.close(); await srv.close(); }
});
