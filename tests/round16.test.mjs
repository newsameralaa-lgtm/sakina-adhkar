import test from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, openApp, navTo, clickText, sleep } from './helpers.mjs';

/* من دفعة تفاعل المصحف: الضغطة على آية بتفتح شريط الآية، والتفسير زرار جوّه
   الشريط — بنوصل للشيت من هناك بدل ما نفترض إن الضغطة نفسها بتفتحه */
async function tafsirFromBar(page) {
  await page.waitForFunction("!!document.querySelector('.sk-aybar')", { timeout: 8000 });
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.sk-aybar-btn')].find((x) => /تفسير الآية/.test(x.textContent));
    if (b) b.click();
  });
  await page.waitForFunction("!!document.querySelector('.sk-taf-sheet')", { timeout: 8000 });
  await sleep(300);
}

/* التخنين (٠٫٣px stroke) على سطور صفحة المصحف بس.
   خط جليفات الصفحة مالوش وزن bold، فالتخنين هو الطريقة الوحيدة اللي بتخن
   من غير ما تحرّك الجريد. الاختبار بيتأكد إنه مطبّق على السطور، ومش واصل
   للأذكار ولا التفسير ولا دفتر التأملات ولا الواجهة. */

const strokeW = `(el) => el ? getComputedStyle(el).webkitTextStrokeWidth : 'missing'`;

test('سطور صفحة المصحف متخنّة ٠٫٣px والجريد ما اتغيّرش', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page, errors } = await openApp(browser, srv.url, {
      width: 390, height: 844,
      store: { 'sakina.mushaf.last': 440, 'sakina.mushaf.hint': true },
    });
    await navTo(page, 'quran');
    await page.waitForFunction("document.querySelectorAll('.sk-ms-qcf-line').length > 3", { timeout: 30000 });
    await sleep(3000);
    const d = await page.evaluate(() => {
      const lines = [...document.querySelectorAll('.sk-ms-qcf-line')];
      const wrap = document.querySelector('.sk-ms-qcf').getBoundingClientRect();
      const cs = getComputedStyle(lines[0]);
      return {
        stroke: cs.webkitTextStrokeWidth,
        strokeColor: cs.webkitTextStrokeColor,
        n: lines.length,
        fs: parseFloat(cs.fontSize),
        tops: lines.map((l) => Math.round(l.getBoundingClientRect().top - wrap.top)).join(','),
      };
    });
    assert.equal(d.stroke, '0.3px', 'التخنين مش مطبّق على سطور المصحف');
    assert.equal(d.n, 13, 'عدد السطور اتغيّر');
    assert.equal(d.fs, 20.3, 'مقاس الخط اتغيّر');
    assert.equal(d.tops, '0,51,102,254,305,356,406,457,508,559,610,660,711', 'بدايات السطور اتغيّرت');
    assert.deepEqual(errors.slice(0, 1), [], 'في خطأ كونسول');
    await page.close();
  } finally { await browser.close(); await srv.close(); }
});

test('التخنين مش واصل للأذكار ولا التفسير ولا دفتر التأملات', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url, {
      width: 390, height: 844,
      store: { 'sakina.journal.v1': [{ s: 39, n: 'الزمر', a: 43, t: 'أَمَّنْ هُوَ', at: 1 }], 'sakina.mushaf.last': 463, 'sakina.mushaf.hint': true },
    });
    /* الأذكار: ندخل الورد من زرار «ابدأ الورد» زي المستخدم */
    const started = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => /ابدأ الورد/.test((x.textContent || '').trim()));
      if (!b) return false;
      b.click();
      return true;
    });
    assert.equal(started, true, 'زرار «ابدأ الورد» مش موجود');
    await page.waitForFunction("document.querySelector('.sk-dhikr')", { timeout: 15000 });
    await sleep(400);
    const dhikr = await page.evaluate(() => {
      const el = document.querySelector('.sk-dhikr');
      return el ? getComputedStyle(el).webkitTextStrokeWidth : 'missing';
    });
    assert.equal(dhikr, '0px', 'التخنين وصل لكلام الأذكار');
    /* التفسير ودفتر التأملات */
    await navTo(page, 'quran');
    await page.waitForFunction("document.querySelectorAll('.sk-ms-ay').length > 3", { timeout: 30000 });
    await sleep(2000);
    await page.evaluate(() => {
      const el = [...document.querySelectorAll('.sk-ms-ay')].find((e) => e.getAttribute('data-s') === '39' && e.getAttribute('data-a') === '43');
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: Math.max(r.left + 20, window.innerWidth * 0.3), clientY: r.top + r.height / 2, pointerId: 1 }));
    });
    await sleep(900);
    /* الضغط المطوّل بقى يفتح لوحة المصحف: تبويب «الآية» فيه «تفسير الآية» */
    await page.evaluate(() => { const t = document.querySelector('.sk-ms-find-tab[data-find-tab="ayah"]'); if (t) t.click(); });
    await sleep(300);
    await page.evaluate(() => { const b = [...document.querySelectorAll('.sk-ms-find-item')].find((r) => /تفسير الآية/.test(r.textContent)); if (b) b.click(); });
    await page.waitForFunction("!!document.querySelector('.sk-taf-sheet')", { timeout: 8000 });
    await sleep(400);
    const taf = await page.evaluate(() => {
      const row = document.querySelector('.sk-taf-row') || document.querySelector('.sk-taf-sheet p');
      return row ? getComputedStyle(row).webkitTextStrokeWidth : 'missing';
    });
    assert.equal(taf, '0px', 'التخنين وصل لنص التفسير');
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('.sk-taf-sheet button')].find((x) => /^دفتر التأملات/.test((x.textContent || '').trim()));
      if (btn) btn.click();
    });
    await sleep(700);
    const jr = await page.evaluate(() => {
      const el = document.querySelector('.sk-jr-x');
      return el ? getComputedStyle(el).webkitTextStrokeWidth : 'missing';
    });
    assert.equal(jr, '0px', 'التخنين وصل لدفتر التأملات');
    await page.close();
  } finally { await browser.close(); await srv.close(); }
});
