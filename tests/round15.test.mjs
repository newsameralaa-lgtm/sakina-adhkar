import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { serve, launch, openApp, navTo, sleep, ROOT } from './helpers.mjs';

/* من تعديلات ١٢ ديسمبر: شريط الآية اتشال، والضغطة المطوّلة على الآية بتفتح
   لوحة من تحت على تبويب «الآية»، والتفسير زرار جوّه التبويب — بنوصل للشيت
   من هناك بدل ما نفترض إن الضغطة نفسها بتفتحه */
async function tafsirFromBar(page) {
  await page.waitForFunction("(document.querySelector('.sk-ms-find') || {}).style && document.querySelector('.sk-ms-find').style.display !== 'none'", { timeout: 8000 });
  await page.evaluate(() => {
    const tab = [...document.querySelectorAll('.sk-ms-find-tabs button')].find((b) => /الآية/.test(b.textContent || ''));
    if (tab) tab.click();
  });
  await sleep(250);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.sk-ms-find-item')].find((x) => /تفسير الآية/.test(x.textContent || ''));
    if (b) b.click();
  });
  await page.waitForFunction("!!document.querySelector('.sk-taf-sheet')", { timeout: 8000 });
  await sleep(300);
}

/* دفتر التأملات: نص الآية لازم يترسم بخط المصحف، مش خط الواجهة.
   خط الواجهة مالوش علامات الوقف (ۖ ۗ ۘ ۙ ۚ) فكانت بتطلع مربعات على الأجهزة
   اللي ما عندهاش خط بديل فيه العلامات. الاختبار بيفشل على v41. */

const QURAN = JSON.parse(fs.readFileSync(path.join(ROOT, 'quran.json'), 'utf8')).surahs;
const ayahText = (s, a) => QURAN[s - 1].ayahs[a - 1];

const CASES = [
  { s: 2, a: 5, mark: '\u06d6' },   // ۖ
  { s: 2, a: 13, mark: '\u06d7' },  // ۗ
  { s: 2, a: 26, mark: '\u06d8' },  // ۘ
  { s: 2, a: 25, mark: '\u06d9' },  // ۙ
  { s: 39, a: 43, mark: '\u06da' }, // ۚ
];

test('دفتر التأملات: كل علامات الوقف بتترسم بخط المصحف والنص مطابق للمصدر', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const entries = CASES.map((c) => ({ s: c.s, n: QURAN[c.s - 1].name, a: c.a, t: ayahText(c.s, c.a), at: 1 }));
    const { page, errors } = await openApp(browser, srv.url, {
      width: 390, height: 844,
      store: { 'sakina.journal.v1': entries, 'sakina.mushaf.last': 463, 'sakina.mushaf.hint': true },
    });
    await navTo(page, 'quran');
    await page.waitForFunction("document.querySelectorAll('.sk-ms-ay').length > 3", { timeout: 30000 });
    await sleep(2500);
    /* فتح الدفتر من شيت التفسير */
    const opened = await page.evaluate(() => {
      const el = [...document.querySelectorAll('.sk-ms-ay')].find((e) => e.getAttribute('data-s') === '39' && e.getAttribute('data-a') === '43');
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const ev = (type, extra) => el.dispatchEvent(new PointerEvent(type, Object.assign({ bubbles: true, clientX: Math.max(r.left + 20, window.innerWidth * 0.3), clientY: r.top + r.height / 2, pointerId: 1 }, extra || {})));
      ev('pointerdown');
      return true;
    });
    assert.equal(opened, true, 'آية ٣٩:٤٣ مش موجودة على الصفحة');
    await sleep(700);
    await page.evaluate(() => {
      const el = [...document.querySelectorAll('.sk-ms-ay')].find((e) => e.getAttribute('data-s') === '39' && e.getAttribute('data-a') === '43');
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: Math.max(r.left + 20, window.innerWidth * 0.3), clientY: r.top + r.height / 2, pointerId: 1 }));
    });
    await sleep(500);
    await tafsirFromBar(page);
    const sheet = await page.evaluate(() => !!document.querySelector('.sk-taf-sheet'));
    assert.equal(sheet, true, 'شيت التفسير ما فتحش');
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('.sk-taf-sheet button')].find((x) => /^دفتر التأملات/.test((x.textContent || '').trim()));
      if (b) b.click();
    });
    await sleep(700);

    const res = await page.evaluate((cases) => {
      const rows = [...document.querySelectorAll('.sk-jr-x')];
      return {
        n: rows.length,
        rows: rows.map((r, i) => ({
          font: getComputedStyle(r).fontFamily,
          txt: r.textContent || '',
          w: Math.round(r.getBoundingClientRect().width),
          hasMark: (r.textContent || '').includes(cases[i].mark),
          cover: document.fonts.check('15px "Amiri Sakina"', cases[i].mark),
        })),
      };
    }, CASES);
    assert.equal(res.n, CASES.length, 'عدد سطور الدفتر مش متوقع');
    for (const [i, row] of res.rows.entries()) {
      const c = CASES[i];
      assert.match(row.font, /Amiri Sakina/, `خط السطر ${i + 1} مش خط المصحف: ${row.font}`);
      assert.equal(row.cover, true, `خط المصحف مالوش علامة ${c.mark}`);
      assert.equal(row.hasMark, true, `علامة ${c.mark} مش موجودة في النص المعروض`);
      assert.equal(row.txt, ayahText(c.s, c.a), `نص ${c.s}:${c.a} اتغيّر عن المصدر`);
      assert.ok(row.w > 100, 'عرض السطر صغير — يمكن النص مش بيترسم');
    }
    assert.equal(errors.length, 0, 'أخطاء كونسول: ' + errors.join(' | '));
    await page.close();
  } finally { await browser.close(); await srv.close(); }
});

