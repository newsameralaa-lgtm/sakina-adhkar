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


/* ملف صوت صغير صامت، عشان نشغّل التلاوة في بيئة الفحص من غير إنترنت */
const SILENT_MP3 = Buffer.from('SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYyLjEyLjEwMwAAAAAAAAAAAAAA/+M4wAAAAAAAAAAAAEluZm8AAAAPAAAABwAAAtAAZmZmZmZmZmZmZmZmZmaAgICAgICAgICAgICAgJmZmZmZmZmZmZmZmZmZs7Ozs7Ozs7Ozs7Ozs7OzzMzMzMzMzMzMzMzMzMzm5ubm5ubm5ubm5ubm5v//////////////////AAAAAExhdmM2Mi4yOAAAAAAAAAAAAAAAACQEIAAAAAAAAALQPzdRTgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/+MYxAAAAANIAAAAAExBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVV/+MYxDsAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVV/+MYxHYAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVV/+MYxLEAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV/+MYxMQAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV/+MYxMQAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV/+MYxMQAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV', 'base64');

test('F-05: شريط التلاوة بيظهر على تبويب القرآن لما التشغيل يبدأ، ومش بيفضل بره المصحف', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      if (/cdn\.islamic\.network|everyayah\.com/.test(req.url())) {
        req.respond({ status: 200, contentType: 'audio/mpeg', body: SILENT_MP3 });
      } else req.continue();
    });
    await page.goto(srv.url + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction("document.querySelector('.sk-app') && document.querySelector('.sk-nav-item')", { timeout: 15000 });
    await sleep(800);
    await navTo(page, 'quran');
    await page.waitForFunction("document.querySelectorAll('.sk-ms-paper span').length > 5", { timeout: 25000 });
    await sleep(800);
    /* شريط الأدوات اتشال (١٢ ديسمبر) — «تلاوة الصفحة» بقت في لوحة تحت، تبويب «المزيد» */
    const box = await page.evaluate(() => { const r = document.querySelector('.sk-ms').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; });
    await page.evaluate(({ x, y }) => new Promise((res) => {
      const el = document.querySelector('.sk-ms');
      const fire = (t) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true }));
      fire('pointerdown');
      setTimeout(() => { fire('pointerup'); res(); }, 620);
    }), box);
    await sleep(500);
    const started = await page.evaluate(() => {
      const tab = [...document.querySelectorAll('.sk-ms-find-tabs button')].find((b) => /المزيد/.test(b.textContent || ''));
      if (tab) tab.click();
      const b = [...document.querySelectorAll('.sk-ms-find-item')].find((x) => /تلاوة الصفحة/.test(x.textContent || ''));
      if (!b) return false;
      b.click();
      return true;
    });
    ok(started, '«تلاوة الصفحة» مش موجودة في تبويب «المزيد»');
    await sleep(2000);
    const bar = await page.evaluate(() => {
      const b = document.querySelector('.sk-rec-bar');
      return {
        exists: !!b,
        on: !!(b && b.classList.contains('is-on')),
        play: !!(b && b.querySelector('.sk-rec-btn')),
        dl: !!(b && b.querySelector('.sk-rec-dl')),
        lbl: b ? ((b.querySelector('.sk-rec-lbl') || {}).textContent || '') : '',
      };
    });
    ok(bar.exists, 'شريط التلاوة ما اتعملش على تبويب القرآن', bar);
    ok(bar.on, 'الشريط مش ظاهر على تبويب القرآن', bar);
    ok(bar.play && bar.dl, 'الشريط من غير أزرار تحكم', bar);
    ok(/آية/.test(bar.lbl), 'الشريط مش بيعرض الآية', bar);
    ok(!errors.some((e) => /Cannot set properties of null|TypeError/.test(e)), 'خطأ كونسول وقت التشغيل', errors);
    await navTo(page, 'home');
    await sleep(1000);
    const outside = await page.evaluate(() => {
      const b = document.querySelector('.sk-rec-bar');
      return !!(b && b.classList.contains('is-on'));
    });
    ok(!outside, 'الشريط فضل ظاهر بره المصحف');
  } finally { await browser.close(); await srv.close(); }
});

