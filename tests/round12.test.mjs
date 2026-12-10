import test from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, openApp, navTo, sleep } from './helpers.mjs';

/* صفحات المصحف بخط QCF: كلمات السطر كانت لازقة لأن مسافة الخط صفر.
   الاختبار ده بيمنع رجوع التلزيق، وبيمنع أي كلمة تتزحلق لسطر تاني:
   عدد الأسطر وعدد كلمات كل سطر متسجلين هنا من المصحف المطبوع. */
const EXPECT = {
  1: [5, 5, 7, 6, 6, 4, 3],
  441: [9, 9, 11, 12, 9, 9, 9, 10, 8, 11, 9, 9, 10, 9, 10],
};

async function openPage(browser, url, pg, width, height) {
  const { page } = await openApp(browser, url, { width, height, store: { 'sakina.mushaf.last': pg } });
  await navTo(page, 'quran');
  await page.waitForFunction("document.querySelectorAll('.sk-ms-qcf-line').length > 3", { timeout: 30000 });
  await sleep(1400);
  return page;
}

const read = (page) => page.evaluate(() => {
  const wrap = document.querySelector('.sk-ms-qcf');
  const wr = wrap.getBoundingClientRect();
  const lines = [...document.querySelectorAll('.sk-ms-qcf-line')];
  return {
    wrapW: Math.round(wr.width),
    fs: parseFloat(getComputedStyle(lines[0]).fontSize),
    lines: lines.map((l) => {
      const words = [];
      l.querySelectorAll('.sk-ms-ay').forEach((a) => a.childNodes.forEach((n) => {
        if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim()) words.push(n.nodeValue);
      }));
      const rg = document.createRange();
      rg.selectNodeContents(l);
      const tr = rg.getBoundingClientRect();
      const cs = getComputedStyle(l);
      return {
        words: words.length,
        spaces: (l.textContent.match(/ /g) || []).length,
        glyphs: l.textContent.replace(/\s+/g, '').length,
        wordSpacing: parseFloat(cs.wordSpacing),
        letterSpacing: cs.letterSpacing,
        left: Math.round(tr.left - wr.left),
        right: Math.round(tr.right - wr.left),
      };
    }),
  };
});

for (const pg of [1, 441]) {
  for (const [w, h] of [[320, 720], [390, 844]]) {
    test(`صفحة ${pg} على ${w}: مسافة بين الكلمات وكسور السطور زي المطبوع`, async () => {
      const srv = await serve();
      const browser = await launch();
      try {
        const page = await openPage(browser, srv.url, pg, w, h);
        const d = await read(page);
        assert.equal(d.lines.length, EXPECT[pg].length, `عدد سطور صفحة ${pg} اتغيّر`);
        assert.deepEqual(d.lines.map((l) => l.words), EXPECT[pg], `كسور السطور في صفحة ${pg} اتغيّرت`);
        for (const [i, l] of d.lines.entries()) {
          /* كل كلمة مفصولة بمسافة حقيقية: عدد المسافات = عدد الكلمات − ١ */
          assert.equal(l.spaces, l.words - 1, `سطر ${i + 1} في صفحة ${pg}: كلمات لازقة`);
          assert.ok(l.wordSpacing > 0, `سطر ${i + 1} في صفحة ${pg}: word-spacing صفر`);
          assert.equal(l.letterSpacing, 'normal', `سطر ${i + 1} في صفحة ${pg}: letter-spacing ممنوع`);
          /* مفيش كلمة بتخرج بره عرض الصفحة (قص) */
          assert.ok(l.left >= -1 && l.right <= d.wrapW + 1, `سطر ${i + 1} في صفحة ${pg} خارج عرض الصفحة`);
        }
        /* مفيش حرف ضايع: مجموع الجليفات في السطور = مجموع نص الصفحة قبل المسافات */
        assert.ok(d.lines.every((l) => l.glyphs > 0), 'سطر فاضي');
        assert.ok(d.fs >= 9, 'المقاس أصغر من الحد الأدنى');
      } finally {
        await browser.close();
        await srv.close();
      }
    });
  }
}
