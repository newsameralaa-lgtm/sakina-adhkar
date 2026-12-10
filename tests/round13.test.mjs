import test from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, openApp, navTo, sleep } from './helpers.mjs';

/* البسملة في صفحة المصحف:
   - بخط صفحة QCF (skqcf1) بأكواد جليفات مكتوبة في الكود، مش نص عادي ومش طلب شبكة.
   - متوسّطة على محور الورقة، مش على محور الكتلة النصية.
   - ما بتلمسش فاصل السورة اللي فوقها، وما بتزحلقش السطور اللي بعدها.
   الأرقام المسجّلة هنا اتقاست على v39 (fs 20.3 عند ٣٩٠ و16.4 عند ٣٢٠). */

const EXPECT = {
  390: { fs: 20.3, tops: [0, 51, 102, 254, 305, 356, 406, 457, 508, 559, 610, 660, 711] },
  320: { fs: 16.4, tops: [0, 43, 85, 213, 255, 298, 340, 383, 425, 468, 510, 553, 595] },
};
const PAGE = 440;

async function openPage(browser, url, width, height) {
  const { page, errors } = await openApp(browser, url, { width, height, store: { 'sakina.mushaf.last': PAGE } });
  const reqs = [];
  page.on('request', (r) => reqs.push(r.url()));
  await navTo(page, 'quran');
  await page.waitForFunction("document.querySelectorAll('.sk-ms-qcf-line').length > 3", { timeout: 30000 });
  /* البسملة بتتحوّل لأكواد QCF بعد ما الخط يتحمّل */
  await page.waitForFunction("(document.querySelector('.sk-ms-bsm') || {}).dataset && document.querySelector('.sk-ms-bsm').dataset.qcfBsm === '1'", { timeout: 30000 });
  await sleep(600);
  return { page, errors, reqs };
}

const read = (page) => page.evaluate(() => {
  const paper = document.querySelector('.sk-ms-paper').getBoundingClientRect();
  const wrap = document.querySelector('.sk-ms-qcf');
  const wr = wrap.getBoundingClientRect();
  const band = document.querySelector('.sk-ms-qcf-band');
  const br = band ? band.getBoundingClientRect() : null;
  const bsm = document.querySelector('.sk-ms-bsm');
  const bs = bsm.getBoundingClientRect();
  const cs = getComputedStyle(bsm);
  const rg = document.createRange();
  rg.selectNodeContents(bsm);
  const tr = rg.getBoundingClientRect();

  /* حدود الحبر الحقيقية: بنقيسها من مقاييس الخط نفسه بدل صندوق السطر */
  const cv = document.createElement('canvas').getContext('2d');
  cv.font = cs.fontSize + ' ' + cs.fontFamily;
  const m = cv.measureText(bsm.textContent);
  const H = bs.height;
  const ascent = m.fontBoundingBoxAscent || m.actualBoundingBoxAscent || 0;
  const descent = m.fontBoundingBoxDescent || m.actualBoundingBoxDescent || 0;
  const baseline = bs.top + (H - (ascent + descent)) / 2 + ascent;
  const inkTop = baseline - (m.actualBoundingBoxAscent || ascent);
  const inkBottom = baseline + (m.actualBoundingBoxDescent || descent);

  const lines = [...document.querySelectorAll('.sk-ms-qcf-line')];
  /* أول سطر تحت البسملة (مش أول سطر في الصفحة — الصفحة ممكن تبدأ بسطور قبل فاصل السورة) */
  const nextLine = lines.find((l) => l.getBoundingClientRect().top > bs.top + 1);
  return {
    paperCx: paper.x + paper.width / 2,
    bsmTextCx: tr.x + tr.width / 2,
    bsmTextW: Math.round(tr.width),
    bsmFont: cs.fontFamily,
    bsmFs: parseFloat(cs.fontSize),
    bsmText: bsm.textContent,
    qcfFlag: bsm.dataset.qcfBsm,
    bandBottom: br ? br.bottom : null,
    bsmRowTop: bs.top,
    inkTop,
    inkBottom,
    inkGapAbove: br ? inkTop - br.bottom : null,
    line1Top: lines.length ? lines[0].getBoundingClientRect().top : null,
    inkGapBelow: nextLine ? nextLine.getBoundingClientRect().top - inkBottom : null,
    fs: parseFloat(getComputedStyle(lines[0]).fontSize),
    tops: lines.map((l) => Math.round(l.getBoundingClientRect().top - wr.top)),
  };
});

for (const [w, h] of [[390, 844], [320, 720]]) {
  test(`صفحة ${PAGE} على ${w}: البسملة بخط QCF ومتوسّطة وما بتلمسش الفاصل`, async () => {
    const srv = await serve();
    const browser = await launch();
    try {
      const { page, errors, reqs } = await openPage(browser, srv.url, w, h);
      const d = await read(page);

      /* ١) موجودة وبخط صفحة QCF ومكتوبة بأكواد الجليفات */
      assert.equal(d.qcfFlag, '1', 'البسملة ما اتحوّلتش لأكواد QCF');
      assert.match(d.bsmFont, /skqcf/, 'البسملة مش بخط صفحة QCF');
      assert.equal(d.bsmText.replace(/\s+/g, '').length, 4, 'عدد كلمات البسملة اتغيّر');
      assert.ok(Math.abs(d.bsmFs - EXPECT[w].fs * 1.25) < 0.6, `مقاس البسملة ${d.bsmFs} مش ١٫٢٥× مقاس الآيات`);

      /* ٢) مفيش طلب شبكة لأكواد البسملة — الأكواد مكتوبة في الكود */
      assert.equal(reqs.filter((u) => /verses\/by_page\/1(\?|$)/.test(u)).length, 0, 'البسملة لسه بتجيب أكوادها من الشبكة');

      /* ٣) متوسّطة على محور الورقة (±1px) */
      assert.ok(Math.abs(d.bsmTextCx - d.paperCx) <= 1, `مركز البسملة ${d.bsmTextCx} مش مركز الورقة ${d.paperCx}`);

      /* ٤) الحبر مش بيلمس الفاصل ولا أول سطر بعدها */
      assert.ok(d.inkGapAbove >= 1, `البسملة لامسة الفاصل (فراغ ${d.inkGapAbove.toFixed(1)}px)`);
      assert.ok(d.inkGapBelow >= 1, `البسملة لامسة أول سطر (فراغ ${d.inkGapBelow.toFixed(1)}px)`);

      /* ٥) مقاس الآيات وبدايات السطور زي v39 (±1px) */
      assert.ok(Math.abs(d.fs - EXPECT[w].fs) < 0.15, `مقاس الآيات اتغيّر: ${d.fs}`);
      assert.equal(d.tops.length, EXPECT[w].tops.length, 'عدد السطور اتغيّر');
      d.tops.forEach((t, i) => {
        assert.ok(Math.abs(t - EXPECT[w].tops[i]) <= 1, `بداية السطر ${i + 1} اتزحلقت: ${t} بدل ${EXPECT[w].tops[i]}`);
      });

      assert.deepEqual(errors.slice(0, 3), [], 'فيه أخطاء كونسول');
    } finally {
      await browser.close();
      await srv.close();
    }
  });
}
