import test from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, openApp, navTo, sleep } from './helpers.mjs';

/* الضغطة المطوّلة على كلمة بقت تفتح بحث بالكلمة (قرار سامر ١٢ ديسمبر)،
   وشريط الآية بيفتح بضغطة قصيرة. الاختبارات دي بتوصل لشيت التفسير عن طريق
   الضغطة القصيرة → شريط الآية → «تفسير الآية». نفس التأكيدات على الشيت،
   والطريق بس اللي اتغيّر. */

const findOpen = (page) => page.evaluate(() => {
  const f = document.querySelector('.sk-ms-find');
  return !!f && f.style.display !== 'none';
});

/* ضغطة قصيرة على آية: بتفتح شريط الآية */
async function tapAyah(page, x, y) {
  await page.touchscreen.touchStart(x, y);
  await sleep(90);
  await page.touchscreen.touchEnd();
  await sleep(500);
}

const PAGE = 440;

async function openMushaf(browser, url, w, h) {
  const { page, errors } = await openApp(browser, url, { width: w, height: h, store: { 'sakina.mushaf.last': PAGE } });
  await navTo(page, 'quran');
  await page.waitForFunction("document.querySelectorAll('.sk-ms-ay').length > 5", { timeout: 30000 });
  await sleep(1200);
  return { page, errors };
}

/* نقطة جوّه آية ظاهرة في نص الصفحة — الأطراف (١٥٪ يمين وشمال) للتقليب بس،
   فضغطة هناك بتقلّب الصفحة مش بتفتح شريط الآية */
const pickPoint = (page) => page.evaluate(() => {
  const ays = [...document.querySelectorAll('.sk-ms-ay')];
  const w = window.innerWidth;
  const vis = ays.filter((e) => {
    const r = e.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    return r.top > 140 && r.bottom < window.innerHeight - 140 && r.width > 30 && cx > w * 0.22 && cx < w * 0.78;
  });
  const el = vis[Math.floor(vis.length / 2)] || ays[0];
  const r = el.getBoundingClientRect();
  const cx = Math.min(Math.max(r.left + r.width / 2, w * 0.25), w * 0.75);
  return { cx: Math.round(cx), cy: Math.round(r.top + r.height / 2) };
});

const barOpen = (page) => page.evaluate(() => !!document.querySelector('.sk-aybar'));

/* التفسير بقى جوّه شريط الآية — بنضغط «تفسير الآية» وبنسيبه يحمّل الشيت */
async function tafsirFromBar(page) {
  await page.waitForFunction("!!document.querySelector('.sk-aybar')", { timeout: 8000 });
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.sk-aybar-btn')].find((x) => /تفسير الآية/.test(x.textContent));
    if (b) b.click();
  });
  await page.waitForFunction("!!document.querySelector('.sk-taf-sheet')", { timeout: 8000 });
  await sleep(400);
}

async function hold(page, x, y, { drift = 3, ms = 780 } = {}) {
  const t0 = Date.now();
  await page.touchscreen.touchStart(x, y);
  if (drift) {
    for (let i = 1; i <= 3; i++) {
      await sleep(60);
      await page.touchscreen.touchMove(x + i, y + (i % 2));
    }
  }
  await sleep(Math.max(0, ms - (Date.now() - t0)));
  await page.touchscreen.touchEnd();
  await sleep(500);
}

const sheetOpen = (page) => page.evaluate(() => !!document.querySelector('.sk-taf-sheet'));

for (const [w, h] of [[390, 844], [320, 720]]) {
  test(`ضغطة مطوّلة بانحراف ٣px على ${w} تفتح بحث الكلمة`, async () => {
    const srv = await serve();
    const browser = await launch();
    try {
      const { page, errors } = await openMushaf(browser, srv.url, w, h);
      const { cx, cy } = await pickPoint(page);
      await hold(page, cx, cy, { drift: 3 });
      assert.equal(await findOpen(page), true, 'لوحة البحث ما فتحتش بالضغطة المطوّلة');
      const q = await page.evaluate(() => document.querySelector('.sk-ms-find input').value);
      assert.ok(q.length > 1, 'الكلمة اللي تحت الإصبع ما دخلتش البحث');
      assert.equal(await barOpen(page), false, 'الضغطة المطوّلة فتحت شريط الآية كمان');
      assert.equal(errors.length, 0, 'فيه خطأ كونسول: ' + errors.join(' | '));
      await page.close();
    } finally { await browser.close(); await srv.close(); }
  });
}

