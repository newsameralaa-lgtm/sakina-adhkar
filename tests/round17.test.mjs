import test from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, openApp, sleep } from './helpers.mjs';

/* v44: تفريق المعوذات، ترحيل الفوائد والعدادات والمفضلة، شبكة الثيمات،
   مفتاح التشكيل، وتحويلات العرض (البسملة/الأقواس).
   كل اختبار بيقيس سلوك حقيقي في الصفحة، مش وجود نص في الملف. */

const srv = await serve();
const browser = await launch();
test.after(async () => { await browser.close(); await srv.close(); });

const chapterCount = (page, id) => page.evaluate(async (cid) => {
  const r = await fetch('/index.html');
  const t = await r.text();
  const i = t.indexOf('$e=[');
  let d = 0, j = i + 3;
  for (; j < t.length; j++) { const c = t[j]; if (c === '[') d++; else if (c === ']') { d--; if (d === 0) { j++; break; } } }
  const arr = JSON.parse(t.slice(i + 3, j));
  const ch = arr.find((c) => c.id === cid);
  return { n: ch.items.length, first: ch.items.slice(0, 4).map((x) => ({ len: x.text.length, count: x.count, note: !!x.note })) };
}, id);

test('التفريق: أعداد الأبواب صحيحة، والمعوذات بقت ٣ أذكار بعدّادها', async () => {
  const { page } = await openApp(browser, srv.url, { store: {} });
  const c26 = await chapterCount(page, 26);
  const c27 = await chapterCount(page, 27);
  const c24 = await chapterCount(page, 24);
  const c28 = await chapterCount(page, 28);
  assert.equal(c26.n, 32, 'الصباح ٣٢');
  assert.equal(c27.n, 32, 'المساء ٣٢');
  assert.equal(c24.n, 10, 'بعد السلام ١٠');
  assert.equal(c28.n, 17, 'النوم ١٧');
  assert.equal(c26.first[1].count, 3, 'الإخلاص ٣ مرات');
  assert.equal(c26.first[2].count, 3, 'الفلق ٣ مرات');
  assert.equal(c26.first[3].count, 3, 'الناس ٣ مرات');
  assert.ok(c26.first[1].len < 300 && c26.first[2].len < 300 && c26.first[3].len < 300, 'كل سورة لوحدها');
});

const seedAndReload = async (page, kv) => {
  await page.evaluate((o) => { for (const k in o) localStorage.setItem(k, JSON.stringify(o[k])); localStorage.removeItem('sakina.mig.split44'); localStorage.removeItem('sakina.mig.split44.favs'); }, kv);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction("document.querySelector('.sk-app')");
  await sleep(500);
};

test('الترحيل: التقدم والمفضلة بيتنقلوا للفهرس الجديد', async () => {
  const { page } = await openApp(browser, srv.url, { store: {} });
  await seedAndReload(page, {
    'sakina.progress.v3': { date: '2026-12-10', counts: { '26:0': 1, '26:2': 2, '26:5': 1, '28:2': 1 } },
    'sakina.favs.v1': ['26:1', '26:5', '12:0'],
  });
  const got = await page.evaluate(() => ({
    p: JSON.parse(localStorage.getItem('sakina.progress.v3') || 'null'),
    f: JSON.parse(localStorage.getItem('sakina.favs.v1') || 'null'),
  }));
  assert.equal(got.p.counts['26:2'], undefined, 'المفتاح القديم اتشال');
  assert.equal(got.p.counts['26:4'], 2, 'الذكر القديم ٢ صار ٤');
  assert.equal(got.p.counts['26:7'], 1, 'الذكر القديم ٥ صار ٧');
  assert.equal(got.p.counts['26:0'], 1, 'الذكر صفر ما اتحركش');
  assert.equal(got.p.counts['28:4'], 1, 'النوم: ٢ صار ٤');
  assert.ok(got.f.items.includes('26:1'), 'المفضلة على الذكر المفروز فضلت في مكانها');
  assert.ok(got.f.items.includes('26:7'), 'المفضلة ٥ صارت ٧');
  assert.ok(got.f.items.includes('12:0'), 'باب تاني ما اتحركش');
});

