import test from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, openApp, navTo, sleep, ok } from './helpers.mjs';

const SEED = (over) => {
  const d = new Date();
  const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return {
    'sakina.tas.v1': { day: k, today: 60, total: 200, streak: 3, last: k, goal: 33, gcount: 12, cycles: 2, ...(over || {}) },
    'sakina.tasbeeh.v3': { text: 'سبحان الله', target: 33, count: 12, rounds: 2 },
  };
};

async function openTasbeeh(page) {
  await page.evaluate(() => {
    const n = [...document.querySelectorAll('.sk-qcard')].find((x) => /المسبحة/.test(x.textContent));
    if (n) n.click();
  });
  await page.waitForFunction("document.querySelector('.skx-beads')", { timeout: 15000 });
  await sleep(700);
}

const read = (page) => page.evaluate(() => {
  const g = JSON.parse(localStorage.getItem('sakina.tas.v1') || '{}');
  const r = JSON.parse(localStorage.getItem('sakina.tasbeeh.v3') || '{}');
  const num = document.querySelector('.sk-orb.is-big .sk-orb-num');
  return {
    today: g.today, gcount: g.gcount, cycles: g.cycles, count: r.count, rounds: r.rounds,
    zero: !!(num && num.getAttribute('data-skzero')),
    figs: [...document.querySelectorAll('.skx-figs .v')].map((x) => x.textContent.trim()),
    mask: (document.querySelector('.skx-beads mask circle') || { getAttribute: () => null }).getAttribute('stroke-dasharray'),
  };
});

test('تصفير اليوم: بيصفّر اليوم والدورة والحلقة وصف الأرقام مع بعض', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page, errors } = await openApp(browser, srv.url, { store: SEED() });
    await openTasbeeh(page);
    const before = await read(page);
    ok(before.count === 12 && before.gcount === 12 && before.cycles === 2, 'الحالة الأولية مش زي المتوقع', before);
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'تصفير اليوم');
      if (b) b.click();
    });
    await sleep(700);
    const after = await read(page);
    ok(after.today === 0 && after.gcount === 0 && after.cycles === 0, 'التخزين ما اتصفّرش', after);
    ok(after.count === 0 && after.rounds === 0, 'عدّاد الشاشة ما اتصفّرش', after);
    ok(after.zero, 'الرقم الكبير لسه مش صفر', after);
    ok(/^0\.00|^٠/.test(String(after.mask)) || String(after.mask).startsWith('0'), 'الحلقة لسه مليانة', after.mask);
    ok(after.figs[2] === '٠', 'صف الأرقام (اليوم) ما اتصفّرش', after.figs);
    /* ضغطة واحدة بعد التصفير: العدّادين يتحركوا مع بعض */
    const orb = await page.$('.sk-orb.is-big');
    const box = await orb.boundingBox();
    await page.touchscreen.tap(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2));
    await sleep(600);
    const one = await read(page);
    ok(one.count === 1 && one.gcount === 1 && one.today === 1, 'العدّادين ما اتحركوش مع بعض', one);
    ok(!errors.some((e) => /TypeError|is not defined/.test(e)), 'أخطاء كونسول', errors);
  } finally { await browser.close(); await srv.close(); }
});

test('صفّر الدورة: بيصفّر الدورة وgcount وبيسيب الدورات المكتملة', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url, { store: SEED({ gcount: 30 }) });
    await openTasbeeh(page);
    const tap = async () => page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => /صفّر الدورة|اضغط تاني/.test(x.textContent));
      if (b) b.click();
    });
    await tap(); await sleep(300); await tap(); await sleep(600);
    const after = await read(page);
    ok(after.count === 0 && after.rounds === 0, 'عدّاد الشاشة ما اتصفّرش', after);
    ok(after.gcount === 0, 'gcount ما اتصفّرش — العدّادان هيتفاصلوا', after);
    ok(after.cycles === 2, 'الدورات المكتملة اتمسحت (المفروض تفضل سجل)', after);
    ok(after.today === 60, 'عدّ اليوم اتمسح (المفروض يفضل)', after);
    const orb = await page.$('.sk-orb.is-big');
    const box = await orb.boundingBox();
    for (let i = 0; i < 3; i++) { await page.touchscreen.tap(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)); await sleep(220); }
    const three = await read(page);
    ok(three.gcount === 3 && three.count === 3, 'بعد ٣ ضغطات العدّادين مش متزامنين', three);
    ok(three.cycles === 2, 'الدورات المكتملة اتغيّرت غلط', three);
  } finally { await browser.close(); await srv.close(); }
});

test('الأقواس والاتجاه: مفيش أقواس ASCII في الكارت، والأرقام معزولة', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    await sleep(1500);
    const r = await page.evaluate(() => {
      const t = document.querySelector('.sk-now-text');
      const ref = document.querySelector('.sk-now-ref');
      return {
        text: t ? t.textContent : '',
        ref: ref ? ref.textContent : '',
        hasFn: typeof window.__skBidi === 'function',
      };
    });
    ok(r.hasFn, 'دالة bidi مش موجودة');
    ok(r.text.length > 10, 'كارت ذكر الآن مش موجود', r.text);
    ok(!/[()]/.test(r.text), 'فيه قوس ASCII في نص الذكر', r.text.slice(0, 60));
    ok(/[«]/.test(r.text) || !/["]/.test(r.text), 'الأقواس مش عربية', r.text.slice(0, 60));
    ok(!/\d\s+\/\s*\d|\d\s*\/\s+\d/.test(r.ref), 'المرجع فيه «رقم/ رقم» بمسافة', r.ref);
    if (/\d+\/\d+/.test(r.ref)) ok(/[\u2066\u2069]/.test(r.ref), 'المرجع مش معزول باتجاه', r.ref);
  } finally { await browser.close(); await srv.close(); }
});

test('التحديث القسري بيسيب المحتوى المنزّل', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    await page.evaluate(async () => {
      const c = await caches.open('sakina-content-v1');
      await c.put('/tafsir/1.json', new Response('{"s":1,"a":[]}'));
      const a = await caches.open('sakina-audio-v1');
      await a.put('/audio-test.mp3', new Response('x'));
      window.__probe = 1;
      window.__SK_BOOT.hardReset();
    });
    await sleep(2500);
    const r = await page.evaluate(async () => {
      const names = await caches.keys();
      const c = await caches.open('sakina-content-v1');
      const kept = !!(await c.match('/tafsir/1.json'));
      return { names, kept, reloaded: typeof window.__probe === 'undefined' };
    });
    ok(r.reloaded, 'الصفحة ما اتعملتش لها إعادة تحميل', r);
    ok(r.kept, 'خزنة المحتوى اتمسحت', r.names);
    ok(r.names.includes('sakina-content-v1'), 'خزنة المحتوى مش موجودة', r.names);
  } finally { await browser.close(); await srv.close(); }
});
