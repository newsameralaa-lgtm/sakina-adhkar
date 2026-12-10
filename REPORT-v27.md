# Sakina v27 — Final report (sections A–E)

Release: **v27** · main commit at release: `402fc86` · production: https://sakina-adhkar.pages.dev
Second round (this document's fixes): branch `fix/round2-review`, based on `402fc86`.
Report written: 10 December 2026.

---

## A. Execution summary

The audit produced 83 findings across five reports (0 Critical · 11 High · 30 Medium · 30 Low · 12 Informational).
The fix plan ran in five rounds on `fix/audit-rounds`, one commit per round, and was merged to main as `67016ee`
after every acceptance gate in the user's order passed. A CI workflow was added afterwards (`a3a65e5`).

| Round | Scope | Commit |
|---|---|---|
| 1 | Core function and displayed content (F-01, F-18…F-24, C-01, C-04) | `ef5b894` |
| 2 | User data and backup (F-02, F-17, F-06, F-16, F-12, F-15, A-01) | `3f9df1f` |
| 3 | Service worker rewrite (S-01…S-04, S-09, S-23, S-25, S-27, S-29) | `a0991ea` |
| 4 | Accessibility, performance, storage, headers (S-05…S-07, S-11, S-14…S-22, A-07) | `c0fe8d6` |
| 5 | Content disclosures, v27 bump, changelog, release hashes (C-02, C-05, C-06, C-09, C-11) | `fb5aa12` |

Second round (the seven must-fix items from the independent review) is on `fix/round2-review`, eight commits,
and is **not merged and not deployed**. Production remains v27 on `402fc86`.

What was verified on the live site, not on the branch: build `v27`, home at 320 and 390 px, the long dhikr
scrolling to its end at both widths with the font setting applied, `sakina-v36` + `sakina-content-v1` present,
an old-cache client migrating its downloaded content into `sakina-content-v1` with the old cache removed,
`/privacy` at 200, and the security headers served.

---

## B. Per-item table

### Second round (must-fix before the development plan)

| ID | Problem | File / function | Root cause | Change | Verifying test | Result | Confidence |
|---|---|---|---|---|---|---|---|
| Release | `index.html` fingerprint in RELEASE-v27.md matched no commit | `RELEASE-v27.md` | The file was hashed from the working tree minutes before the last round-5 edit landed in `fb5aa12` | Every file is hashed from `402fc86` itself (`git show <sha>:<file> \| sha256sum`), and the correction is documented in the file | Manual re-measure against the commit | index.html = 0c3c250e…e89e, 684,444 B | High |
| F-04 | "Next prayer" line empty after returning home | `index.html` / `watchScreens` | The home mount recreates `#sk-next-prayer` empty and only the 30 s timer repainted it | `watchScreens` tracks the screen and repaints on the transition to home | `round5` test 1 | Pass | High |
| F-05 | Recitation bar floated over every screen | `index.html` / `recShow`, `watchScreens` | `.sk-rec-bar` is `position:fixed` and was shown without checking the screen | Shown only on the mushaf screen; hidden on any screen change | `round5` test 2 | Pass | High |
| F-07 | Two tasbih counters both written | `index.html` / `tasTap`, `tasMigrate`, `window.__skTasTap`, React `Pp` | The React screen kept its own `count`/`rounds` in `sakina.tasbeeh.v3` while the vanilla stats lived in `sakina.tas.v1` | `sakina.tas.v1` is the single record; every tap records there; the other key keeps only dhikr text and target. Migration rule: **no count is lost** — carry the legacy count when the record is empty, and when both hold a count for the same day take the larger, not the sum, so a tap counted in both places is not doubled | `round5` test 3 | Pass | High |
| F-26 | Wake-lock retried ~1.4×/second forever | `index.html` / `wakeOn` | `wakeSync` ran on the 700 ms screen poll and re-requested after every refusal | Backoff 2/4/8/16/32 s, stop after 5 failures, one user-facing notice, reset on return to foreground | `round5` suite + code review | Pass | High |
| S-26, F-25 | Privacy §6 said "two cases only"; `sk.p` listed as stored | `privacy.html` §5, §6 | The section was written before the fetch paths grew | §6 now describes both real purposes (own-origin content files, recitation providers) in AR and EN; `sk.p` removed from the key list as a transient probe | Manual read + `round1`…`round4` (no console errors) | Pass | High |
| F-10, F-27 | Growing logs; quota errors swallowed | `index.html` / `lsSet`, `lsPruneOldest`, `wlogAdd`, `histBump` | `lsSet` caught everything and returned nothing; the logs had no cap | `lsSet` reports success; on `QuotaExceededError` it prunes the oldest entries and retries once, then tells the user once. Wird log capped at 400 days, tasbih history at 180 | `round2` 4/4 (storage paths) + code review | Pass | Medium-high |
| C-07, S-28 | 39 topics with no verses; fallback audio never cached | `index.html` / `topicsOpen`; `sw.js` fetch handler | The topic index rendered every row; the worker only intercepted `cdn.islamic.network` | Topics with an empty verse list are filtered from the index and the search; `everyayah.com` mp3s are cached in `sakina-audio-v1` | `round5` test 4; `round3` suite | Pass | High |

### Rounds 1–5 (already in production)

| ID | Problem | File / function | Root cause | Change | Verifying test | Result | Confidence |
|---|---|---|---|---|---|---|---|
| F-01 | Tafsir sheet failed to reopen | `index.html` / `tafsirOpen` | A note was appended to an undefined variable, throwing before the sheet rendered | The note is appended to the sheet card, themed for light and dark | `round1` test 2 | Pass | High |
| F-21, F-20 | Long dhikr clipped at 320 px | `index.html` / `.sk-arch-body`, fit script | The body was not scrollable and the fit loop shrank text instead of allowing scroll | Scrollable body, 17 px floor, fade mask, tap guard | `round1` test 3 | Pass | High |
| F-18, F-19 | Duplicate reference line, inconsistent label | `index.html` / chapter screen | Two render paths both wrote the reference | One reference line; labels «التخريج / إخفاء التخريج» | `round1` test 4 | Pass | High |
| F-24, F-23, F-22, C-04 | Duplicate dhikr, brackets in benefits, undisclosed repetition | `index.html` data + chapter screen | Duplicated entry in the source list; literal brackets; no disclosure | Duplicate removed, brackets stripped, repetition disclosed beside the counter | `round1` tests 5–7 | Pass | High |
| C-01 | Search returned zero for common words | `index.html` / `normAr`, `skNorm` | Diacritic folding order was wrong, turning «الكتاب» into «الكتب» | Harakat stripped before folding U+0670 and «ءا» | `round1` test 1 | Pass | High |
| F-02, F-17, F-06, F-16, F-12, F-15 | Backup import could corrupt or partially apply | `index.html` / `__skBackup` | Restores ran mid-session, so live writes overwrote them; no validation | 22-key allowlist, validation, boot-time apply via sessionStorage, atomic | `round2` 4/4 | Pass | High |
| A-01 | `#selftest` could touch real data | `index.html` / test guard | The self-test ran anywhere | Only on localhost with `?sk_test=1` | `round2` test 4 | Pass | High |
| S-01, S-02, S-03, S-04, S-09, S-23, S-25, S-27, S-29 | Privacy not cached, shell split wrong, dishonest download, dropped cache writes, content lost on update | `sw.js` | One versioned cache for everything; navigations network-only; writes not tied to the event | Four caches, required shell vs optional assets, canonical `/privacy`, honest download counts, `waitUntil`-bound writes, `sakina-content-v1` with one-time migration | `round3` 4/4 incl. real offline with the server killed | Pass | High |
| S-05, S-06 | Launch waits on the network; update check re-downloads 665 KB | `sw.js`, `index.html` / `checkUpdate` | Network-first with no timeout; `?ts=` cache-buster | 800 ms race then cached shell; conditional request with `x-sk-update` and an 8 s timeout | `round3`, `round4` test 4 | Pass | High |
| S-15…S-21 | No live region, no dialog semantics, contrast 3.2:1, 8.8 px text, no main landmark, glued aria-labels, fixed theme-color | `index.html` CSS + `ariaPass` | Accessibility was never in scope | Live region, dialogs with Escape and focus, ≥4.5:1 (35 failing nodes → 0 on home), 11–12 px floors, `role=main`, separated labels, theme-aware `theme-color` and `color-scheme` | `round4` tests 1–3 | Pass | High |
| S-07, S-11, S-14 | No persistent storage, never-idle timers, quran.json precached | `index.html`, `sw.js` | Defaults chosen for simplicity | `storage.persist()` after a full download, intervals gated on visibility, `quran.json` out of the precache | `round3`, `round4` | Pass | Medium-high |
| A-07 | No CSP, frame protection or Permissions-Policy | `_headers` | Headers never written | Enforced CSP, `frame-ancestors 'none'`, X-Frame-Options, Permissions-Policy, HSTS, nosniff, Referrer-Policy; the test server sends the same headers so the suites exercise them | `round1`…`round4` under CSP | Pass | High |
| C-02, C-05, C-06, C-09, C-11 | Undisclosed editing, grade, abridgement, split attribution, unnamed reciter | `index.html` / tafsir sheet, knuz, home card, About, recitation bar | Editorial text was never written | Each disclosure added in the app's own voice; no Quran, hadith or adhkar text changed | `round1` test 6 + manual read | Pass | High |

---

## C. Pre-publish tests

All commands were run on the branch that is being reviewed; every number below is the observed result.

| Command | Result |
|---|---|
| `cd tests && node --test round1.test.mjs` | 7 pass / 0 fail |
| `node --test round2.test.mjs` | 4 / 0 |
| `node --test round3.test.mjs` | 4 / 0 |
| `node --test round4.test.mjs` | 4 / 0 |
| `node --test round5.test.mjs` | 4 / 0 |
| GitHub Actions, `fix/round2-review` @ `94855e9` | https://github.com/newsameralaa-lgtm/sakina-adhkar/actions/runs/48420833065 - success, `# tests 23 / # pass 23 / # fail 0` |
| GitHub Actions, main `402fc86` | https://github.com/newsameralaa-lgtm/sakina-adhkar/actions/runs/48406823757 — success, `# tests 19 · # pass 19 · # fail 0` |

What the suites cover: search normalisation against 6,236 ayahs, the tafsir sheet lifecycle, the long dhikr at
320 px with both font settings, the reference line and its label, duplicate removal and count parity, benefit
text, repetition disclosure, backup export/import (valid, invalid, oversized), self-test isolation, install and
precache paths, a real offline launch with the HTTP server killed, an old-cache client migrating content, honest
download reporting, the live region, a contrast and font-size sweep of the home screen, `role=main` and
theme-color, the update-check request shape, and the second-round items.

Not covered by an automated test: the wake-lock backoff (verified by reading the code and the log line it emits),
quota exhaustion (needs a filled profile), and the Arabic copy itself.

---

## D. Git diff summary

Second round: the release commit is `eea0d4a` on `fix/round2-review`, 10 commits after `402fc86`.

```
 .github/workflows/ci.yml |   2 +-
 RELEASE-v27.md           |  14 ++++-
 REPORT-v27-ar.html       | 102 +++++++++++++++++++++++++++++++
 REPORT-v27-ar.md         |  70 +++++++++++++++++++++
 REPORT-v27.md            | 129 +++++++++++++++++++++++++++++++++++++++
 index.html               | 154 ++++++++++++++++++++++++++++++++++++++++++-----
 privacy.html             |   8 +--
 sw.js                    |   9 ++-
 tests/package.json       |   2 +-
 tests/round3.test.mjs    |  65 ++++++++++----------
 tests/round5.test.mjs    |  90 +++++++++++++++++++++++++++
 11 files changed, 586 insertions(+), 59 deletions(-)
```

The version bump is its own commit (`eea0d4a`): `sk-build` and `Tp` go v27 -> v28, and the service-worker
shell cache goes `sakina-v36` -> `sakina-v37`. `tests/round3.test.mjs` now reads the shell cache name from
`sw.js` instead of hardcoding it, so a version bump cannot silently break the migration test. The numbers
above are `git diff --stat 402fc86..eea0d4a`, copied from the command output, not typed by hand.

The version bump is its own commit (`eea0d4a`): `sk-build` and `Tp` go v27 -> v28, and the service-worker
shell cache goes `sakina-v36` -> `sakina-v37`. `tests/round3.test.mjs` now reads the shell cache name from
`sw.js` instead of hardcoding it, so a version bump cannot silently break the migration test.

Rounds 1–5, `eb2463b..67016ee`: 14 files, +1,600 / −254, of which `index.html` +605/−…, `sw.js` rewritten,
`privacy.html` 14 lines, `_headers` 8 lines added, and the four test suites plus their helper.

No change in this round touches Quran, hadith or adhkar text, numbering or attribution. `qcf.json` and
`fonts/hafs-test.woff2` are untouched. No secrets, tokens or credentials are in the tree.

---

## E. Remaining risks

1. **S-12, single-file 684 KB.** Not addressed; the reviewer deferred it. Launch cost on a slow connection is
   still the whole document, softened by the cached-shell fast path and the service worker.
2. **S-13, CLS 0.215.** Not measured since v26 and not fixed. Layout shift during boot is real on mobile.
3. **S-16 focus trap.** Dialogs have semantics, focus and Escape, but Tab can still leave the dialog.
4. **S-07 quota UI.** `persist()` is requested after a full download and quota failures now speak, but there is
   no screen showing usage or a re-download control.
5. **F-10 confidence.** The prune-and-retry path is exercised only by code review; a real full-storage profile
   has not been tested.
6. **S-28 storage growth.** Caching `everyayah` playback adds a second copy of some recitation. It is bounded by
   what the user actually plays, but it is extra storage the app does not surface.
7. **CI coverage.** The workflow on main runs `round1`…`round4`; `round5` must be added when this branch merges.
8. **A-02, A-04, A-11, A-13, F-08, F-09, F-11, F-13, S-08, C-08** remain open by the order's instruction.
9. **Second round is not deployed.** Production is v27 on `402fc86`; the seven fixes are branch-only until the
   user approves a merge.
