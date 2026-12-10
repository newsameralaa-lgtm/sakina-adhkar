# حزمة الإصدار v28

كل قيمة هنا مقاسة من الالتزام `eea0d4a` على `fix/round2-review` (مش من مجلد الشغل):
`git show eea0d4a:<file> | sha256sum` و`git show eea0d4a:<file> | wc -c`.

الملف | البايتات | SHA-256
---|---|---
index.html | 691931 | 0431284f6ef5a873bf8ca60ebdb43c0f36226417c8ade06cdd0aa84bfdeeccfa
sw.js | 7906 | 8020818f22cc45ee22ebb30aabbe011911602ea31c3859ff15161e10b36cefe1
privacy.html | 25090 | 49aa86f13d0ce14dc4530e36f6a4e4826a7d73e2d63f909f131810647ca59e4f
_headers | 1917 | cb4aef1dfe2cb4ce1ece9c27bc268f85140ef98d9c1cb43f3b7ec94a6bdd9189
manifest.webmanifest | 832 | 39c2ac7d1b61694008495c1b315469cc4e34368e8c4ce615e5b24ad49b730b4b
icon-192.png | 25549 | a566a4192735efb38047334198dfecda781b90b3a17e8f3a4b43553799be4a25
icon-512.png | 98883 | 41eeadcd55733e8377e32589db315106e7d81498646007517ff98961402059fc
icon-maskable-512.png | 121806 | 10d2762595eb852b1e40abfef7cdc738b43320aef8dc140c08244a3d6dc69d7b

## الفروق عن v27 (`402fc86`)

- `meta name="sk-build"`: **v27 -> v28** — ده اللي بيخلي زرار التحديث يعرف إن فيه نسخة جديدة.
- `var Tp`: **"v27" -> "v28"** — نفس الرقم بيظهر في `data-build` على التطبيق.
- `sw.js` `SHELL`: **`sakina-v36` -> `sakina-v37`** — اسم خزنة الهيكل الجديد. الخزنة القديمة بتتمسح بعد الترحيل، ومحتوى المستخدم المنزّل (`sakina-content-v1` و`sakina-qcf-v1` و`sakina-audio-v1`) ما بيتمسحش، وده مغطّى بتست `round3` (S-23/S-25/S-29) على نفس المسار.

## عن الالتزام

الملف ده اتولد بعد `eea0d4a`، فبصمات `index.html` و`sw.js` فوق بتخص الالتزام اللي قبله بدقيقة. البصمات دي هي اللي لازم تتطابق مع اللي الإنتاج بيخدمه. أي تعديل بعد كده على `index.html` أو `sw.js` بيلغيها، ولازم تتقاس من جديد من الالتزام الجديد.
