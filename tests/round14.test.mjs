import test from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, openApp, navTo, sleep } from './helpers.mjs';

/* الضغطة المطوّلة على آية في صفحة المصحف لازم تفتح شيت التفسير،
   وده بإيماءة لمس حقيقية (touchStart/touchEnd) مع انحراف بسيط ٣px —
   الصباع بيتحرك دايمًا شوية، والكود القديم كان بيلغي المؤقّت على أي حركة
   فأي ضغطة حقيقية ما كانتش بتشتغل. الاختبار ده بيفشل على v40. */

const PAGE = 440;

async function openMushaf(browser, url, w, h) {
  const { page, errors } = await openApp(browser, url, { width: w, height: h, store: { 'sakina.mushaf.last': PAGE } });
  await navTo(page, 'quran');
  await page.waitForFunction("document.querySelectorAll('.sk-ms-ay').length > 5", { timeout: 30000 });
  await sleep(1200);
  return { page, errors };
}

/* نقطة جوّه آية ظاهرة في وسط الشاشة */
const pickPoint = (page) => page.evaluate(() => {
  const ays = [...document.querySelectorAll('.sk-ms-ay')];
  const vis = ays.filter((e) => {
    const r = e.getBoundingClientRect();
    return r.top > 140 && r.bottom < window.innerHeight - 140 && r.width > 30;
  });
  const el = vis[Math.floor(vis.length / 2)] || ays[0];
  const r = el.getBoundingClientRect();
  return { cx: Math.round(r.left + Math.min(r.width / 2, 30)), cy: Math.round(r.top + r.height / 2) };
});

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
  test(`ضغطة مطوّلة بانحراف ٣px على ${w} تفتح التفسير`, async () => {
    const srv = await serve();
    const browser = await launch();
    try {
      const { page, errors } = await openMushaf(browser, srv.url, w, h);
      const { cx, cy } = await pickPoint(page);
      await hold(page, cx, cy, { drift: 3 });
      assert.equal(await sheetOpen(page), true, 'الشيت ما فتحش بالضغطة المطوّلة');
      assert.equal(errors.length, 0, 'فيه خطأ كونسول: ' + errors.join(' | '));
      await page.close();
    } finally { await browser.close(); await srv.close(); }
  });
}

test('ضغطة مطوّلة من غير انحراف لسه بتفتح التفسير', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openMushaf(browser, srv.url, 390, 844);
    const { cx, cy } = await pickPoint(page);
    await hold(page, cx, cy, { drift: 0 });
    assert.equal(await sheetOpen(page), true, 'الشيت ما فتحش من غير انحراف');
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
