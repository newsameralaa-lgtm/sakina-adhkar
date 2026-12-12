import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { serve, launch, openApp, navTo, clickText, sleep, ok, ROOT } from './helpers.mjs';

/** اسم خزنة الهيكل الحالي واللي قبله، مقروءين من sw.js نفسه بدل ما يكونوا مكتوبين هنا */
const SHELL = (() => {
  const t = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const m = t.match(/const SHELL = '(sakina-v(\d+))'/);
  if (!m) throw new Error('SHELL not found in sw.js');
  return { name: m[1], prev: 'sakina-v' + (Number(m[2]) - 1) };
})();

/** نسخة من المشروع نقدر نغيّر فيها sw.js بين المراحل (محاكاة تحديث) */
function copyRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-r3-'));
  for (const f of ['index.html', 'privacy.html', 'sw.js', 'manifest.webmanifest']) {
    if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
  }
  for (const d of ['fonts', 'ly', 'ms', 'tafsir']) {
    if (fs.existsSync(path.join(ROOT, d))) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  }
  for (const f of ['quran.json', 'pages.json', 'topics.json', 'knuz.json', 'tadabbur.json']) {
    if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
  }
  return dir;
}

const keys = (page) => page.evaluate(async () => {
  const out = {};
  for (const n of await caches.keys()) {
    const c = await caches.open(n);
    out[n] = (await c.keys()).map((r) => new URL(r.url).pathname).sort();
  }
  return out;
});

async function ready(page) {
  await page.waitForFunction("navigator.serviceWorker && navigator.serviceWorker.controller", { timeout: 30000 });
}

test('S-01/S-02: التثبيت بيحط الهيكل والخصوصية في الكاش بالمسار الصح', async () => {
  const dir = copyRepo();
  const srv = await serve(dir);
  const browser = await launch();
  try {
    const { page, errors } = await openApp(browser, srv.url);
    await ready(page);
    await sleep(1200);
    const k = await keys(page);
    const shell = k[SHELL.name] || [];
    ok(shell.includes('/index.html'), 'index.html مش في كاش الهيكل', shell);
    ok(shell.includes('/privacy'), '/privacy مش متخزن بالمسار الكنسي', shell);
    ok(!shell.includes('/privacy.html'), 'اتخزن privacy.html المحوّل بدل /privacy', shell);
    ok(shell.includes('/fonts/amiri-quran.woff2'), 'خط المصحف مش متخزن', shell);
    ok(!errors.some((e) => /sw|service worker/i.test(e)), 'أخطاء service worker', errors);
  } finally { await browser.close(); await srv.close(); }
});

test('S-23/S-25/S-29: المحتوى المنزّل بيفضل بعد تحديث الإصدار', async () => {
  const dir = copyRepo();
  const srv = await serve(dir);
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    await ready(page);
    /* نزرع خزنة إصدار قديم فيها محتوى المستخدم، زي عميل عنده نسخة قبل التحديث */
    const seeded = await page.evaluate(async (prevName) => {
      const old = await caches.open(prevName);
      const done = [];
      for (const p of ['/ly/1.json', '/tafsir/2.json', '/knuz.json', '/ms/1.json']) {
        try { const r = await fetch(p); if (r.ok) { await old.put(p, r.clone()); done.push(p); } } catch (e) {}
      }
      return done;
    }, SHELL.prev);
    ok(seeded.length >= 2, 'مقدرناش نزرع محتوى في الخزنة القديمة', seeded);

    /* التفعيل الجاي (بعد إعادة التسجيل) هو اللي بيشغّل الترحيل */
    await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); if (r) await r.unregister(); });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready(page);
    await page.waitForFunction(async (prevName) => {
      const names = await caches.keys();
      if (names.includes(prevName)) return false;
      const c = await caches.open('sakina-content-v1');
      return (await c.keys()).length >= 2;
    }, { timeout: 30000, polling: 500 }, SHELL.prev);

    const after = await keys(page);
    const content = after['sakina-content-v1'] || [];
    for (const p of seeded) ok(content.includes(p), 'ضاع بعد الترحيل: ' + p, content);
    ok(!after[SHELL.prev], 'خزنة الإصدار القديم لسه موجودة بعد الترحيل', Object.keys(after));
    ok(!!after[SHELL.name], 'خزنة الإصدار الحالي مش موجودة', Object.keys(after));
    const appUp = await page.evaluate(() => !!document.querySelector('.sk-nav-item'));
    ok(appUp, 'التطبيق مش بيفتح بعد الترحيل');
  } finally { await browser.close(); await srv.close(); }
});

test('S-01/S-02: التطبيق والخصوصية بيفتحوا أوفلاين والسيرفر مقفول', async () => {
  const dir = copyRepo();
  const srv = await serve(dir);
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    await ready(page);
    await sleep(1500);
    /* نقفل السيرفر تمامًا: مش محاكاة شبكة، الـservice worker نفسه مالوش نت */
    await srv.close();
    await sleep(300);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction("document.querySelector('.sk-app') && document.querySelector('.sk-nav-item')", { timeout: 15000 });
    const navOk = await page.evaluate(() => !!document.querySelector('.sk-nav-item'));
    ok(navOk, 'التطبيق مش بيفتح أوفلاين');
    await page.goto(srv.url + '/privacy', { waitUntil: 'domcontentloaded' });
    const priv = await page.evaluate(() => (document.body.innerText || '').trim().length);
    ok(priv > 500, 'صفحة الخصوصية مش بتفتح أوفلاين', { priv });
  } finally { await browser.close(); }
});

test('S-03: التحميل ما بيسجّلش سورة لو الملف فشل', async () => {
  const dir = copyRepo();
  const srv = await serve(dir);
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    await ready(page);
    await navTo(page, 'mushaf');
    await sleep(2000);
    /* نفس مسار التحميل الحقيقي، بس الشبكة بترفض: لازم يرجع فشل وما يسجّلش سورة.
       (بنحقن الرفض على fetch بتاع الصفحة، لأن اعتراض الطلبات في puppeteer
       مابيشوفش الطلبات اللي بيعملها الـservice worker.) */
    const res = await page.evaluate(async () => {
      if (!window.__skRec) return { missing: true };
      const real = window.fetch;
      window.fetch = () => Promise.reject(new TypeError('offline'));
      const done = await window.__skRec.download(1);
      window.fetch = real;
      return { done: done, saved: window.__skRec.saved(1) };
    });
    ok(!res.missing, 'أداة التلاوة مش موجودة في الصفحة', res);
    ok(res.done === false, 'التحميل رجّع نجاح والملف مقطوع', res);
    ok(res.saved === false, 'السورة اتسجّلت محمّلة رغم إن الملف فشل', res);
    const toast = await page.evaluate(() => { const t = document.getElementById('sk-rec-toast'); return t ? t.textContent : ''; });
    ok(/مش قادر/.test(toast), 'مفيش رسالة فشل واضحة للمستخدم: ' + toast);
  } finally { await browser.close(); await srv.close(); }
});
