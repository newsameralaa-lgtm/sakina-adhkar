import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { serve, launch, openApp, navTo, sleep, ROOT } from './helpers.mjs';

/* التفاسير من Quran Foundation (Content API v4):
   - الميسر مدمج ومحلي، والتلاتة التانية (ابن كثير، الطبري، السعدي) بتتحمّل
     آية واحدة بس عند الطلب لما المستخدم يفتحها.
   - كاش أسبوع بحد أقصى بمفتاح (تفسير + سورة + آية)، وبيتمسح لوحده بعد الأسبوع،
     وفيه زر مسح يدوي في الإعدادات.
   - سطر «Quran data provided by Quran Foundation.» في المصادر وجنب كل تفسير.
   - فشل الـAPI بيتعامل معاه بهدوء من غير أخطاء كونسول.

   الاختبار بيحاكي الـContent API بملفات على نفس السيرفر المحلي (نفس الأصل، فمفيش
   أي شبكة خارجية ولا مشاكل CSP): ملف باسم <تفسير>/by_ayah/<سورة>:<آية>. */

const API_DIR = path.join(ROOT, 'content', 'api', 'v4', 'tafsirs');
const TAFSIR_IDS = { kathir: 14, tabari: 15, saadi: 91 };

function writeAyah(id, s, a, text) {
  const dir = path.join(API_DIR, String(id), 'by_ayah');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, s + ':' + a), JSON.stringify({ tafsir: { resource_id: id, text: '<p>' + text + '</p>' } }));
}
function dropAyah(id, s, a) {
  try { fs.unlinkSync(path.join(API_DIR, String(id), 'by_ayah', s + ':' + a)); } catch (e) {}
}
function wipe() { try { fs.rmSync(path.join(ROOT, 'content'), { recursive: true, force: true }); } catch (e) {} }

async function openSheet(browser, url) {
  const { page, errors } = await openApp(browser, url, { width: 390, height: 844, store: { 'sakina.mushaf.last': 463, 'sakina.mushaf.hint': true } });
  await page.evaluate((b) => { window.__skTafBase = b; }, url);
  /* من غير service worker: عايزين نتأكد إن الكاش اللي بنقيسه هو كاش التفاسير
     بتاعنا، مش كاش الأصول بتاع الـSW */
  try { await page.setBypassServiceWorker(true); } catch (e) {}
  await page.evaluate(async () => { try { const rs = await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map((r) => r.unregister())); } catch (e) {} });
  await navTo(page, 'quran');
  await page.waitForFunction("document.querySelectorAll('.sk-ms-ay').length > 3", { timeout: 30000 });
  await sleep(2000);
  await press(page);
  await page.waitForFunction("!!document.querySelector('.sk-aybar')", { timeout: 8000 });
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.sk-aybar-btn')].find((x) => /تفسير الآية/.test(x.textContent || ''));
    if (b) b.click();
  });
  await page.waitForFunction("!!document.querySelector('.sk-taf-sheet')", { timeout: 8000 });
  await sleep(400);
  /* الآية اللي فتحناها فعلاً */
  const key = await page.evaluate(() => {
    const el = document.querySelector('.sk-aybar') ? document.querySelector('.sk-taf-sheet') : null;
    const t = (document.querySelector('.sk-taf-sheet .skx-card-title') || {}).textContent || '';
    return t;
  });
  const ay = await page.evaluate(() => {
    const txt = (document.querySelector('.skx-qtext') || {}).textContent || '';
    return txt.length;
  });
  /* ضجيج الـservice worker في بيئة الاختبار (بنجهّله عمداً) مش خطأ في التطبيق */
  const real = errors.filter((e) => !/ServiceWorker|sw\.js/i.test(e));
  return { page, errors: real, title: key, ayahLen: ay };
}

const press = (page) => page.evaluate(() => {
  const ays = [...document.querySelectorAll('.sk-ms-ay')];
  const el = ays[Math.floor(ays.length / 2)];
  const r = el.getBoundingClientRect();
  const x = Math.round(r.left + 20), y = Math.round(r.top + r.height / 2);
  el.setAttribute('data-sk-test-ay', '1');
  window.__skTestAyah = { s: +el.getAttribute('data-s'), a: +el.getAttribute('data-a') };
  el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true }));
  setTimeout(() => el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true })), 90);
});

const pick = (page, k) => page.evaluate((k) => { const b = document.querySelector('[data-taf-src="' + k + '"]'); if (b) b.click(); return !!b; }, k);
const tafText = (page) => page.evaluate(() => (document.querySelector('.skx-taf-text') || {}).textContent || '');
const ayahOf = (page) => page.evaluate(() => window.__skTestAyah || null);
const cacheKeys = (page) => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('sakina.taf.v1') || '{}')));

test('التفسير بيتحمّل عند الطلب لآية واحدة، والنسبة مكتوبة', async () => {
  wipe();
  const srv = await serve();
  const browser = await launch();
  try {
    const { page, errors } = await openSheet(browser, srv.url);
    const ay = await ayahOf(page);
    assert.ok(ay && ay.s && ay.a, 'مش عارفين الآية اللي اتفتحت');

    const chips = await page.evaluate(() => [...document.querySelectorAll('[data-taf-src]')].map((b) => b.textContent));
    assert.deepEqual(chips, ['الميسر', 'ابن كثير', 'الطبري', 'السعدي'], 'أزرار التفاسير مش زي المتوقع');
    assert.deepEqual(await cacheKeys(page), [], 'مفيش أي تحميل قبل ما المستخدم يختار تفسير');

    writeAyah(TAFSIR_IDS.kathir, ay.s, ay.a, 'نص ابن كثير للآية');
    assert.equal(await pick(page, 'kathir'), true, 'زر ابن كثير مش موجود');
    await page.waitForFunction("(document.querySelector('.skx-taf-text') || {}).textContent.indexOf('نص ابن كثير') >= 0", { timeout: 8000 });
    assert.deepEqual(await cacheKeys(page), ['kathir:' + ay.s + ':' + ay.a], 'المفتاح لازم يكون (تفسير + سورة + آية)');

    const note = await page.evaluate(() => (document.querySelector('.skx-src') || {}).textContent || '');
    assert.match(note, /Quran data provided by Quran Foundation\./, 'سطر النسبة مش جنب التفسير: ' + note);
    assert.match(note, /ابن كثير/, 'اسم التفسير مش مكتوب');
    assert.deepEqual(errors, []);
    await page.close();
  } finally { await browser.close(); await srv.close(); wipe(); }
});

