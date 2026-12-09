# NATIVE PERFORMANCE ROOT-CAUSE AUDIT

Date: 2026-12-09 · Branch `perf/native-tv-turbo` · Baseline: native **0.260** (`0eedccf`) → RC **0.270**

## Method
Full-source audit of the native tree (19 Kotlin files) before any change, cross-checked against the previous performance reports (which left the app feeling slow because the big costs were structural, not cosmetic). Every finding below has an exact source reference; every fix is covered by a test or a strengthened QA lock.

## Confirmed bottlenecks (severity-ordered)

| ID | Area | Finding (source) | Why it hurt TV | Fix |
|---|---|---|---|---|
| P-01 | Build | `isMinifyEnabled = false`, no shrinkResources, no proguard (app/build.gradle.kts L68) | 20MB release APK: dex + dead resources on 1-2GB devices = slow install, slow class loading | R8 + resource shrinking + `proguard-rules.pro` (JS bridge/BuildConfig kept) → **20.08MB → 2.97MB (−85%)** |
| P-01b | **Pipeline** | The CI workflow published **`:app:assembleDebug`** (android-native.yml L37) — the "release" APK in every native release WAS a debug build, so R8 could never reach users (found during emulator validation) | Users never received any release optimization | Workflow now builds `:app:assembleRelease` (same preview signing, update-compatible) → **cold start −72%, memory −57% measured on the Google TV emulator** |
| P-02 | Network | `Api.get`: no gzip, no validators, and `conn.disconnect()` in `finally` **destroyed keep-alive pooling** (Api.kt L99-121) | Full uncompressed JSON bodies over TV Wi-Fi; every request opened a fresh socket | gzip + transparent decode, ETag/Last-Modified with zero-body 304 revalidation, disconnect only on failure (JDK pool reuses healthy sockets) |
| P-03 | Player startup | Skip-timing sources strictly sequential: `IntroDb.fetch → aniSkip → imdbId → skipDb` in one IO block (PlayerScreen) | Up to 4 network RTTs added to time-to-first-frame | 3-way `async` (db/ani/sk), merge unchanged; QA lock re-anchored to the parallel shape |
| P-04 | Details | `cert` + `videos` ran **sequentially inside one async** (DetailScreen second-wave) | Trailer/cert info delayed | parallel `certA`/`vidA`, merge-after-core semantics preserved (the 0.88 race fix) |
| P-05 | UI | Caption tick wrote state at a flat **8.3Hz** (`while(true){ pm.capTick = …; delay(120) }`) | Constant recomposition churn on weak TVs even with no cue near | adaptive cadence: 120ms only near live/boundary cues (binary-searched `cueAt`), 400ms quiet — same caption behavior, far fewer writes |
| P-06 | Memory | `mapMemo` + `aniPmDrop` **unbounded**; `respCache` eviction one-entry-per-insert; only `VB_DOC_CACHE` responded to `onTrimMemory` (MainActivity L79-84) | Slow leak during heavy browsing; caches never yielded to playback | bounds (128/256), one-pass bounded eviction, `Api.trimMemory()` keeps only the freshest 24 under pressure |
| P-07 | Background | `warmFeedCaches` polled every 3s during playback and refetched 5 sections (HomeScreen L217+) regardless of device | Background feeds competed with video/audio on 1-2GB TVs | TV Turbo budget gates warming (TURBO: stand down during playback; 10s poll otherwise); start deferred per profile (2.5s → 5s on TURBO) |
| P-08 | Effects | FluidMotion display-rate switching ran on every device via `AUTO` | Optional motion work on boxes that need every ms | `targetRate` returns null under the TURBO profile (stability first; measurements continue, nothing faked) |
| P-09 | Caches | `respCache` 120s TTL with full refetch after expiry | Re-browsing refetched full JSON bodies | conditional revalidation (304 + parsed JSON reuse) |
| P-10 | Instrumentation | **No measurements existed at all** (zero logging in the tree) | "Feels slow" with no numbers - nothing verifiable | `Perf` module (monotonic marks, bounded, sanitized export) + `Turbo` pressure telemetry |

## Verified as already good (audit honesty)
- Home feed rows fetch in parallel (`plan.map{async}`) with incremental painting; stable Lazy keys everywhere; stale-while-revalidate (memory → disk → network) with bounded BrowseCache (6/6).
- Movies and known-language titles auto-boot the WebView at creation (no resolver wait); subtitle chain loads concurrently with video; seek coalescing (450ms); WebView destroyed on swap; focus memoized (`finaleN`); TV already disables image crossfades.
- Startup does no main-thread network; splash overlays a live tree (catalog fetches from t=0).

## Measurement honesty
Machine-side measurements: JVM suites (29/29), build times, and the APK size before/after against the real CI artifact. On-device latency numbers (startup, D-pad, first frame) require hardware — the `Perf` instrumentation ships READY to collect them; status stays PENDING per the rules (see NATIVE-TV-PERFORMANCE-REGRESSION-REPORT.md).
