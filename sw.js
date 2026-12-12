/* سكينة — service worker
   ثلاث خزائن منفصلة:
   • SHELL: ملفات التطبيق وبياناته (بتتغيّر مع كل إصدار)
   • CONTENT: اللي المستخدم نزّله أو فتحه (تفسير، كنوز، تدبر، صفحات المصحف، خطوط)
     وبتفضل عبر التحديثات. لو الإصدار الجديد غيّر شكل الملفات، غيّر اسم CONTENT بس.
   • QCF وAUDIO: خطوط ونصوص صفحات المصحف من مزوّدي القرآن، والتلاوة المنزّلة.
   ملفات التطبيق الأساسية (الهيكل) لو فشلت، التثبيت بيفشل ويتكرر لوحده.
   أي ملف اختياري فشل، التثبيت بيكمّل عادي. */
const SHELL = 'sakina-v65';
const CONTENT = 'sakina-content-v1';
const QCF = 'sakina-qcf-v1';
const AUDIO = 'sakina-audio-v2';

/* لازم ينجحوا، وإلا التثبيت يفشل (والشكل ده أرحم من worker شغّال بلا هيكل) */
const ESSENTIAL = ['./', './index.html'];
/* مفيدين بس مش شرط: الفشل فيهم ما يوقفش التثبيت */
const OPTIONAL = [
  './manifest.webmanifest',
  './privacy',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './pages.json',
  './topics.json',
  './fonts/amiri-sakina-400.woff2',
  './fonts/amiri-sakina-700.woff2',
  './fonts/amiri-quran.woff2',
];

/* كل اللي بيتحفظ في CONTENT: محتوى بيتحمّل عند الاستخدام ويفضل محفوظ */
function isContentPath(p) {
  return /^\/(tafsir|ly|ms)\//.test(p) || /^\/(knuz|tadabbur)\.json$/.test(p) || /^\/fonts\//.test(p);
}
function isAppData(p) {
  return /^\/(quran|pages|topics)\.json$/.test(p);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL);
    /* الهيكل: من غير catch — لو فشل، التثبيت يفشل والـworker ما بيتفعّلش */
    await Promise.all(ESSENTIAL.map((u) => shell.add(u)));
    /* الاختياري: كل واحد لوحده */
    await Promise.all(OPTIONAL.map((u) => shell.add(u).catch(() => null)));
    await self.skipWaiting();
  })());
});

/* ترحيل مرة واحدة: ننقل محتوى المستخدم من خزائن الإصدارات القديمة لـCONTENT
   قبل ما نمسح القديم. لو النقل فشل، بنسيب القديم مكانه ونجرّب في التفعيل الجاي. */
