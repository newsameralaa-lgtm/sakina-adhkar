import test from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, openApp, navTo, sleep, ok } from './helpers.mjs';

async function openAyah(page) {
  await navTo(page, 'quran');
  await page.waitForFunction("document.querySelectorAll('.sk-ms-paper span').length > 5", { timeout: 25000 });
  await sleep(800);
  /* من تعديلات ١٢ ديسمبر: الضغطة القصيرة على الآية مابقتش بتفتح حاجة.
     الضغطة المطوّلة (٤٦٠م.ث) هي اللي بتفتح لوحة «الآية»، والتفسير جوّاها.
     والأطراف (١٥٪ يمين وشمال) للتقليب بس، فالضغطة هنا في نص الآية. */
  await page.evaluate(async () => {
    const spans = [...document.querySelectorAll('.sk-ms-paper .sk-ms-ay')].filter((s) => s.textContent.trim().length > 0);
    const el = spans[3] || spans[0];
    const r = el.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
    const fire = (t) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true }));
    fire('pointerdown');
    await new Promise((r2) => setTimeout(r2, 640));
    fire('pointerup');
  });
  /* شريط الآية اتشال: الضغطة المطوّلة بتفتح لوحة «الآية» وفيها «تفسير الآية» */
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
  await sleep(600);
}

test('فهم الآية: الأقسام اللي فيها محتوى بس هي اللي بتظهر، ومفيش ملاحظات داخلية', async () => {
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
        qtext: (sh.querySelector('.skx-qtext') || {}).textContent || '',
        fs: sh.querySelector('.skx-qtext') ? getComputedStyle(sh.querySelector('.skx-qtext')).fontSize : '',
      };
    });
    ok(r.labels.length === 2, 'عدد الأقسام مش ٢ (المفروض الأقسام اللي فيها محتوى بس)', r.labels);
    ok(r.labels.includes('نص الآية') && r.labels.includes('التفسير الميسر'), 'الأقسام ناقصة', r.labels);
    ok(!r.labels.includes('معاني الكلمات') && !r.labels.includes('روابط موضوعية'), 'قسم فاضي ظاهر من غير محتوى', r.labels);
    ok(r.hasQ, 'نص الآية مش معروض');
    ok(r.hasTaf.length > 20, 'التفسير مش معروض', r.hasTaf.slice(0, 40));
    ok(/الميسر/.test(r.src) && /مجمع الملك فهد/.test(r.src), 'سطر المصدر مش واضح', r.src);
    ok(!/معدّلة|نسخة حرفية|ناقص/.test(r.src), 'سطر المصدر فيه تفاصيل تقنية', r.src);
    ok(r.gaps.length === 0, 'فيه ملاحظات داخلية ظاهرة في الشاشة', r.gaps);
    /* الحروف اللي بتترسم كرابطة عريضة (U+FDFC/U+FDFD) ممنوعة: بتشوّه سطر الآية */
    ok(!/[\uFDFC\uFDFD]/.test(r.qtext), 'فيه حرف رابطة عريض في نص الآية', r.qtext);
    ok(/[\uFD3E\uFD3F]/.test(r.qtext), 'رقم الآية مش بين قوسين مزخرفين', r.qtext);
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

test('فهم الآية: نص الآية بيحترم إعداد حجم الخط (صغير/كبير) وما بيتقصّش', async () => {
  const srv = await serve();
  const browser = await launch();
  const sizes = {};
  try {
    for (const f of ['small', 'large']) {
      const { page } = await openApp(browser, srv.url);
      await page.evaluate((v) => { try { localStorage.setItem('sakina.fs.v1', JSON.stringify(v)); } catch (e) {} }, f);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction("!!document.querySelector('.sk-app')", { timeout: 20000 });
      await openAyah(page);
      sizes[f] = await page.evaluate(() => {
        const q = document.querySelector('.skx-qtext');
        const cs = getComputedStyle(q);
        return { fs: parseFloat(cs.fontSize), over: q.scrollWidth > q.clientWidth + 1, align: cs.textAlign };
      });
      await page.close();
    }
    ok(sizes.small.fs > 0 && sizes.large.fs > sizes.small.fs, 'حجم الخط مش بيتبع الإعداد', sizes);
    ok(!sizes.large.over && !sizes.small.over, 'نص الآية بيتعدّى عرض الورقة', sizes);
    ok(sizes.large.align === 'center', 'نص الآية مش متوسّط', sizes);
  } finally { await browser.close(); await srv.close(); }
});
