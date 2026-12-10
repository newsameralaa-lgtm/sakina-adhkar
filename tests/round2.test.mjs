import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serve, launch, openApp, sleep, ok, clickText } from './helpers.mjs';

let srv, browser, tmp;
test.before(async () => { srv = await serve(); browser = await launch(); tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-bk-')); });
test.after(async () => { await browser.close(); await srv.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const file = (name, obj) => { const p = path.join(tmp, name); fs.writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj)); return p; };
const good = (data, extra = {}) => ({ app: 'sakina', v: 2, at: new Date().toISOString(), data, ...extra });

async function openSettings(page) {
  await page.evaluate(() => { const g = [...document.querySelectorAll('[aria-label="الإعدادات"]')][0]; if (g) g.click(); });
  await sleep(800);
  await page.waitForFunction("!!document.querySelector('input[type=file]')", { timeout: 8000 });
}

async function upload(page, p) {
  const input = await page.$('input[type=file]');
  await input.uploadFile(p);
  await sleep(900);
}

const snapshot = (page) => page.evaluate(() => {
  const out = {};
  const keys = Array.from({length: localStorage.length}, (_, i) => localStorage.key(i)).filter(k => k !== null).sort();
  for (const k of keys) {
    const value = localStorage.getItem(k);
    if (value !== null) out[k] = value;
  }
  return out;
});

async function expectRejected(page, p, label) {
  const before = await snapshot(page);
  await upload(page, p);
  const after = await snapshot(page);
  ok(JSON.stringify(before) === JSON.stringify(after), `${label}: localStorage changed on a rejected file`, { before, after });
  const msg = await page.evaluate(() => (document.querySelector('.skx-bk-msg') || {}).textContent || '');
  ok(/مرفوض|أكبر|مش مقروء/.test(msg), `${label}: no rejection message`, msg);
}

test('F-06/F-16: export is allowlisted, versioned, and leaves out operational keys', async () => {
  const { page } = await openApp(browser, srv.url, { store: { 'sakina.theme.v1': 'dark', 'sakina.tas.v1': { today: 3, total: 9, date: '2026-12-09' }, 'sakina.splashAt': 123, 'sakina.prayer.v1': { city: 'القاهرة', lat: 30.04, lon: 31.24, method: 5 } } });
  const dir = fs.mkdtempSync(path.join(tmp, 'dl-'));
  const client = await page.target().createCDPSession();
  await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir, eventsEnabled: true });
  await openSettings(page);
  await clickText(page, 'نسخة احتياطية على جهازك');
  let f = null;
  for (let i = 0; i < 40; i++) { await sleep(200); f = fs.readdirSync(dir).find((x) => x.endsWith('.json')); if (f) break; }
  ok(f, 'no backup file downloaded');
  const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  ok(j.app === 'sakina' && j.v === 2 && typeof j.at === 'string', 'bad envelope', j);
  ok(j.data['sakina.theme.v1'] === JSON.stringify('dark'), 'theme not exported', j.data['sakina.theme.v1']);
  ok(!('sakina.splashAt' in j.data), 'operational key exported', Object.keys(j.data));
  ok(!('sk.p' in j.data), 'probe key exported');
  ok(JSON.parse(j.data['sakina.prayer.v1']).lat === 30.04, 'coordinates missing from export');
});

test('F-02/F-17: invalid backup files change nothing', async () => {
  const { page } = await openApp(browser, srv.url, { store: { 'sakina.tas.v1': { today: 3, total: 9, date: '2026-12-09' }, 'sakina.theme.v1': 'dark' } });
  await openSettings(page);
  const cases = [
    ['plain json', file('plain.json', { hello: 1 })],
    ['other app', file('other.json', { app: 'other', v: 2, data: { 'sakina.theme.v1': '"black"' } })],
    ['missing data', file('nodata.json', { app: 'sakina', v: 2 })],
    ['corrupt', file('corrupt.json', '{ not json ')],
    ['unknown key', file('unknown.json', good({ 'sakina.theme.v1': '"black"', 'sakina.evil.v1': '"x"' }))],
    ['wrong type', file('type.json', good({ 'sakina.last.chapter.v1': '"abc"' }))],
    ['bad coords', file('coords.json', good({ 'sakina.prayer.v1': JSON.stringify({ lat: 300, lon: 31 }) }))],
    ['mixed good+bad', file('mixed.json', good({ 'sakina.theme.v1': '"black"', 'sakina.tas.v1': '{"today":99}' , 'sakina.evil.v1': '1' }))],
  ];
  for (const [label, p] of cases) await expectRejected(page, p, label);
});

test('F-02: a valid backup replaces the stored state and reloads', async () => {
  const { page } = await openApp(browser, srv.url, { store: { 'sakina.theme.v1': 'dark', 'sakina.tas.v1': { today: 3, total: 9, date: '2026-12-09' } } });
  page.on('dialog', (d) => d.accept());
  await openSettings(page);
  await upload(page, file('valid.json', good({ 'sakina.theme.v1': '"black"', 'sakina.last.chapter.v1': '18' })));
  await sleep(2600);
  await page.waitForFunction("!!document.querySelector('.sk-app')", { timeout: 8000 });
  const st = await snapshot(page);
  ok(JSON.parse(st['sakina.theme.v1']) === 'black', 'theme not restored', st['sakina.theme.v1']);
  ok(JSON.parse(st['sakina.last.chapter.v1']) === 18, 'chapter not restored', st['sakina.last.chapter.v1']);
  ok(!('sakina.tas.v1' in st), 'restore merged instead of replacing', Object.keys(st));
});

test('A-01: #selftest cannot touch real data in production mode, and needs an explicit opt-in locally', async () => {
  const { page } = await openApp(browser, srv.url, { store: { 'sakina.tas.v1': { today: 3, total: 9, date: '2026-12-09' } } });
  const before = await snapshot(page);
  await page.goto(srv.url + '/#selftest', { waitUntil: 'domcontentloaded' });
  await sleep(6000);
  const hash = await page.evaluate(() => location.hash);
  const marker = await page.evaluate(() => document.body.getAttribute('data-selftest'));
  const after = await snapshot(page);
  ok(hash === '' || marker === null, 'selftest harness ran', { hash, marker });
  ok(marker === null, 'selftest harness ran', marker);
  ok(JSON.stringify(before) === JSON.stringify(after), 'selftest changed user data', { before, after });
  await page.goto(srv.url + '/?sk_test=1#selftest', { waitUntil: 'domcontentloaded' });
  await sleep(6000);
  ok(await page.evaluate(() => !!document.body.getAttribute('data-selftest')), 'opt-in harness did not run');
});