async function migrateContent() {
  const names = await caches.keys();
  const olds = names.filter((n) => /^sakina-v\d+$/.test(n) && n !== SHELL);
  if (!olds.length) return true;
  const content = await caches.open(CONTENT);
  const have = new Set((await content.keys()).map((r) => new URL(r.url).pathname));
  try {
    for (const name of olds) {
      const old = await caches.open(name);
      for (const req of await old.keys()) {
        const p = new URL(req.url).pathname;
        if (!isContentPath(p) || have.has(p)) continue;
        const res = await old.match(req);
        if (!res || !res.ok) continue;
        await content.put(req, res);
        have.add(p);
      }
    }
    return true;
  } catch (e) {
    return false;
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const migrated = await migrateContent();
    /* خزنة التلاوة القديمة (sakina-audio-v1، آية آية) مش بتتحفظ: الإصدار ده
       بيستخدم v2 بس، وسيبة القديمة معناها مساحة مهدورة على جهاز المستخدم. */
    const keep = [SHELL, CONTENT, QCF, AUDIO];
    const names = await caches.keys();
    await Promise.all(names.map((n) => {
      if (keep.includes(n)) return null;
      /* خزائن الإصدارات القديمة بتتمسح بس بعد ترحيل ناجح */
      if (/^sakina-v\d+$/.test(n) && !migrated) return null;
      return caches.delete(n);
    }));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

/* ربط أي كتابة في الكاش بعمر الحدث، وأي استثناء هنا ما يكسرش الرد نفسه */
function keep(event, promise) {
  const safe = Promise.resolve(promise).catch(() => null);
  try { event.waitUntil(safe); } catch (e) {}
  return safe;
}

/* كاش أولًا، وتحديث هادي في الخلفية */
function cached(event, cacheName, key) {
  return (async () => {
    const cache = await caches.open(cacheName);
    const req = key || event.request;
    const hit = await cache.match(req);
    if (hit) {
      keep(event, fetch(event.request).then((r) => (r && r.ok ? cache.put(req, r) : null)).catch(() => null));
      return hit;
    }
    const res = await fetch(event.request);
    if (res && res.ok) await cache.put(req, res.clone()).catch(() => null);
    return res;
  })();
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  /* فحص التحديث لازم يشوف الشبكة، مش نسخة الكاش */
  if (request.headers.get('x-sk-update')) {
    event.respondWith(fetch(request).catch(() => Response.error()));
    return;
  }

  /* التلاوة: الملفات المحمّلة بتتقرأ من خزنة AUDIO (فتشتغل من غير نت)،
     والبث العادي بيعدّي للشبكة من غير تخزين. التخزين بقى بيحصل بس لما
     المستخدم يطلب تحميل سورة — عشان مساحة الجهاز تفضل تحت إيده. */
  if (url.hostname === 'cdn.mp3quran.net' || url.hostname === 'cdn.islamic.network' || url.hostname === 'everyayah.com') {
    event.respondWith((async () => {
      const cache = await caches.open(AUDIO);
      const hit = await cache.match(event.request);
      if (hit) return hit;
      return fetch(event.request);
    })());
    return;
  }

  if (url.origin !== self.location.origin) {
    if (url.hostname !== 'verses.quran.foundation' && url.hostname !== 'api.quran.com') return;
    /* خطوط QCF ونص الصفحات: بتتحمّل مرة وتفضل محفوظة */
    event.respondWith(cached(event, QCF));
    return;
  }

  const isHTML = request.mode === 'navigate' || /\.html?$/i.test(url.pathname) || url.pathname === '/';
  if (isHTML) {
    /* فتح /privacy ما يستبدلش نسخة التطبيق الأوفلاين */
    const shellRoute = url.pathname === '/' || url.pathname === '/index.html';
    const offline = /^\/privacy(\.html)?$/.test(url.pathname) ? './privacy' : './index.html';
    event.respondWith((async () => {
      const cache = await caches.open(SHELL);
      const shell = (await cache.match(offline)) || (await cache.match('./')) || (await cache.match('./index.html'));
      const net = fetch(request, { cache: 'no-store' }).catch(() => null);
      if (shell) {
        /* الهيكل محفوظ: بنستنى الشبكة ٨٠٠ مللي وبعدها بنقدّم المحفوظ فورًا،
           والتحديث بيكمل في الخلفية. */
        const raced = await Promise.race([net, new Promise((res) => setTimeout(() => res(null), 800))]);
        if (raced && raced.ok) {
          if (shellRoute) await cache.put('./index.html', raced.clone()).catch(() => null);
          return raced;
        }
        keep(event, net.then((r) => (shellRoute && r && r.ok ? cache.put('./index.html', r.clone()) : null)).catch(() => null));
        return shell;
      }
      const response = await net;
      if (!response) return Response.error();
      if (shellRoute && response.ok) await cache.put('./index.html', response.clone()).catch(() => null);
      return response;
    })());
    return;
  }

  /* محتوى المستخدم في خزنة المحتوى اللي بتفضل عبر التحديثات */
  if (isContentPath(url.pathname)) {
    event.respondWith(cached(event, CONTENT));
    return;
  }

  /* بيانات التطبيق وباقي الملفات */
  event.respondWith(cached(event, SHELL));
});
