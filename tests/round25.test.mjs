import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { serve, launch, ROOT, navTo, sleep, ok } from './helpers.mjs';

let srv, browser;
test.before(async () => { srv = await serve(); browser = await launch(); });
test.after(async () => { await browser.close(); await srv.close(); });

/* ---------- تجهيز الصفحة ----------
   التلاوة بتعتمد على الشبكة (توقيتات من api.mp3quran.net وصوت من cdn.mp3quran.net)،
   والاختبار لازم يبقى ثابت من غير نت: بنحقن fetch مزيّف بيرجّع توقيتات معروفة
   وملف صوت صغير، وبنحوّل عنصر الصوت لعنصر وهمي (paused/currentTime/readyState)
   عشان نقدر نتأكد إن التشغيل بيبدأ من الآية الصح. */
const STUB = () => {
  window.__calls = [];
  /* كل اختبار يبدأ من القارئ الافتراضي، مهما كان الاختبار اللي قبله اختار */
  try { localStorage.removeItem('sakina.reciter.v1'); } catch (e) {}
  const timings = (n) => ({ data: { surah: n, complete: true, ayahs: [[1, 0, 5000], [2, 5000, 12000], [3, 12000, 22660], [4, 22660, 30000]] } });
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    window.__calls.push(url);
    if (/ayah-timings/.test(url)) {
      return Promise.resolve(new Response(JSON.stringify(timings(1)), { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    if (/cdn\.mp3quran\.net/.test(url)) {
      const body = new Uint8Array(2048);
      return Promise.resolve(new Response(body, { status: 200, headers: { 'content-length': '2048', 'content-type': 'audio/mpeg' } }));
    }
    return realFetch(input, init);
  };
  const P = window.HTMLMediaElement && window.HTMLMediaElement.prototype;
  if (P) {
    Object.defineProperty(P, 'paused', { configurable: true, get() { return !this.__playing; } });
    Object.defineProperty(P, 'readyState', { configurable: true, get() { return 1; } });
    Object.defineProperty(P, 'duration', { configurable: true, get() { return 56.8; } });
    Object.defineProperty(P, 'currentTime', { configurable: true, get() { return this.__t || 0; }, set(v) { this.__t = v; } });
    P.play = function () { this.__playing = true; this.dispatchEvent(new Event('play')); return Promise.resolve(); };
    P.pause = function () { this.__playing = false; this.dispatchEvent(new Event('pause')); };
  }
};

async function open(page) {
  await page.evaluateOnNewDocument(STUB);
  await page.goto(srv.url + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction("document.querySelector('.sk-app') && document.querySelector('.sk-nav-item')", { timeout: 20000 });
  await sleep(500);
}
async function openMushaf(page) {
  await navTo(page, 'quran');
  await page.waitForFunction("document.querySelectorAll('.sk-ms-paper .sk-ms-ay').length > 5", { timeout: 25000 });
  await sleep(500);
}
/* الضغطة على آية في نص الصفحة (الأطراف بتقلّب) — نفس أسلوب باقي اختبارات المصحف */
async function tapAyah(page) {
  await page.evaluate(async () => {
    const spans = [...document.querySelectorAll('.sk-ms-paper .sk-ms-ay')].filter((s) => s.textContent.trim().length > 0);
    const el = spans[3] || spans[0];
    const r = el.getBoundingClientRect();
    const x = Math.round(Math.max(r.left + r.width / 2, window.innerWidth * 0.3));
    const y = Math.round(r.top + r.height / 2);
    const fire = (t) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true }));
    fire('pointerdown');
    await new Promise((r2) => setTimeout(r2, 80));
    fire('pointerup');
  });
  await page.waitForFunction("!!document.querySelector('.sk-aybar')", { timeout: 8000 });
}

test('R-01: six reciters, each with a code, a style, and sizes for the first and last surah', async () => {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await open(page);
  const list = await page.evaluate(() => window.__skRec.list());
  ok(list.length === 6, 'عدد القراء مش ستة', list.length);
  const ids = new Set(list.map((r) => r.id));
  ok(ids.size === 6, 'فيه قارئ مكرر', [...ids]);
  ok(list[0].id === 'husary', 'الحصري مش الأول (الترشيح المعتمد)', list[0]);
  for (const r of list) {
    ok(/^[a-z0-9-]+\/r\d+$/.test(r.code), 'صيغة كود القارئ غلط', r.code);
    ok(!!r.name && !!r.style, 'قارئ من غير اسم أو نوع', r);
  }
  const sizes = await page.evaluate(() => {
    const out = {};
    for (const r of window.__skRec.list()) {
      window.__skRec.pick(r.id);
      out[r.id] = [window.__skRec.sizeKB(1), window.__skRec.sizeKB(114)];
    }
    return out;
  });
  for (const [id, v] of Object.entries(sizes)) {
    ok(v[0] > 100 && v[1] > 100, 'حجم سورة ناقص للقارئ ' + id, v);
  }
  await page.evaluate(() => window.__skRec.pick('husary'));
  await page.close();
});

test('R-02: no recitation button or player bar is visible in the mushaf itself', async () => {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await open(page);
  await openMushaf(page);
  const found = await page.evaluate(() => ({
    bar: !!document.querySelector('.sk-rec-bar'),
    playTool: [...document.querySelectorAll('.sk-ms-tool')].filter((b) => /تلاوة/.test(b.getAttribute('aria-label') || '')).length,
    playSvg: [...document.querySelectorAll('.sk-ms button svg path')].filter((p) => (p.getAttribute('d') || '').startsWith('M8 5v14l11-7z')).length,
    sheets: document.querySelectorAll('.sk-rec-sheet').length
  }));
  ok(!found.bar, 'شريط التلاوة القديم لسه في الصفحة', found);
  ok(found.playTool === 0, 'زرار تلاوة ظاهر في أدوات المصحف', found);
  ok(found.playSvg === 0, 'أيقونة تشغيل ظاهرة جوّه المصحف', found);
  ok(found.sheets === 0, 'لوحة التلاوة مفتوحة من غير طلب', found);
  await page.close();
});

test('R-03: the ayah panel opens the recitation sheet and playback starts from that ayah', async () => {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await openMushaf(page);
  await tapAyah(page);
  const btn = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.sk-aybar-btn')].find((x) => /تلاوة/.test(x.textContent));
    if (b) b.click();
    return !!b;
  });
  ok(btn, 'مفيش زرار تلاوة في لوحة الآية');
  await page.waitForFunction("!!document.querySelector('.sk-rec-sheet')", { timeout: 6000 });
  await sleep(700);
  const st = await page.evaluate(() => ({
    state: window.__skRec.state(),
    src: (document.querySelector('audio') || {}).src || '',
    t: (document.querySelector('audio') || {}).currentTime || 0,
    text: document.querySelector('.sk-rec-body').textContent.replace(/\s+/g, ' ')
  }));
  ok(st.state.playing, 'التشغيل ما بدأش من لوحة الآية', st.state);
  ok(/cdn\.mp3quran\.net\/audio\/mahmoud-husary\/r1\/001-64k\.mp3$/.test(st.src), 'مصدر الصوت غلط', st.src);
  ok(st.state.from === 4, 'مش بدأ من الآية اللي اتداس عليها', st.state);
  ok(Math.abs(st.t - 22.66) < 0.05, 'مش قفز لبداية الآية حسب التوقيتات', st.t);
  ok(/mp3quran\.net/.test(st.text), 'سطر المصدر مش ظاهر في اللوحة', st.text.slice(0, 120));
  ok(errors.length === 0, 'أخطاء صفحة', errors.slice(0, 3));
  await page.close();
});

