import test from 'node:test';
import { serve, launch, sleep, ok } from './helpers.mjs';

let srv, browser;
test.before(async () => { srv = await serve(); browser = await launch(); });
test.after(async () => { await browser.close(); await srv.close(); });

const open = async (chapter, width = 390) => {
  const page = await browser.newPage();
  await page.setViewport({ width, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(srv.url + '/?screen=chapter&chapter=' + chapter, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.sk-dhikr', { timeout: 20000 });
  await sleep(700);
  return { page, errors };
};
const next = async (page) => {
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'التالي' && !x.disabled); if (b) b.click(); });
  await sleep(500);
};
const firstLine = (page) => page.evaluate(() => {
  const d = document.querySelector('.sk-dhikr');
  const t = d.textContent || '';
  const i = t.indexOf('\n');
  return { first: i < 0 ? t.slice(0, 60) : t.slice(0, i), rest: i < 0 ? '' : t.slice(i + 1, i + 40), hasBreak: i > 0 };
});

test('B-01: the isti\'adha sits on its own line at the start of the dhikr', async () => {
  const { page, errors } = await open(26);
  const l = await firstLine(page);
  const strip = (v) => v.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '').replace(/\s+/g, ' ').trim();
  ok(strip(l.first) === strip('أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ'), 'the isti\'adha is not its own line', l);
  ok(l.rest.trim().length > 0, 'nothing after the isti\'adha line', l);
  ok(errors.length === 0, 'errors on the morning adhkar screen', errors);
  await page.close();
});

test('B-02: the basmala stays on its own line before the surah', async () => {
  const { page } = await open(26);
  await next(page);
  const l = await firstLine(page);
  const strip = (v) => v.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '').replace(/\s+/g, ' ').trim();
  ok(/^بسم الله الرحمن الرحيم$/.test(strip(l.first)), 'the basmala is not its own line', l);
  ok(l.rest.trim().length > 0, 'the surah text did not start on the next line', l);
  await page.close();
});

test('B-03: a dhikr that is only the isti\'adha is left alone', async () => {
  const { page } = await open(82);
  const l = await firstLine(page);
  ok(!l.hasBreak, 'a lone isti\'adha was split', l);
  await page.close();
});