test('الترحيل آمن لو اشتغل أكتر من مرة', async () => {
  const { page } = await openApp(browser, srv.url, { store: {} });
  await seedAndReload(page, {
    'sakina.progress.v3': { date: '2026-12-10', counts: { '26:2': 2, '26:5': 1 } },
    'sakina.favs.v1': ['26:5'],
  });
  const once = await page.evaluate(() => localStorage.getItem('sakina.progress.v3') + '|' + localStorage.getItem('sakina.favs.v1'));
  await page.evaluate(() => localStorage.removeItem('sakina.mig.split44'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction("document.querySelector('.sk-app')");
  await sleep(500);
  const twice = await page.evaluate(() => localStorage.getItem('sakina.progress.v3') + '|' + localStorage.getItem('sakina.favs.v1'));
  assert.equal(once, twice, 'نفس النتيجة بعد تشغيل الترحيل تاني');
  const p = JSON.parse(twice.split('|')[0]);
  assert.equal(p.counts['26:4'], 2, 'ما اتحركش مرتين');
  assert.equal(p.date, '2026-12-10', 'تاريخ العدّاد زي ما هو');
});

test('الترحيل ذرّي: لو اتقطع في نصه بيرجّع الأصل ويعيده مرة واحدة', async () => {
  const { page } = await openApp(browser, srv.url, { store: {} });
  // حالة قطع: العدّادات اتزحزحت واتحط عليها v:44، المفضلة لسه ما اتغيّرتش، والفلاج مش موجود، والنسخة الأصلية محفوظة
  await seedAndReload(page, {
    'sakina.mig.split44.pending': { p: JSON.stringify({ date: '2026-12-10', counts: { '26:2': 2, '26:5': 1 } }), f: JSON.stringify(['26:5']) },
    'sakina.progress.v3': { date: '2026-12-10', counts: { '26:4': 2, '26:7': 1 }, v: 44 },
    'sakina.favs.v1': ['26:5'],
  });
  const got = await page.evaluate(() => ({
    p: JSON.parse(localStorage.getItem('sakina.progress.v3')),
    f: JSON.parse(localStorage.getItem('sakina.favs.v1')),
    flag: localStorage.getItem('sakina.mig.split44'),
    pen: localStorage.getItem('sakina.mig.split44.pending'),
  }));
  assert.equal(got.p.counts['26:4'], 2, 'العدّاد مرة واحدة بس (ما اتزحزش تاني)');
  assert.equal(got.p.counts['26:6'], undefined, 'مفيش زحزحة مزدوجة');
  assert.deepEqual(got.f, {schema:45,items:['26:7']}, 'المفضلة اتصلحت من الأصل واتزحزحت مرة واحدة');
  assert.equal(got.flag, '1', 'الفلاج اتحط بعد ما خلص');
  assert.equal(got.pen, null, 'النسخة الأصلية اتشالت بعد النجاح');
});

test('العدّاد شغال بعد الترحيل وبيحفظ في اليوم', async () => {
  const { page } = await openApp(browser, srv.url, { path: '/?screen=chapter&chapter=26', store: {} });
  await sleep(400);
  await page.evaluate(() => { const b = [...document.querySelectorAll('button.sk-link')].find((x) => (x.textContent || '').trim() === 'التالي'); if (b) b.click(); });
  await sleep(500);
  await page.evaluate(() => document.querySelector('.sk-orb').click());
  await sleep(500);
  const got = await page.evaluate(() => JSON.parse(localStorage.getItem('sakina.progress.v3') || 'null'));
  const keys = Object.keys(got.counts);
  assert.ok(keys.includes('26:1'), 'العدّاد سجّل على الإخلاص (فهرس ١)');
  assert.equal(got.date, new Date().toISOString().slice(0, 10), 'التاريخ النهاردة');
});

test('شبكة الثيمات: ١٢ مربع، والاختيار بيتطبق ويتحفظ', async () => {
  const { page } = await openApp(browser, srv.url, { store: {} });
  await page.evaluate(() => window.__skOpen('settings'));
  await sleep(500);
  const tiles = await page.evaluate(() => document.querySelectorAll('.skth-tile').length);
  assert.equal(tiles, 12, '١٢ مربع');
  await page.evaluate(() => document.querySelector('.skth-tile[data-k="lazwardi"]').click());
  await sleep(400);
  const got = await page.evaluate(() => ({ th: document.documentElement.getAttribute('data-skth'), saved: JSON.parse(localStorage.getItem('sakina.th.v1')) }));
  assert.equal(got.th, 'lazwardi', 'الثيم اتطبق');
  assert.equal(got.saved, 'lazwardi', 'الثيم اتحفظ');
  await page.evaluate(() => document.querySelector('.skth-tile[data-k="sakina"]').click());
  await sleep(300);
  const back = await page.evaluate(() => document.documentElement.getAttribute('data-skth'));
  assert.equal(back, null, 'الرجوع لهوية سكينة بيشيل الثيم البديل');
});

test('مفتاح التشكيل: بيشيل الحركات من العرض ويرجّعها، والنص المخزّن ما بيتغيّرش', async () => {
  const { page } = await openApp(browser, srv.url, { path: '/?screen=chapter&chapter=26', store: {} });
  await page.evaluate(() => { const b = [...document.querySelectorAll('button.sk-link')].find((x) => (x.textContent || '').trim() === 'التالي'); if (b) b.click(); });
  await page.waitForFunction(() => (document.querySelector('.sk-dhikr') || {}).textContent?.includes('قُلْ هُوَ'), { timeout: 5000 });
  await page.evaluate(() => { localStorage.setItem('sakina.tashkeel.v1', JSON.stringify('0')); });
  await page.goto(srv.url + '/?screen=chapter&chapter=26', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction("document.querySelector('.sk-dhikr')");
  await sleep(700);
  const off = await page.evaluate(() => { const n = document.querySelector('.sk-dhikr'); return { txt: n.textContent, full: n.getAttribute('data-skfull') }; });
  assert.ok(!/[\u064B-\u065F\u0670\u06D6-\u06ED]/.test(off.txt), 'مفيش تشكيل في العرض');
  assert.ok(/[\u064B-\u0652]/.test(off.full || ''), 'النص الكامل بالتشكيل محفوظ');
  assert.ok((off.full || '').length > off.txt.length, 'المحفوظ أطول من المعروض (التشكيل اللي اتشال)');
  await page.evaluate(() => { localStorage.setItem('sakina.tashkeel.v1', JSON.stringify('1')); });
  await page.goto(srv.url + '/?screen=chapter&chapter=26', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction("document.querySelector('.sk-dhikr')");
  await sleep(700);
  const on = await page.evaluate(() => document.querySelector('.sk-dhikr').textContent);
  assert.ok(/[\u064B-\u0652]/.test(on), 'الحركات رجعت');
});

test('البسملة في سطر لوحدها والأقواس مش ظاهرة، والتحويل بيتطبق مرة واحدة', async () => {
  const { page } = await openApp(browser, srv.url, { path: '/?screen=chapter&chapter=26', store: {} });
  const kursi = await page.$eval('.sk-dhikr', el => el.textContent);
  assert.match(kursi, /الْقَيُّومُ/);
  assert.doesNotMatch(kursi, /[{}]/);
  await page.evaluate(() => { const b = [...document.querySelectorAll('button.sk-link')].find((x) => (x.textContent || '').trim() === 'التالي'); if (b) b.click(); });
  await page.waitForFunction(() => (document.querySelector('.sk-dhikr') || {}).textContent?.includes('قُلْ هُوَ'), { timeout: 5000 });
  const info = await page.evaluate(() => {
    const t = document.querySelector('.sk-dhikr').textContent;
    const twice = window.__skFmt(window.__skFmt(t));
    return { lines: t.split('\n').filter((x) => x.trim()).length, first: t.split('\n')[0], braces: /[{}]/.test(t), stable: twice === t };
  });
  assert.equal(info.lines, 2, 'سطرين: بسملة + سورة');
  assert.ok(info.first.startsWith('بِسْمِ'), 'أول سطر بسملة');
  assert.equal(info.braces, false, 'مفيش أقواس');
  assert.equal(info.stable, true, 'التحويل ما بيتكررش');
});

test('ترحيل المفضلة من غير عدّاد بيحصل مرة واحدة والفهارس التالفة ما بتتغيرش', async () => {
  const { page } = await openApp(browser, srv.url);
  try {
    await page.evaluate(() => localStorage.removeItem('sakina.progress.v3'));
    await seedAndReload(page, { 'sakina.favs.v1': ['26:2', '26:abc', '26:2:3'] });
    const read = () => page.evaluate(() => ({
      keys: JSON.parse(localStorage.getItem('sakina.favs.v1')).items,
      marker: localStorage.getItem('sakina.mig.split44.favs'),
    }));
    assert.deepEqual(await read(), { keys: ['26:4', '26:abc', '26:2:3'], marker: '1' });
    await page.evaluate(() => localStorage.removeItem('sakina.mig.split44'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('.sk-app'));
    assert.deepEqual(await read(), { keys: ['26:4', '26:abc', '26:2:3'], marker: '1' });
  } finally { await page.close(); }
});

test('إخفاء التشكيل بيحفظ علامات نهاية الآية وربع الحزب والسجدة', async () => {
  const { page } = await openApp(browser, srv.url, { store: { 'sakina.tashkeel.v1': '0' } });
  try {
    const sample = 'س\u064B\u0653\u0656\u0670\u06D6\u06DD\u06DE\u06E9';
    await page.evaluate(text => {
      const el = document.createElement('p');
      el.id = 'tashkeel-probe';
      el.className = 'sk-now-text';
      el.textContent = text;
      document.body.appendChild(el);
    }, sample);
    await page.waitForFunction(() => document.querySelector('#tashkeel-probe').hasAttribute('data-skfull'));
    const result = await page.$eval('#tashkeel-probe', el => [el.textContent, el.getAttribute('data-skfull')]);
    assert.deepEqual(result, ['س\u06DD\u06DE\u06E9', sample]);
  } finally { await page.close(); }
});

test('جدول مواقيت اليوم يحدد الصلاة القادمة اليوم فقط، والهيرو يعرض فجر بكرة بعد العشاء', async () => {
  const { page } = await openApp(browser, srv.url, { store: { 'sakina.th.v1': 'zumurrudi' } });
  try {
    const at = iso => page.evaluate(iso => {
      const fixed = Date.parse(iso), RealDate = window.SakinaTestDate || Date;
      window.SakinaTestDate = RealDate;
      window.Date = class extends RealDate {
        constructor(...args) { super(...(args.length ? args : [fixed])); }
        static now() { return fixed; }
      };
      window.__skOpen('prayer');
      const root = document.querySelector('#skx');
      const hero = root.querySelector('.skx-big-time');
      const rows = [...root.querySelectorAll('.skx-row.is-time')];
      return {
        title: root.querySelector('.skx-big-name').textContent,
        hero: hero.textContent,
        tone: getComputedStyle(hero).color,
        todayFajr: rows[0].querySelector('.skx-row-val').textContent,
        selected: rows.filter(r => r.classList.contains('is-next')).map(r => r.querySelector('.skx-row-val').textContent),
      };
    }, iso);
    const day = await at('2026-12-10T10:00:00Z');
    assert.doesNotMatch(day.title, /بكرة/);
    assert.deepEqual(day.selected, [day.hero]);
    assert.equal(day.tone, 'rgb(184, 240, 218)');
    const night = await at('2026-12-10T17:00:00Z');
    assert.match(night.title, /الفجر.*بكرة/);
    assert.deepEqual(night.selected, []);
    assert.notEqual(night.hero, night.todayFajr);
  } finally { await page.close(); }
});

test('الإقلاع بيكمل لو المتصفح منع الوصول للتخزين', async () => {
  const page = await browser.newPage();
  try {
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() { throw new DOMException('Storage disabled for this test', 'SecurityError'); },
      });
    });
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__SK_BOOT?.ready && document.querySelector('.sk-home'));
    assert.equal(await page.$('#sk-boot'), null);
  } finally { await page.close(); }
});