test('حفظ آية من الشيت بلمسة حقيقية: الشيت يفضل مفتوح والنص يتحفظ سليم', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url, {
      width: 390, height: 844,
      store: { 'sakina.mushaf.last': 463, 'sakina.mushaf.hint': true },
    });
    await navTo(page, 'quran');
    await page.waitForFunction("document.querySelectorAll('.sk-ms-ay').length > 3", { timeout: 30000 });
    await sleep(2500);
    /* نقطة على آية في النص السفلي — نقطة رفع الصباع بتبقى فوق خلفية الشيت */
    const pt = await page.evaluate(() => {
      const ays = [...document.querySelectorAll('.sk-ms-ay')];
      const vis = ays.filter((e) => { const r = e.getBoundingClientRect(); return r.top > window.innerHeight * 0.5 && r.bottom < window.innerHeight - 60 && r.width > 30; });
      const el = vis[0] || ays[0];
      const r = el.getBoundingClientRect();
      return { cx: Math.round(Math.max(r.left + Math.min(r.width / 2, 25), window.innerWidth * 0.3)), cy: Math.round(r.top + r.height / 2) };
    });
    const t0 = Date.now();
    await page.touchscreen.touchStart(pt.cx, pt.cy);
    for (let i = 1; i <= 3; i++) { await sleep(60); await page.touchscreen.touchMove(pt.cx + i, pt.cy + (i % 2)); }
    await sleep(Math.max(0, 800 - (Date.now() - t0)));
    await page.touchscreen.touchEnd();
    await sleep(600);
    await tafsirFromBar(page);
    assert.equal(await page.evaluate(() => !!document.querySelector('.sk-taf-sheet')), true, 'الشيت اتقفل بعد رفع الصباع');

    const saved = await page.evaluate(() => {
      const btn = [...document.querySelectorAll('.sk-taf-sheet button')].find((x) => /حفظ في دفتر التأملات/.test(x.textContent || ''));
      if (!btn) return null;
      btn.click();
      const raw = localStorage.getItem('sakina.journal.v1');
      try { const a = JSON.parse(raw); return a && a[0] ? { s: a[0].s, a: a[0].a, t: a[0].t } : null; } catch (e) { return null; }
    });
    assert.ok(saved, 'مفيش آية اتحفظت');
    /* التطبيق بيزوّد وردة رقم الآية ﴿٤٤﴾ في آخر النص — بنشيلها ونقارن الأصل */
    const bare = String(saved.t || '').replace(/\s*\uFD3F[^\uFD3E]*\uFD3E\s*$/, '').trim();
    assert.equal(bare, ayahText(saved.s, saved.a), 'النص المحفوظ مش مطابق للمصدر');
    await page.close();
  } finally { await browser.close(); await srv.close(); }
});