test('R-04: choosing a reciter sticks and the next play uses it', async () => {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await open(page);
  await openMushaf(page);
  await page.evaluate(() => window.__skRec.sheet(1, 1));
  await page.waitForFunction("!!document.querySelector('.sk-rec-sheet')", { timeout: 6000 });
  await page.evaluate(() => { document.querySelector('[data-rec-change]').click(); });
  await sleep(200);
  const opts = await page.evaluate(() => [...document.querySelectorAll('[data-reciter]')].map((b) => b.getAttribute('data-reciter')));
  ok(opts.length === 6, 'قائمة القراء مش ستة', opts);
  await page.evaluate(() => { document.querySelector('[data-reciter="ghamdi"]').click(); });
  await sleep(300);
  const picked = await page.evaluate(() => ({ cur: window.__skRec.current(), ls: localStorage.getItem('sakina.reciter.v1') }));
  ok(picked.cur === 'ghamdi', 'القارئ ماتغيّرش', picked);
  ok(/ghamdi/.test(picked.ls || ''), 'اختيار القارئ مش محفوظ', picked.ls);
  await page.evaluate(() => window.__skRec.play(1, 1));
  await sleep(400);
  const src = await page.evaluate(() => (document.querySelector('audio') || {}).src || '');
  ok(/saad-ghamdi\/r1\/001-64k\.mp3$/.test(src), 'الصوت لسه بالقارئ القديم', src);
  await page.close();
});

