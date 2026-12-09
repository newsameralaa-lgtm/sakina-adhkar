const CACHE = 'sakina-v34';
const AUDIO = 'sakina-audio-v1';
const QCF = 'sakina-qcf-v1';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './quran.json', './pages.json'];
ASSETS.push('./topics.json');
ASSETS.push('./privacy.html');

/* a new build takes over at once instead of waiting for every tab to close */
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE)
            /* ملف واحد فشل (أيقونة مثلًا) ما يوقفش التثبيت كله */
            .then((cache) => Promise.all(ASSETS.map((a) => cache.add(a).catch(() => null))))
            .then(() => self.skipWaiting()),
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== QCF && k.indexOf('sakina-audio') !== 0).map((k) => caches.delete(k))))
            .then(() => self.clients.claim()),
    );
});

self.addEventListener('message', (event) => {
    if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

/* الـHTML بس هو اللي بيجي من الشبكة الأول (عشان التحديث يبان فورًا).
   كل الملفات الثابتة (JSON المصحف والصفحات والصور والخطوط) cache-first،
   وفي نفس الوقت بتتحدّث في الخلفية لو النت متاح. */
self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    /* تلاوة محفوظة أوفلاين: بتتقدم من الكاش من غير نت */
    if (url.hostname === 'cdn.islamic.network' && url.pathname.indexOf('/quran/audio/') === 0) {
        event.respondWith(
            caches.open(AUDIO).then((cache) => cache.match(request)).then((hit) => hit || fetch(request)),
        );
        return;
    }
    if (url.origin !== self.location.origin) {
        if (url.hostname !== 'verses.quran.foundation' && url.hostname !== 'api.quran.com') return;
        /* خطوط QCF ونص الصفحات: بتتحمّل مرة واحدة وتفضل محفوظة على الجهاز */
        event.respondWith(
            caches.open(QCF).then((cache) => cache.match(request).then((hit) => {
                const net = fetch(request).then((response) => {
                    if (response && response.ok) cache.put(request, response.clone());
                    return response;
                }).catch(() => hit);
                return hit || net;
            })),
        );
        return;
    }

    const isHTML = request.mode === 'navigate' || /\.html?$/i.test(url.pathname) || url.pathname === '/';
    if (isHTML) {
        /* خانة الـapp-shell بتتكتب من مسار التطبيق نفسه بس. فتح /privacy أو أي
           صفحة HTML تانية مابيستبدلش النسخة الأوفلاين من التطبيق. */
        const shell = url.pathname === '/' || url.pathname === '/index.html';
        const offline = /^\/privacy(\.html)?$/.test(url.pathname) ? './privacy.html' : './index.html';
        event.respondWith(
            fetch(request, { cache: 'no-store' })
                .then((response) => {
                    /* صفحة خطأ ٥٠٠ ما تتخزّنش وتتقدّم أوفلاين */
                    if (shell && response && response.ok) {
                        const copy = response.clone();
                        caches.open(CACHE).then((cache) => cache.put('./index.html', copy));
                    }
                    return response;
                })
                .catch(() => caches.match(offline).then((hit) => hit || caches.match('./index.html'))),
        );
        return;
    }

    /* stale-while-revalidate: الكاش فورًا، وتحديث هادي في الخلفية */
    event.respondWith(
        caches.match(request).then((hit) => {
            const refresh = fetch(request).then((response) => {
                if (response && response.ok) {
                    const copy = response.clone();
                    caches.open(CACHE).then((cache) => cache.put(request, copy));
                }
                return response;
            }).catch(() => hit);
            return hit || refresh;
        }),
    );
});