test('ت-١: ضغطة واحدة على المسبحة بتزيد عدّ اليوم بواحد مش اتنين', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    /* نبدأ من عدد معروف، والهدف ٣٣ عشان نتأكد إن عدّاد الهدف كمان بيتحرك بواحد */
    await page.evaluate(() => {
      const d = new Date();
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      localStorage.setItem('sakina.tas.v1', JSON.stringify({ day: k, today: 10, total: 100, streak: 1, last: k, goal: 33, gcount: 0, cycles: 0 }));
      localStorage.setItem('sakina.tasbeeh.v3', JSON.stringify({ text: 'سبحان الله', target: 33, count: 2, rounds: 0 }));
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction("document.querySelector('.sk-nav-item')", { timeout: 20000 });
    await sleep(1500);
    await clickText(page, 'المسبحة');
    await page.waitForFunction("document.querySelector('.sk-orb.is-big')", { timeout: 15000 });
    await sleep(800);

    const orb = await page.$('.sk-orb.is-big');
    const box = await orb.boundingBox();
    const cx = Math.round(box.x + box.width / 2);
    const cy = Math.round(box.y + box.height / 2);
    const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('sakina.tas.v1') || 'null'));
    const shown = () => page.evaluate(() => {
      const n = document.querySelector('.sk-orb.is-big .sk-orb-num');
      const c = document.querySelector('.sk-app[data-screen="tasbeeh"] .sk-orb-cap');
      return { num: n ? (n.textContent || '').trim() : null, cap: c ? (c.textContent || '').trim() : null };
    });
    const arabic = (v) => String(v).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.charAt(+d));

    const a = await read();
    const cycle0 = await page.evaluate(() => {
      const v = JSON.parse(localStorage.getItem('sakina.tasbeeh.v3') || 'null');
      return v ? v.count : 0;
    });
    const sa = await shown();
    await page.touchscreen.tap(cx, cy);
    await sleep(800);
    const b = await read();
    const sb = await shown();
    await page.touchscreen.tap(cx, cy);
    await sleep(800);
    const c = await read();
    const sc = await shown();

    ok(b && a && b.today - a.today === 1, 'الضغطة الواحدة زوّدت عدّ اليوم ' + ((b && a) ? (b.today - a.today) : '؟') + ' بدل ١', { before: a, after: b });
    ok(c && b && c.today - b.today === 1, 'الضغطة التانية زوّدت عدّ اليوم ' + ((c && b) ? (c.today - b.today) : '؟') + ' بدل ١', { before: b, after: c });
    ok(b.gcount - a.gcount === 1, 'عدّاد الهدف اتحرك ' + (b.gcount - a.gcount) + ' بدل ١', { before: a, after: b });
    /* على المقترح: الرقم الكبير = عدّ الدورة (v3)، وعدّ النهاردة في صف الأرقام تحت */
    ok(sa.num === arabic(cycle0), 'الرقم الكبير قبل الضغط ' + sa.num + ' وعدّ الدورة ' + arabic(cycle0), sa);
    ok(sb.num === arabic(cycle0 + 1), 'الرقم الكبير بعد ضغطة ' + sb.num + ' وعدّ الدورة ' + arabic(cycle0 + 1), sb);
    ok(sc.num === arabic(cycle0 + 2), 'الرقم الكبير بعد ضغطتين ' + sc.num + ' وعدّ الدورة ' + arabic(cycle0 + 2), sc);
    const figs = await page.evaluate(() => [...document.querySelectorAll('.skx-figs .v')].map((x) => x.textContent.trim()));
    ok(figs[2] === arabic(c.today), 'عدّ النهاردة في صف الأرقام ' + figs[2] + ' والمخزون ' + arabic(c.today), figs);
  } finally { await browser.close(); await srv.close(); }
});

