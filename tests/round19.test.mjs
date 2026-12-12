import test from 'node:test';
import { serve, launch, openApp, navTo, sleep, ok } from './helpers.mjs';

let srv, browser;
test.before(async () => { srv = await serve(); browser = await launch(); });
test.after(async () => { await browser.close(); await srv.close(); });

/* قفل الشاشة بيتبني على navigator.wakeLock. الاختبار بيحط نسخة مزيفة
   بتعدّ الطلبات والتحرير، عشان نتأكد إن القفل ماسك واحد بس وبيترجع. */
const WAKE_STUB = () => {
  const w = { requests: 0, releases: 0, active: 0, type: '', sentinel: null };
  window.__wake = w;
  const make = () => {
    const s = {
      released: false,
      addEventListener() {},
      release() {
        if (s.released) return Promise.resolve();
        s.released = true;
        w.releases++;
        w.active--;
        return Promise.resolve();
      },
    };
    return s;
  };
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: {
      request(type) { w.requests++; w.type = type; w.active++; w.sentinel = make(); return Promise.resolve(w.sentinel); },
    },
  });
};

async function openMushaf(page) {
  await navTo(page, 'quran');
  await page.waitForSelector('.sk-ms', { timeout: 20000 });
  await sleep(400);
}
const wake = (page) => page.evaluate(() => ({ ...window.__wake, sentinel: undefined }));
const setVis = (page, state) => page.evaluate((s) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
  document.dispatchEvent(new Event('visibilitychange'));
}, state);

test('W-01: opening the mushaf holds the screen awake, once, and releases it on exit', async () => {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.evaluateOnNewDocument(WAKE_STUB);
  await page.goto(srv.url + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction("document.querySelector('.sk-nav-item')", { timeout: 15000 });
  await sleep(500);

  ok((await wake(page)).requests === 0, 'a wake lock was taken before the mushaf opened');

  await openMushaf(page);
  let w = await wake(page);
  ok(w.requests === 1, 'the mushaf did not take the screen wake lock', w);
  ok(w.type === 'screen', 'wake lock type is not screen', w);
  ok(w.active === 1, 'more than one wake lock is held', w);

  /* أي إعادة تقييم للقفل وهي شغالة ما تعملش طلب تاني (تسريب) */
  await setVis(page, 'visible');
  await page.evaluate(() => window.__skOpen('mushaf'));
  await sleep(300);
  w = await wake(page);
  ok(w.requests === 1, 'the wake lock was requested again while it was already held', w);
  ok(w.active === 1, 'a second wake lock leaked', w);

  /* تاب تاني: القفل بيترجع، والرجوع بيرجّعه تاني */
  await setVis(page, 'hidden');
  await sleep(150);
  w = await wake(page);
  ok(w.active === 0 && w.releases === 1, 'the wake lock stayed held while the tab was hidden', w);
  await setVis(page, 'visible');
  await sleep(300);
  w = await wake(page);
  ok(w.requests === 2 && w.active === 1, 'the wake lock was not taken again when the tab came back', w);

  /* الخروج من المصحف بيرجّع القفل */
  await page.evaluate(() => history.back());
  await page.waitForFunction("!document.querySelector('.sk-ms') || document.querySelector('.sk-ms').getBoundingClientRect().width === 0", { timeout: 8000 });
  await sleep(300);
  w = await wake(page);
  ok(w.active === 0, 'the wake lock is still held after leaving the mushaf', w);
  ok(errors.length === 0, 'console/page errors while opening and closing the mushaf', errors);
  await page.close();
});

test('W-02: a browser without the wake lock API opens the mushaf silently', async () => {
  const page = await browser.newPage();
  await page.setViewport({ width: 320, height: 720, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, get: () => undefined });
  });
  await page.goto(srv.url + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction("document.querySelector('.sk-nav-item')", { timeout: 15000 });
  await openMushaf(page);
  const toast = await page.evaluate(() => document.querySelectorAll('.sk-rec-toast').length);
  ok(errors.length === 0, 'a browser without wakeLock raised errors', errors);
  ok(toast === 0, 'a browser without wakeLock showed a warning toast', toast);
  await page.close();
});
