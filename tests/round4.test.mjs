import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { serve, launch, openApp, navTo, sleep, ok, ROOT } from './helpers.mjs';

const CONTRAST_JS = `(() => {
  const lum = (c) => { const [r,g,b] = c.map(v => { v/=255; return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); }); return 0.2126*r+0.7152*g+0.0722*b; };
  const parse = (s) => { const m = String(s).match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(',').map(Number); return { rgb: p.slice(0,3), a: p.length > 3 ? p[3] : 1 }; };
  const bgOf = (el) => { let n = el; while (n && n !== document.documentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0.9) return c.rgb; n = n.parentElement; } return [253,252,251]; };
  const ratio = (a,b) => { const la = lum(a), lb = lum(b); const hi = Math.max(la,lb), lo = Math.min(la,lb); return (hi+0.05)/(lo+0.05); };
  const out = [];
  const walk = document.querySelectorAll('body *');
  for (const el of walk) {
    if (!el.offsetParent && el.tagName !== 'BODY') continue;
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || parseFloat(st.opacity) < 0.5) continue;
    /* الخلفية المتدرجة مش backgroundColor — القياس عليها غلط */
    if (/gradient/.test(st.backgroundImage || '')) continue;
    const fg = parse(st.color); if (!fg) continue;
    const fs = parseFloat(st.fontSize);
    const r = ratio(fg.rgb, bgOf(el));
    out.push({ text: (el.textContent||'').trim().slice(0,24), fs, ratio: Math.round(r*100)/100, cls: String(el.className||'').slice(0,40) });
  }
  return out;
})()`;

test('S-15: فيه منطقة حيّة معلنة', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    const live = await page.evaluate(() => {
      const l = document.getElementById('sk-live');
      return l ? { role: l.getAttribute('role'), live: l.getAttribute('aria-live') } : null;
    });
    ok(live && live.role === 'status' && live.live === 'polite', 'مفيش live region', live);
  } finally { await browser.close(); await srv.close(); }
});

test('S-17/S-18: التباين ≥ ٤.٥:١ ومفيش نص أصغر من ١١ بكسل على الرئيسية', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    await sleep(1500);
    const rows = await page.evaluate(CONTRAST_JS);
    const bad = rows.filter((r) => r.ratio < 4.5);
    const tiny = rows.filter((r) => r.fs < 11);
    ok(bad.length === 0, 'نصوص تباينها أقل من ٤.٥:١: ' + bad.length, bad.slice(0, 6));
    ok(tiny.length === 0, 'نصوص أصغر من ١١ بكسل: ' + tiny.length, tiny.slice(0, 6));
  } finally { await browser.close(); await srv.close(); }
});

test('S-19/S-21: معلم main وثيم النظام يتبع ثيم التطبيق', async () => {
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    await sleep(1200);
    const main = await page.evaluate(() => {
      const a = document.querySelector('.sk-app');
      return a ? a.getAttribute('role') : null;
    });
    ok(main === 'main', 'مفيش main landmark', main);
    const before = await page.evaluate(() => document.querySelector('meta[name=theme-color]').getAttribute('content'));
    await page.evaluate(() => { try { localStorage.setItem('sakina.theme.v1', JSON.stringify('dark')); } catch (e) {} });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction("document.querySelector('.sk-app')", { timeout: 15000 });
    await sleep(1200);
    const after = await page.evaluate(() => ({
      theme: document.querySelector('meta[name=theme-color]').getAttribute('content'),
      scheme: document.documentElement.style.colorScheme || getComputedStyle(document.documentElement).colorScheme,
      dark: document.documentElement.getAttribute('data-skdark'),
    }));
    ok(after.dark === '1', 'الثيم الغامق مش متفعّل', after);
    ok(after.theme !== before, 'theme-color ما اتغيّرش مع الثيم', { before, after });
    ok(/dark/.test(after.scheme), 'color-scheme مش dark', after);
  } finally { await browser.close(); await srv.close(); }
});

test('S-06: فحص التحديث طلب شرطي على نفس المسار، مش ٦٦٥ كيلو كل مرة', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ok(!/index\.html\?ts=/.test(src), 'لسه فيه كاسر كاش ?ts= في الكود');
  ok(/x-sk-update/.test(src), 'فحص التحديث مش بيبعت x-sk-update');
  const srv = await serve();
  const browser = await launch();
  try {
    const { page } = await openApp(browser, srv.url);
    const reqs = [];
    page.on('request', (r) => { if (/index\.html/.test(r.url())) reqs.push(r.url()); });
    await navTo(page, 'settings');
    await sleep(1200);
    await page.evaluate(() => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); });
    await sleep(2500);
    const busted = reqs.filter((u) => /\?ts=/.test(u));
    ok(busted.length === 0, 'طلبات بكاسر كاش: ' + busted.length, busted.slice(0, 3));
    ok(reqs.length === 0, 'الصفحة اتعاد تنزيلها بالكامل ' + reqs.length + ' مرة', reqs.slice(0, 4));
  } finally { await browser.close(); await srv.close(); }
});
