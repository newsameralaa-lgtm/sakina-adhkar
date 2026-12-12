import test from 'node:test';
import { serve, launch, openApp, clickText, navTo, sleep, ok } from './helpers.mjs';

let srv, browser;
test.before(async () => { srv = await serve(); browser = await launch(); });
test.after(async () => { await browser.close(); await srv.close(); });

const WORDS_FAILED = ['الكتاب', 'القرآن', 'الآخرة', 'إبراهيم', 'الملائكة', 'الإنسان', 'الظالمين', 'الكافرين', 'المنافقين', 'العالمين', 'الصابرين', 'الآيات', 'اليتامى', 'الجاهلين'];
/* «الكتب» كانت بترجع ٣٠ نتيجة قبل الإصلاح لأن المطبِّع القديم كان بيحوّل «الكتاب»
   لـ«الكتب»؛ الكلمة نفسها مش موجودة في النص القرآني خالص، فالصح إنها ترجع صفر. */
const WORDS_WORKED = ['الكتاب', 'الصلاة', 'الاخرة', 'الارض', 'السماء'];

test('C-01: the global search returns Quran verse hits for the words that used to return zero', async () => {
  const { page } = await openApp(browser, srv.url);
  /* quran.json بيتحمّل مع فتح المصحف، والبحث بيعرض قسم الآيات بعده */
  await navTo(page, 'quran');
  await page.waitForFunction("document.querySelectorAll('.sk-ms-paper span').length > 5", { timeout: 25000 });
  await page.evaluate(() => window.__skOpen('search'));
  await page.waitForFunction("!!document.querySelector('input[placeholder*=\"ندوّر\"]')", { timeout: 8000 });
  const ask = async (word) => {
    const n = await page.evaluate(async (w) => {
      const inp = document.querySelector('input[placeholder*="ندوّر"]');
      const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      set.call(inp, w);
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 2500));
      return [...document.querySelectorAll('.skx-hit')].filter((r) => /^سورة\s/.test((r.querySelector('.skx-hit-meta') || {}).textContent || '')).length;
    }, word);
    return n;
  };
  const res = {};
  for (const w of [...WORDS_FAILED, ...WORDS_WORKED, 'ززززز', 'الكتب']) res[w] = await ask(w);
  for (const w of [...WORDS_FAILED, ...WORDS_WORKED]) ok(res[w] > 0, `no verse hits for ${w}`, res[w]);
  ok(res['ززززز'] === 0, 'nonsense word returned verse hits', res['ززززز']);
  ok(res['الكتب'] === 0, 'الكتب should not match الكتاب any more (it never occurs in the Quran)', res['الكتب']);
});

test('F-01: long-press an ayah opens the tafsir sheet, closes and reopens without error', async () => {
  const { page, errors } = await openApp(browser, srv.url);
  await navTo(page, 'quran');
  await page.waitForFunction("document.querySelectorAll('.sk-ms-paper span').length > 5", { timeout: 25000 });
  await sleep(800);
  /* من دفعة تفاعل المصحف (الشكل اللي سامر وافق عليه ٦:٤٤ ص): الضغطة على آية
     بتفتح شريط الآية، والتفسير زرار جوّه الشريط. الاختبار لسه بيتأكد إن الشيت
     بيفتح وبيقفل ويفتح تاني — الطريق بس اللي اتغيّر. والنقطة في نص الصفحة
     لأن الأطراف (١٥٪) بتقلّب الصفحة. */
  const press = async () => page.evaluate(async () => {
    const spans = [...document.querySelectorAll('.sk-ms-paper .sk-ms-ay')].filter((s) => s.textContent.trim().length > 0);
    const el = spans[3] || spans[0];
    const r = el.getBoundingClientRect();
    const x = Math.round(Math.max(r.left + r.width / 2, window.innerWidth * 0.3));
    const y = Math.round(r.top + r.height / 2);
    const fire = (t) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true }));
    fire('pointerdown');
    /* ١٢ ديسمبر: الضغطة القصيرة مابقتش بتفتح حاجة — الضغطة المطوّلة (٤٦٠م.ث) هي اللي بتفتح اللوحة */
    await new Promise((r2) => setTimeout(r2, 640));
    fire('pointerup');
  });
  const openSheet = async () => {
    await press();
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
  };
  await openSheet();
  const txt = await page.evaluate(() => document.querySelector('.sk-taf-sheet').textContent.trim().slice(0, 40));
  ok(txt.length > 0, 'tafsir sheet empty');
  await page.evaluate(() => { const x = [...document.querySelectorAll('.sk-taf-sheet button')].find((b) => /إغلاق|✕/.test(b.textContent)); if (x) x.click(); });
  await sleep(500);
  ok(await page.evaluate(() => !document.querySelector('.sk-taf-sheet')), 'tafsir sheet did not close');
  await openSheet();
  ok(!errors.some((e) => /is not defined/.test(e)), 'console ReferenceError', errors);
});