test('الكاش بيحترم أسبوع: بيشتغل بعد ما المصدر يختفي، وبيتمسح بعد ٨ أيام', async () => {
  wipe();
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openSheet(browser, srv.url);
    const ay = await ayahOf(page);
    writeAyah(TAFSIR_IDS.tabari, ay.s, ay.a, 'نص الطبري المحفوظ');
    await pick(page, 'tabari');
    await page.waitForFunction("(document.querySelector('.skx-taf-text') || {}).textContent.indexOf('نص الطبري المحفوظ') >= 0", { timeout: 8000 });

    /* نشيل المصدر من السيرفر: لو النص ظهر تاني يبقى جاي من الكاش */
    dropAyah(TAFSIR_IDS.tabari, ay.s, ay.a);
    await pick(page, 'muyassar');
    await sleep(200);
    await pick(page, 'tabari');
    await page.waitForFunction("(document.querySelector('.skx-taf-text') || {}).textContent.indexOf('نص الطبري المحفوظ') >= 0", { timeout: 8000 });

    /* نقدّم تاريخ المدخل ٨ أيام: لازم يتحسب منتهي ويتمسح */
    const left = await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('sakina.taf.v1') || '{}');
      Object.keys(raw).forEach((k) => { raw[k].at = Date.now() - 8 * 24 * 3600 * 1000; });
      localStorage.setItem('sakina.taf.v1', JSON.stringify(raw));
      return Object.keys(raw).length;
    });
    assert.ok(left > 0, 'مفيش مدخل في الكاش');
    await pick(page, 'muyassar');
    await pick(page, 'tabari');
    await sleep(900);
    const txt = await tafText(page);
    assert.ok(!/نص الطبري المحفوظ/.test(txt), 'بعد أسبوع لازم الكاش يتمسح والمصدر يترجع من الشبكة: ' + txt);
    assert.ok(/مش قادر أحمّل التفسير/.test(txt), 'والمصدر مش موجود فالمفروض رسالة هادية: ' + txt);
    await page.close();
  } finally { await browser.close(); await srv.close(); wipe(); }
});

test('فشل الـAPI بيتعامل معاه بهدوء، والنسبة ظاهرة في المصادر', async () => {
  wipe();
  const srv = await serve();
  const browser = await launch();
  try {
    const { page, errors } = await openSheet(browser, srv.url);
    const ay = await ayahOf(page);
    /* مصدر بيرجّع ٥٠٠ */
    const dir = path.join(API_DIR, String(TAFSIR_IDS.saadi), 'by_ayah');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, ay.s + ':' + ay.a), JSON.stringify({ message: 'boom' }));
    await page.evaluate(() => {
      const b = document.querySelector('[data-taf-src="saadi"]');
      if (b) b.click();
    });
    await sleep(900);
    const txt = await tafText(page);
    assert.ok(/مفيش تفسير محفوظ|مش قادر أحمّل التفسير/.test(txt), 'لازم رسالة هادية عند الفشل: ' + txt);
    assert.deepEqual(errors, []);

    /* سطر النسبة في شاشة المصادر */
    await page.evaluate(() => { const x = document.querySelector('.sk-taf-sheet .sk-x'); if (x) x.click(); });
    await sleep(300);
    await page.evaluate(() => { if (typeof window.__skOpen === 'function') window.__skOpen('sources'); });
    await sleep(800);
    const line = await page.evaluate(() => { const el = document.getElementById('sk-qf-credit'); return el ? el.textContent : ''; });
    assert.match(line, /Quran data provided by Quran Foundation\./, 'سطر النسبة مش في المصادر: ' + line);
    assert.match(line, /ابن كثير/, 'أسماء التفاسير مش مذكورة في المصادر');
    assert.match(line, /الطبري/);
    assert.match(line, /السعدي/);
    await page.close();
  } finally { await browser.close(); await srv.close(); wipe(); }
});

test('من غير Worker (أو لما يرد 401/403) الرسالة هادية ومفيش أخطاء', async () => {
  wipe();
  const srv = await serve();
  const browser = await launch();
  try {
    const { page, errors } = await openSheet(browser, srv.url);
    /* base فاضي = مفيش وسيط متظبّط، ونفس المسار اللي بيتمشي لما الـWorker يرد 401/403 */
    await page.evaluate(() => { window.__skTafBase = ''; });
    await pick(page, 'kathir');
    await sleep(700);
    const txt = await tafText(page);
    assert.match(txt, /التفسير ده محتاج الاتصال بمصدر البيانات/, 'لازم رسالة هادية: ' + txt);
    assert.deepEqual(errors, []);
    assert.deepEqual(await cacheKeys(page), [], 'مفيش حاجة بتتحفظ لما المصدر مش متاح');
    await page.close();
  } finally { await browser.close(); await srv.close(); wipe(); }
});
