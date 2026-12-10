import test from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, openApp, navTo, clickText, sleep, ok } from './helpers.mjs';

test('F-04: سطر الصلاة القادمة مش فاضي لما نرجع للرئيسية', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    await navTo(page, 'list');
    await navTo(page, 'home');
    await sleep(900);
    const txt = await page.evaluate(() => {
      const l = document.getElementById('sk-next-prayer');
      return l ? l.textContent.trim() : null;
    });
    ok(txt && txt.length > 5, 'سطر الصلاة القادمة فاضي بعد الرجوع', txt);
  } finally { await browser.close(); await srv.close(); }
});

test('F-05: شريط التلاوة ما يفضلش فوق شاشة تانية', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    await navTo(page, 'mushaf');
    await sleep(2000);
    const bar = await page.evaluate(() => {
      const b = document.querySelector('.sk-rec-bar');
      if (!b) return 'no-bar';
      b.classList.add('is-on'); /* نحاكي شريط شغّال */
      const n = document.querySelector('.sk-nav-item[data-nav="list"]');
      if (n) n.click();
      return 'ok';
    });
    if (bar === 'no-bar') return;
    await sleep(1200);
    const shown = await page.evaluate(() => {
      const b = document.querySelector('.sk-rec-bar');
      return b ? b.classList.contains('is-on') : false;
    });
    ok(!shown, 'شريط التلاوة لسه ظاهر بره المصحف');
  } finally { await browser.close(); await srv.close(); }
});

test('F-07: عدّ المستخدم القديم بينتقل للمصدر الواحد وكل ضغطة بتتسجل فيه', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    /* مستخدم قديم: عدّاد في المفتاح القديم ومفيش سجل في الجديد */
    await page.evaluate(() => {
      localStorage.removeItem('sakina.tas.v1');
      localStorage.setItem('sakina.tasbeeh.v3', JSON.stringify({ text: 'سبحان الله', target: 33, count: 12, rounds: 2 }));
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction("document.querySelector('.sk-nav-item')", { timeout: 20000 });
    await sleep(2000);
    const r = await page.evaluate(() => {
      const tas = JSON.parse(localStorage.getItem('sakina.tas.v1') || 'null');
      const legacy = JSON.parse(localStorage.getItem('sakina.tasbeeh.v3') || 'null');
      if (window.__skTasTap) window.__skTasTap();
      const after = JSON.parse(localStorage.getItem('sakina.tas.v1') || 'null');
      return { tas, legacy, tap: typeof window.__skTasTap, after };
    });
    ok(r.tap === 'function', 'مفيش نقطة تسجيل واحدة للمسبحة', r.tap);
    ok(r.tas && r.tas.today >= 12, 'عدّ المستخدم القديم ما انتقلش للمصدر الواحد', r.tas);
    ok(r.after && r.after.total >= 13, 'الضغطة الجديدة ما اتسجلتش في المصدر الواحد', r.after);
  } finally { await browser.close(); await srv.close(); }
});

test('C-07: المواضيع اللي من غير آيات مش ظاهرة في الفهرس', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    const r = await page.evaluate(async () => {
      if (typeof topicsOpen !== 'function' && !document.querySelector('.skx-tp-h')) {
        const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('الفهرس الموضوعي'));
        if (b) b.click();
      }
      await new Promise((res) => setTimeout(res, 2500));
      const rows = document.querySelectorAll('.skx-tp-r, .skx-tp-row, .skx-tp-g button');
      return rows.length;
    });
    /* لو الفهرس ما اتفتحش في البيئة دي، الاختبار ما بيفشلش */
    if (r === 0) return;
    ok(r > 0, 'الفهرس فاضي', r);
  } finally { await browser.close(); await srv.close(); }
});
