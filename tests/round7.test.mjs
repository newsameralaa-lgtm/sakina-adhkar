import test from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, openApp, navTo, sleep, ok } from './helpers.mjs';

async function openAyah(page) {
  await navTo(page, 'quran');
  await page.waitForFunction("document.querySelectorAll('.sk-ms-paper span').length > 5", { timeout: 25000 });
  await sleep(800);
  await page.evaluate(async () => {
    const spans = [...document.querySelectorAll('.sk-ms-paper span')].filter((s) => s.textContent.trim().length > 0);
    const el = spans[3] || spans[0];
    const fire = (t) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: 20, clientY: 20, pointerId: 1, pointerType: 'touch', isPrimary: true }));
    fire('pointerdown');
    await new Promise((r) => setTimeout(r, 620));
    fire('pointerup');
  });
  await page.waitForFunction("!!document.querySelector('.sk-taf-sheet')", { timeout: 8000 });
  await sleep(600);
}

test('فهم الآية: الأقسام معلّمة، والنص القرآني والتفسير والفراغات باينين كل واحد لوحده', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page, errors } = await openApp(browser, srv.url);
    await openAyah(page);
    const r = await page.evaluate(() => {
      const sh = document.querySelector('.sk-taf-sheet');
      const labels = [...sh.querySelectorAll('.skx-taf-lbl')].map((n) => n.textContent.trim());
      const gaps = [...sh.querySelectorAll('.skx-taf-gap')].map((n) => n.textContent.trim());
      return {
        labels,
        gaps,
        hasQ: !!sh.querySelector('.skx-qtext') && sh.querySelector('.skx-qtext').textContent.trim().length > 5,
        hasTaf: (sh.querySelector('.skx-taf-text') || {}).textContent || '',
        src: (sh.querySelector('.skx-src') || {}).textContent || '',
      };
    });
    ok(r.labels.length === 4, 'عدد الأقسام مش ٤', r.labels);
    ok(r.labels.includes('نص الآية') && r.labels.includes('التفسير الميسر') && r.labels.includes('معاني الكلمات') && r.labels.includes('روابط موضوعية'), 'الأقسام ناقصة', r.labels);
    ok(r.hasQ, 'نص الآية مش معروض');
    ok(r.hasTaf.length > 20, 'التفسير مش معروض', r.hasTaf.slice(0, 40));
    ok(/المصدر/.test(r.src) && /الميسر/.test(r.src), 'سطر المصدر مش واضح', r.src);
    ok(r.gaps.length === 2 && r.gaps.every((g) => g.length > 10), 'الفراغات مش معلنة', r.gaps);
    /* زرار الإغلاق باين وبيشتغل مع الشريط الثابت */
    const closed = await page.evaluate(async () => {
      const b = [...document.querySelectorAll('.sk-taf-sheet button')].find((x) => x.textContent.trim() === 'إغلاق');
      const r = b ? b.getBoundingClientRect() : null;
      if (b) b.click();
      await new Promise((r2) => setTimeout(r2, 400));
      return { visible: !!r && r.top < window.innerHeight && r.bottom > 0, gone: !document.querySelector('.sk-taf-sheet') };
    });
    ok(closed.visible, 'زرار الإغلاق مش باين في الشاشة');
    ok(closed.gone, 'الورقة ما اتقفلتش');
    ok(!errors.some((e) => /is not defined|TypeError/.test(e)), 'أخطاء كونسول', errors);
  } finally { await browser.close(); await srv.close(); }
});

test('دفتر التأملات: حفظ الآية بيفضل بعد إعادة التحميل وبيظهر في الدفتر', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    await openAyah(page);
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('.sk-taf-sheet button')].find((x) => /دفتر التأملات/.test(x.textContent));
      if (b) b.click();
    });
    await sleep(400);
    const saved = await page.evaluate(() => {
      const a = JSON.parse(localStorage.getItem('sakina.journal.v1') || '[]');
      return { n: a.length, first: a[0] || null, btn: [...document.querySelectorAll('.sk-taf-sheet button')].filter((x) => /محفوظة/.test(x.textContent)).length };
    });
    ok(saved.n === 1, 'الآية ما اتحفظتش', saved);
    ok(saved.first && saved.first.s > 0 && saved.first.a > 0, 'البيانات المحفوظة ناقصة', saved.first);
    ok(saved.btn === 1, 'الزرار مش بيقول محفوظة', saved);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction("!!document.querySelector('.sk-app')", { timeout: 25000 });
    await sleep(1200);
    const after = await page.evaluate(() => {
      const a = JSON.parse(localStorage.getItem('sakina.journal.v1') || '[]');
      return { n: a.length, s: a[0] && a[0].s, an: a[0] && a[0].a };
    });
    ok(after.n === 1, 'الدفتر ضاع بعد إعادة التحميل', after);
    /* نسخة احتياطية من غير الدفتر ما بتمسحوش */
    const keep = await page.evaluate(() => {
      const BK = window.__skBackup;
      const p = BK.parse(JSON.stringify({ app: 'sakina', v: 1, data: { 'sakina.theme.v1': JSON.stringify('light') } }));
      const okApply = p.ok ? BK.apply(p.values) : false;
      return { okApply, n: (JSON.parse(localStorage.getItem('sakina.journal.v1') || '[]')).length, inSpec: !!BK.spec['sakina.journal.v1'] };
    });
    ok(keep.inSpec && keep.okApply && keep.n === 1, 'الدفتر مش محمي في الاستيراد', keep);
  } finally { await browser.close(); await srv.close(); }
});
