import test from 'node:test';
import { serve, launch, sleep, ok } from './helpers.mjs';

let srv, browser;
test.before(async () => { srv = await serve(); browser = await launch(); });
test.after(async () => { await browser.close(); await srv.close(); });

/* التاريخ متثبّت على جمعة (١٨ ديسمبر ٢٠٢٦) عشان بانر الكهف يظهر في الاختبار
   في أي يوم يتشغّل فيه الـCI. */
const FRIDAY = () => {
  const RealDate = Date;
  const FIXED = new RealDate(2026, 11, 18, 10, 0, 0).getTime();
  class D extends RealDate {
    constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
    static now() { return FIXED; }
  }
  window.Date = D;
};

test('K-01: the Friday Kahf banner opens the mushaf page of الكهف, not the surah text view', async () => {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.evaluateOnNewDocument(FRIDAY);
  await page.goto(srv.url + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.sk-nav-item', { timeout: 15000 });
  await page.waitForSelector('#skx-kahf', { timeout: 15000 });
  await page.evaluate(() => {
    const b = document.getElementById('skx-kahf');
    const go = [...b.querySelectorAll('button')].find((x) => x.textContent.trim() === 'افتح');
    go.click();
  });
  await page.waitForSelector('.sk-ms', { timeout: 20000 });
  await sleep(2500);
  const st = await page.evaluate(() => ({
    visible: (() => { const m = document.querySelector('.sk-ms'); return m ? m.getBoundingClientRect().width > 0 : false; })(),
    page: (document.querySelector('.sk-ms-ft-num') || {}).textContent || '',
    bands: [...document.querySelectorAll('.sk-ms-band-t')].map((x) => x.textContent),
    /* صفحة المصحف نفسها: سطور QCF مش عرض نص السورة */
    lines: document.querySelectorAll('.sk-ms-qcf-line').length,
    surahView: !!document.querySelector('.sk-surah'),
  }));
  ok(st.visible, 'the mushaf screen did not open from the banner', st);
  ok(st.page.includes('٢٩٣'), 'the banner did not land on the first page of الكهف (٢٩٣)', st);
  ok(st.bands.some((b) => b.includes('الكهف')), 'the الكهف band is not on the page', st);
  ok(st.lines > 5, 'the page is not drawn as a mushaf page (no QCF lines)', st);
  ok(!st.surahView, 'the banner opened the surah text view instead of the mushaf page', st);
  ok(errors.length === 0, 'errors while opening الكهف from the banner', errors);
  await page.close();
});