test('ضغطة قصيرة على الآية لسه بتفتح شريط الآية والتفسير', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openMushaf(browser, srv.url, 390, 844);
    const { cx, cy } = await pickPoint(page);
    await tapAyah(page, cx, cy);
    assert.equal(await barOpen(page), true, 'شريط الآية ما فتحش بالضغطة القصيرة');
    assert.equal(await findOpen(page), false, 'الضغطة القصيرة فتحت البحث');
    await tafsirFromBar(page);
    assert.equal(await sheetOpen(page), true, 'شيت التفسير ما فتحش من شريط الآية');
    await page.close();
  } finally { await browser.close(); await srv.close(); }
});

test('لمسة سريعة بانحراف ٣px ما بتفتحش التفسير', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openMushaf(browser, srv.url, 390, 844);
    const { cx, cy } = await pickPoint(page);
    await hold(page, cx, cy, { drift: 3, ms: 140 });
    assert.equal(await sheetOpen(page), false, 'اللمسة السريعة فتحت التفسير');
    assert.equal(await barOpen(page), true, 'اللمسة السريعة ما فتحتش شريط الآية');
    await page.close();
  } finally { await browser.close(); await srv.close(); }
});

test('السحب الأفقي لسه بيقلّب الصفحة', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openMushaf(browser, srv.url, 390, 844);
    const before = await page.evaluate(() => {
      const t = document.querySelector('.sk-ms-qcf-band') || document.querySelector('.sk-ms-band');
      return t ? (t.textContent || '').trim() : '';
    });
    const { cx, cy } = await pickPoint(page);
    await page.touchscreen.touchStart(cx, cy);
    for (let i = 1; i <= 5; i++) { await sleep(40); await page.touchscreen.touchMove(cx - i * 14, cy); }
    await page.touchscreen.touchEnd();
    await sleep(1500);
    const after = await page.evaluate(() => {
      const t = document.querySelector('.sk-ms-qcf-band') || document.querySelector('.sk-ms-band');
      return t ? (t.textContent || '').trim() : '';
    });
    const pg = await page.evaluate(() => document.querySelectorAll('.sk-ms-ay').length);
    assert.ok(pg > 0, 'الصفحة فضيت بعد السحب');
    assert.notEqual(after, before, 'السحب ما قلّبش الصفحة');
    await page.close();
  } finally { await browser.close(); await srv.close(); }
});

test('شيت «فهم الآية» على ٣٢٠×٧٢٠: «إغلاق» ظاهر بالكامل وصفوف الأزرار متساوية', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openMushaf(browser, srv.url, 320, 720);
    const { cx, cy } = await pickPoint(page);
    await tapAyah(page, cx, cy);
    assert.equal(await barOpen(page), true, 'شريط الآية ما فتحش على ٣٢٠');
    await tafsirFromBar(page);
    assert.equal(await sheetOpen(page), true, 'الشيت ما فتحش');
    const m = await page.evaluate(() => {
      const card = document.querySelector('.sk-taf-sheet').firstElementChild;
      const vh = window.innerHeight;
      const btns = [...card.querySelectorAll('button')].map((b) => {
        const r = b.getBoundingClientRect();
        return { t: (b.textContent || '').trim(), top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) };
      });
      const close = btns.find((b) => b.t === 'إغلاق');
      return { vh, btns, close, cardScrollable: card.scrollHeight > card.clientHeight + 1 };
    });
    assert.ok(m.close, 'زرار الإغلاق مش موجود');
    assert.ok(m.close.bottom <= m.vh - 16, `زرار الإغلاق لازق في الحد السفلي: bottom ${m.close.bottom} من ${m.vh}`);
    assert.ok(m.close.top >= 0, 'زرار الإغلاق فوق الشاشة');
    assert.equal(m.cardScrollable, false, 'الشيت محتاج سكرول على ٣٢٠');
    /* الصفوف: كل زرارين في صف واحد لازم يكونوا بنفس الارتفاع */
    const byRow = {};
    for (const b of m.btns) { (byRow[b.top] = byRow[b.top] || []).push(b.h); }
    for (const [top, hs] of Object.entries(byRow)) {
      assert.equal(new Set(hs).size, 1, `صف عند ${top} مش متساوي: ${hs.join(',')}`);
    }
    await page.close();
  } finally { await browser.close(); await srv.close(); }
});