test('F-21/F-20: longest dhikr scrolls instead of clipping at 320px, and the size setting survives', async () => {
  for (const width of [320, 360]) {
    for (const fs of ['small', 'large']) {
      const { page } = await openApp(browser, srv.url, { width, height: 640, store: { 'sakina.fs.v1': fs } });
      await navTo(page, 'list');
      await clickText(page, 'أذكار الاستيقاظ من النوم');
      for (let i = 0; i < 3; i++) await clickText(page, 'التالي');
      await sleep(700);
      const m = await page.evaluate(() => {
        const b = document.querySelector('.sk-arch-body');
        const d = b.querySelector('.sk-dhikr');
        const before = { bh: b.clientHeight, bs: b.scrollHeight, fs: parseFloat(getComputedStyle(d).fontSize), len: d.textContent.length, mode: document.documentElement.getAttribute('data-skfs') };
        b.scrollTop = b.scrollHeight;
        const r = document.createRange(); r.selectNodeContents(d);
        const rects = [...r.getClientRects()];
        const last = rects[rects.length - 1];
        const br = b.getBoundingClientRect();
        return { ...before, scrollTop: b.scrollTop, lastBottom: last.bottom, boxBottom: br.bottom, reachesEnd: last.bottom <= br.bottom + 3 };
      });
      ok(m.len > 1800, `expected the long dhikr at ${width}/${fs}`, m);
      ok(m.bs > m.bh, `no scroll container at ${width}/${fs} (text would be clipped)`, m);
      ok(m.reachesEnd, `end of the text not reachable at ${width}/${fs}`, m);
      ok(m.fs >= 17, `font below the 17px floor at ${width}/${fs}`, m);
      ok(m.mode === fs, `font setting not applied at ${width}/${fs}`, m);
      await page.close();
    }
  }
});

test('F-18/F-19: one ref line, no floating duplicate, consistent label', async () => {
  const { page } = await openApp(browser, srv.url);
  await navTo(page, 'list');
  await clickText(page, 'أذكار الاستيقاظ من النوم');
  const label = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.sk-actions .sk-link')].find((x) => x.hasAttribute('aria-expanded'));
    return b ? b.textContent.trim() : null;
  });
  ok(label === 'التخريج', 'button label', label);
  await clickText(page, 'التخريج');
  await sleep(600);
  const r = await page.evaluate(() => {
    const src = document.querySelector('.sk-arch-body .sk-dhikr-src');
    const ref = src ? src.textContent.trim() : '';
    const dupe = !!document.querySelector('.skx-ref');
    const label2 = [...document.querySelectorAll('.sk-actions .sk-link')].find((x) => x.hasAttribute('aria-expanded')).textContent.trim();
    const copies = [...document.querySelectorAll('body *')].filter((x) => x.children.length === 0 && ref && x.textContent.trim() === ref).length;
    return { ref, dupe, label2, copies };
  });
  ok(r.ref.length > 0, 'no inline ref line', r);
  ok(!r.dupe, 'floating ref sheet still present', r);
  ok(r.copies === 1, 'ref text rendered more than once', r);
  ok(r.label2 === 'إخفاء التخريج', 'expanded label', r.label2);
});

test('F-24: morning adhkar has no duplicate dhikr and the count matches the data', async () => {
  const { page } = await openApp(browser, srv.url);
  const r = await page.evaluate(() => {
    const chs = window.__SK_CH || [];
    const c = chs.find((x) => String(x.title).includes('أذكار الصباح'));
    const dup = c.items.filter((it) => String(it.text).includes('عَدَدَ خَلْقِهِ'));
    return { n: c.items.length, dup: dup.length, titles: dup.map((d) => d.text.slice(0, 40)) };
  });
  ok(r.dup === 1, 'dhikr duplicated', r);
  await navTo(page, 'list');
  const chip = await page.evaluate(() => {
    const n = [...document.querySelectorAll('.sk-chapter')].find((x) => x.textContent.includes('أذكار الصباح'));
    return n ? n.textContent.trim().slice(0, 60) : null;
  });
  // الرقم بيتحسب من بيانات الباب نفسها (__SK_CH) مش مثبّت، عشان ما يبقاش قديم لو الباب كبر أو صغر
  const expected = r.n;
  const arabic = String(expected).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  ok(!!chip && (chip.includes(arabic) || chip.includes(String(expected))), 'chapter count label', { chip, expected });
});

test('F-23/F-22: benefit line has no literal brackets, About discloses partial coverage', async () => {
  const { page } = await openApp(browser, srv.url);
  await navTo(page, 'list');
  await clickText(page, 'أذكار الصباح');
  await sleep(600);
  const ben = await page.evaluate(() => { const b = document.querySelector('.sk-dhikr-benefit'); return b ? b.textContent.trim() : ''; });
  ok(ben.length > 0, 'no benefit line on the first morning dhikr');
  ok(!/^\[/.test(ben) && !/\]$/.test(ben), 'benefit wrapped in brackets', ben.slice(0, 40));
  await page.evaluate(() => { const g = [...document.querySelectorAll('[aria-label="الإعدادات"]')][0]; if (g) g.click(); });
  await sleep(900);
  const about = await page.evaluate(() => document.body.textContent.includes('سطر الثواب مذكور لبعض الأذكار'));
  ok(about, 'About disclosure missing');
});

test('C-04: in-text repetition is disclosed beside the counter', async () => {
  const { page } = await openApp(browser, srv.url);
  await navTo(page, 'list');
  await clickText(page, 'الأذكار بعد السلام من الصلاة');
  await sleep(1600);
  const hint = await page.evaluate(() => { const h = document.querySelector('.skx-rep'); return h ? h.textContent.trim() : null; });
  ok(hint && /ثلاث/.test(hint), 'no repetition hint', hint);
});