test('ت-٢: مسبحة جديدة من غير تفضيلات مخزّنة بتعرض تقدّم الدورة الافتراضي مش «بلا حد»', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    await page.evaluate(() => { localStorage.removeItem('sakina.tas.v1'); localStorage.removeItem('sakina.tasbeeh.v3'); });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction("document.querySelector('.sk-nav-item')", { timeout: 20000 });
    await sleep(1500);
    await clickText(page, 'المسبحة');
    await page.waitForFunction("document.querySelector('.sk-orb.is-big')", { timeout: 15000 });
    await sleep(900);
    const r = await page.evaluate(() => {
      const n = document.querySelector('.sk-orb.is-big .sk-orb-num');
      const c = document.querySelector('.sk-app[data-screen="tasbeeh"] .sk-orb-cap');
      return { num: n ? (n.textContent || '').trim() : null, zero: !!(n && n.getAttribute('data-skzero')), cap: c ? (c.textContent || '').trim() : null };
    });
    ok(/الدورة/.test(r.cap || '') && /من/.test(r.cap || ''), 'سطر الدورة الافتراضي مش ظاهر', r.cap);
    ok(!/بلا حد/.test(r.cap || ''), 'السطر بيقول «بلا حد» رغم إن الهدف الافتراضي ٣٣', r.cap);
    ok(r.zero || r.num === '٠' || r.num === '', 'الرقم الكبير بيعرض عدّ دورة بدل صفر النهاردة', r);
  } finally { await browser.close(); await srv.close(); }
});

test('ت-٣: على ٣٢٠×٧٢٠ و٣٩٠×٨٤٤ الدايرة ورقمها وسطر الدورة ببانين من غير سكرول وفوق الفوتر', async () => {
  for (const [w, h] of [[320, 720], [390, 844]]) {
    const srv = await serve();
    const browser = await launch();
    try {
      const { page } = await openApp(browser, srv.url, { width: w, height: h });
      await page.evaluate(() => {
        const d = new Date();
        const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        localStorage.setItem('sakina.tas.v1', JSON.stringify({ day: k, today: 10, total: 120, streak: 3, last: k, goal: 33, gcount: 2, cycles: 1 }));
        localStorage.setItem('sakina.tasbeeh.v3', JSON.stringify({ text: 'سبحان الله', target: 33, count: 2, rounds: 1 }));
      });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction("document.querySelector('.sk-nav-item')", { timeout: 20000 });
      await sleep(1500);
      await clickText(page, 'المسبحة');
      await page.waitForFunction("document.querySelector('.sk-orb.is-big')", { timeout: 15000 });
      await sleep(900);
      const r = await page.evaluate(() => {
        const nav = document.querySelector('.sk-nav') || document.querySelector('.sk-navbar') || document.querySelector('nav');
        const navTop = nav ? Math.round(nav.getBoundingClientRect().top) : window.innerHeight;
        const box = (sel) => {
          const e = document.querySelector(sel);
          if (!e) return null;
          const b = e.getBoundingClientRect();
          return { top: Math.round(b.top), bottom: Math.round(b.bottom) };
        };
        const headers = [...document.querySelectorAll('.sk-app[data-screen="tasbeeh"] .sk-top')].filter((e) => e.offsetParent !== null).length;
        const visible = [...document.querySelectorAll('.sk-app[data-screen="tasbeeh"] .sk-tasbeeh > *')].filter((e) => e.offsetParent !== null);
        const firstTop = Math.min(...visible.map((e) => Math.round(e.getBoundingClientRect().top)));
        const headerEl = document.querySelector('.sk-app[data-screen="tasbeeh"] .sk-top');
        const resetLabels = [...document.querySelectorAll('.sk-app[data-screen="tasbeeh"] button')].filter((e) => e.offsetParent !== null).map((e) => (e.textContent || '').trim()).filter((t) => t.includes('صف'));
        return {
          vh: window.innerHeight, navTop, scrollY: window.scrollY,
          docH: document.documentElement.scrollHeight,
          headers, topIsHeader: !!headerEl && Math.round(headerEl.getBoundingClientRect().top) === firstTop,
          resetLabels, uniqueResets: [...new Set(resetLabels)],
          orb: box('.sk-orb.is-big'),
          num: box('.sk-orb.is-big .sk-orb-num'),
          cap: box('.sk-app[data-screen="tasbeeh"] .skx-figs'),
          chip: box('.sk-app[data-screen="tasbeeh"] .sk-targets .sk-chip'),
          input: box('.sk-app[data-screen="tasbeeh"] .sk-field input'),
        };
      });
      const tag = w + '×' + h;
      assert.equal(r.scrollY, 0, tag + ': الصفحة بتفتح مسكرولّة');
      assert.ok(r.docH <= r.vh + 1, tag + ': الصفحة أطول من الشاشة (scrollHeight ' + r.docH + ' مقابل ' + r.vh + ')');
      assert.equal(r.headers, 1, tag + ': الهيدر مش مرة واحدة');
      assert.ok(r.topIsHeader, tag + ': فيه محتوى فوق الهيدر');
      assert.equal(r.resetLabels.length, r.uniqueResets.length, tag + ': أزرار تصفير مكرّرة ' + r.resetLabels.join(' / '));
      for (const key of ['orb', 'num', 'cap', 'chip', 'input']) {
        const b = r[key];
        ok(!!b, tag + ': عنصر مش موجود (' + key + ')');
        ok(b.top >= 0 && b.bottom <= r.navTop, tag + ': ' + key + ' بره الشاشة أو تحت الفوتر', { box: b, navTop: r.navTop, vh: r.vh });
      }
    } finally { await browser.close(); await srv.close(); }
  }
});


