import test from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, openApp, navTo, sleep } from './helpers.mjs';

/* المحراب: النص الطويل بيفضل جوّه القوس.
   - جسم المحراب بيتحرّك (overflow-y:auto) وبيبدأ من فوق (justify-content:flex-start)،
     فالسطر الأول ما بيتقصّش من فوق زي ما كان بيحصل لما كان متوسّط.
   - السطر الأول من الذكر جوّه الجسم، والجسم كله جوّه القوس.
   - مؤشر «فيه باقي تحت» (data-more-below) بيظهر لما يكون فيه كلام مخفي،
     وبيختفي لما توصل لآخر النص، وما بيظهرش خالص في ذكر قصير.

   الفحص الشامل لكل الـ١٣٦ شاشة على ٣٩٠ و٣٢٠ اتعمل بسكربت المسح
   (scan-chapters) وقت التنفيذ: 136/136 نضيفة على العرضين. اللي هنا عيّنة
   ثابتة سريعة للـCI: الفصل ٢٥ (أطول ذكر في المسح) + فصول متنوّعة + آخر فصل. */

const SAMPLE = [0, 1, 5, 25, 60, 95, 120, 135];

const probe = (page) => page.evaluate(() => {
  const app = document.querySelector('.sk-app');
  if (app.getAttribute('data-screen') !== 'chapter') return { fail: 'not-chapter' };
  const arch = document.querySelector('.sk-arch');
  const body = document.querySelector('.sk-arch-body');
  const d = document.querySelector('.sk-dhikr');
  const cs = getComputedStyle(body);
  const ab = arch.getBoundingClientRect();
  const bb = body.getBoundingClientRect();
  const db = d.getBoundingClientRect();
  return {
    overflowY: cs.overflowY,
    justify: cs.justifyContent,
    arch: { t: ab.top, b: ab.bottom },
    body: { t: bb.top, b: bb.bottom },
    dhikrTop: db.top,
    scrollTop: body.scrollTop,
    scrollH: body.scrollHeight,
    clientH: body.clientHeight,
    cue: arch.getAttribute('data-more-below'),
    title: (document.querySelector('.sk-dhikr-title') || {}).textContent || '',
  };
});

test('النص الطويل بيتحرّك جوّه المحراب، ومؤشر «فيه باقي» بيظهر ويختفي صح', async () => {
  const srv = await serve();
  const browser = await launch();
  const { page, errors } = await openApp(browser, srv.url, { width: 390, height: 844 });
  await navTo(page, 'list');
  await sleep(500);

  const total = await page.evaluate(() => document.querySelectorAll('.sk-chapter').length);
  assert.ok(total >= 100, 'لازم كل فصول الأذكار تظهر في القائمة');

  let scrolled = 0;
  for (const i of SAMPLE) {
    assert.ok(i < total, `الفصل ${i} مش موجود`);
    await page.evaluate((i) => { document.querySelectorAll('.sk-chapter')[i].click(); }, i);
    await sleep(300);
    const s = await probe(page);
    assert.ok(!s.fail, `الشاشة ${i} مش شاشة ذكر`);
    const label = `شاشة ${i} (${s.title})`;

    assert.equal(s.overflowY, 'auto', `${label}: جسم المحراب لازم يكون قابل للتحريك`);
    /* كروم الجديد بيرجّع flow-start بدل flex-start لما الجسم يبقى مش flex container،
       والمهم إن المحاذاة بتبدأ من فوق مش متوسّطة */
    assert.ok(['flex-start', 'flow-start', 'start', 'normal'].includes(s.justify),
      `${label}: الجسم لازم يبدأ من فوق مش متوسّط (justify-content: ${s.justify})`);

    /* السطر الأول مش مقصوص من فوق، والجسم كله جوّه القوس */
    assert.ok(s.dhikrTop >= s.body.t - 1, `${label}: أول الذكر فوق بداية الجسم (${s.dhikrTop} < ${s.body.t})`);
    assert.ok(s.body.t >= s.arch.t - 1, `${label}: الجسم طالع فوق القوس`);
    assert.ok(s.body.b <= s.arch.b + 1, `${label}: الجسم نازل تحت القوس`);

    const more = s.scrollH > s.clientH + 2;
    if (more) {
      scrolled++;
      assert.equal(s.cue, '1', `${label}: فيه كلام مخفي تحت ولازم يظهر مؤشر «فيه باقي»`);
      if (scrolled === 1) {
        /* نوصل لآخر النص: المؤشر لازم يختفي وآخر النص يبان جوّه القوس */
        await page.evaluate(() => { const b = document.querySelector('.sk-arch-body'); b.scrollTop = b.scrollHeight; });
        await sleep(250);
        const e = await probe(page);
        assert.ok(e.scrollTop > 0, `${label}: الجسم ما اتحركش`);
        assert.equal(e.cue, '0', `${label}: المؤشر لازم يختفي عند آخر النص`);
        assert.ok(e.dhikrTop < e.body.b, `${label}: آخر النص مش ظاهر جوّه القوس`);
      }
    } else {
      assert.equal(s.cue, '0', `${label}: ذكر قصير مالوش مؤشر «فيه باقي»`);
    }

    /* نرجع لفهرس الأبواب قبل الفصل اللي بعده */
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('.sk-app[data-screen="chapter"] button')]
        .find((x) => /رجوع|إغلاق|خروج/.test(x.getAttribute('aria-label') || '')) || document.querySelector('.sk-back,.sk-x');
      if (b) b.click();
    });
    await sleep(220);
  }

  assert.ok(scrolled >= 1, 'لازم يكون فيه على الأقل ذكر طويل واحد بيتحرّك');
  assert.deepEqual(errors, []);
  await browser.close();
  await srv.close();
});