test('R-05: download fills the audio cache, and delete empties it', async () => {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await open(page);
  await openMushaf(page);
  await page.evaluate(() => window.__skRec.sheet(1, 1));
  await page.evaluate(() => { [...document.querySelectorAll('.sk-rec-tabs button')].find((b) => b.textContent === 'تحميل').click(); });
  await sleep(200);
  const before = await page.evaluate(() => document.querySelector('.sk-rec-body').textContent.replace(/\s+/g, ' '));
  ok(/حجم السورة/.test(before), 'حجم السورة مش معروض قبل التحميل', before);
  const dl = await page.evaluate(() => window.__skRec.download(1));
  ok(dl === true, 'التحميل فشل', dl);
  await sleep(300);
  const saved = await page.evaluate(async () => ({
    flag: window.__skRec.saved(1),
    keys: (await (await caches.open('sakina-audio-v2')).keys()).map((r) => r.url),
    text: document.querySelector('.sk-rec-body').textContent.replace(/\s+/g, ' ')
  }));
  ok(saved.flag, 'التحميل مش مسجّل', saved);
  ok(saved.keys.some((u) => /001-64k\.mp3$/.test(u)), 'الملف مش في خزنة الصوت', saved.keys);
  ok(/محمّلة على الجهاز/.test(saved.text), 'حالة التحميل مش ظاهرة في اللوحة', saved.text);
  const del = await page.evaluate(() => window.__skRec.del(1));
  ok(del === true, 'الحذف فشل', del);
  await sleep(400);
  const after = await page.evaluate(async () => ({
    flag: window.__skRec.saved(1),
    keys: (await (await caches.open('sakina-audio-v2')).keys()).map((r) => r.url)
  }));
  ok(!after.flag, 'التحميل لسه مسجّل بعد الحذف', after);
  ok(!after.keys.some((u) => /001-64k\.mp3$/.test(u)), 'الملف لسه في الخزنة بعد الحذف', after.keys);
  await page.close();
});

test('R-06: leaving the mushaf stops the recitation (no orphan audio)', async () => {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await open(page);
  await openMushaf(page);
  await page.evaluate(() => window.__skRec.play(1, 1));
  await sleep(300);
  ok((await page.evaluate(() => window.__skRec.state().s)) === 1, 'التشغيل ما بدأش');
  await navTo(page, 'home');
  await sleep(700);
  const st = await page.evaluate(() => window.__skRec.state());
  ok(st.s === 0 && !st.playing, 'الصوت فضل شغّال بعد الخروج من المصحف', st);
  await page.close();
});

test('R-07: CSP and the service worker allow the audio host and keep downloads', async () => {
  const headers = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
  const media = (headers.match(/media-src[^;]*/) || [''])[0];
  const conn = (headers.match(/connect-src[^;]*/) || [''])[0];
  ok(/cdn\.mp3quran\.net/.test(media), 'media-src مش سامح للصوت', media);
  ok(/cdn\.mp3quran\.net/.test(conn) && /api\.mp3quran\.net/.test(conn), 'connect-src مش سامح للتوقيتات', conn);
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  ok(/sakina-audio-v2/.test(sw), 'خزنة الصوت في الـservice worker مش v2');
  ok(/cdn\.mp3quran\.net/.test(sw), 'الـservice worker مش عارف مزوّد الصوت');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ok(/cdn\.mp3quran\.net\/audio\//.test(html), 'التطبيق مش بيستخدم مزوّد الصوت');
  ok(!/Alafasy_64kbps/.test(html), 'لسه فيه أثر لمصدر التلاوة القديم (آية آية)');
});