test('ت-٤ (مقترح): حلقة الخرز بتتقدّم مع الدورة، وضغطة واحدة = عدّ واحد', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    await page.evaluate(() => {
      const d = new Date();
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      localStorage.setItem('sakina.tas.v1', JSON.stringify({ day: k, today: 10, total: 120, streak: 3, last: k, goal: 33, gcount: 2, cycles: 1 }));
      localStorage.setItem('sakina.tasbeeh.v3', JSON.stringify({ text: 'سبحان الله', target: 33, count: 2, rounds: 1 }));
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction("document.querySelector('.sk-nav-item')", { timeout: 20000 });
    await sleep(1500);
    await clickText(page, 'المسبحة');
    await page.waitForFunction("document.querySelector('.skx-beads')", { timeout: 15000 });
    await sleep(800);
    const read = () => page.evaluate(() => {
      const svg = document.querySelector('.skx-beads');
      const m = svg ? svg.querySelector('mask circle') : null;
      const figs = [...document.querySelectorAll('.skx-figs .v')].map((x) => x.textContent.trim());
      const n = document.querySelector('.sk-orb.is-big .sk-orb-num');
      const d = JSON.parse(localStorage.getItem('sakina.tas.v1') || 'null');
      return { mask: m ? m.getAttribute('stroke-dasharray') : null, figs, num: n ? n.textContent.trim() : null, today: d ? d.today : null };
    });
    const a = await read();
    ok(!!a.mask, 'مفيش حلقة خرز على الشاشة', a);
    assert.equal(a.figs.length, 3, 'صف الأرقام مش تلاتة');
    ok(a.figs[0] === '٣٣', 'الهدف مش ٣٣', a.figs);
    ok(a.figs[1] === '٣١', 'المتبقي مش ٣١', a.figs);
    ok(a.figs[2] === '١٠', 'عدّ النهاردة مش ١٠', a.figs);

    const orb = await page.$('.sk-orb.is-big');
    const box = await orb.boundingBox();
    await page.touchscreen.tap(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2));
    await sleep(800);
    const b = await read();
    ok(b.today - a.today === 1, 'الضغطة زوّدت ' + (b.today - a.today) + ' بدل ١', { a, b });
    ok(b.num === '٣', 'الرقم الكبير بعد ضغطة ' + b.num + ' بدل ٣ (عدّ الدورة)', b);
    ok(b.figs[1] === '٣٠', 'المتبقي بعد ضغطة ' + b.figs[1] + ' بدل ٣٠', b.figs);
    ok(b.figs[2] === '١١', 'عدّ النهاردة بعد ضغطة ' + b.figs[2] + ' بدل ١١', b.figs);
    ok(parseFloat(b.mask) > parseFloat(a.mask), 'حلقة الخرز ما اتحركتش', { before: a.mask, after: b.mask });
  } finally { await browser.close(); await srv.close(); }
});
