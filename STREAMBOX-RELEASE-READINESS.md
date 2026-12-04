# STREAMBOX RELEASE READINESS

Date: 2026-12-04 · Candidate: **build 254 / wrapper 3.15 (52) / native 0.240**

## Build results (executed)

| Build | Result | Evidence |
|---|---|---|
| Web (inline scripts) | **3/3 blocks compile** | sb-syntax |
| Web QA gate | **0 failures** (~180 invariants) | tools/qa.js |
| Standard APK (full flavor) | **BUILD SUCCESSFUL** (local `assembleDebug`, both flavors in one run) + CI rebuild on merge | gradle |
| Lite APK (lite flavor) | **BUILD SUCCESSFUL** (same run) | gradle |
| Native Android | **BUILD SUCCESSFUL** (0.240, versionCode 50 frozen) | gradle |
| Party backend | 89/89 server tests + 26/26 parity + deployed hub probe (v2.1 live) | npm test / test-party-parity / live WS |

## Artifact locations (after CI on merge)

- `releases/download/latest/streambox.apk` + `streambox-lite.apk` (rolling)
- Immutable rollback tags: `apk-v3.15` (this), `apk-v3.10`, `apk-v3.05`, `apk-v3.00`, `apk-v2.95`…
- Native: `latest-native/streambox-native.apk` + `native-v0.240`

## Version information

| Component | Version | Notes |
|---|---|---|
| Web / PWA | BUILD_NUM 254 (== version.txt, QA-enforced) | sw cache `streambox-v3` (network-first HTML) |
| Standard APK | 3.15 (code 52) | `com.streambox.app` — identifier unchanged |
| Lite APK | 3.15 (code 52) | `com.streambox.lite` — identifier unchanged |
| Native | 0.240 (code 50 frozen) | unchanged this release |
| Party protocol | v2.1 (`welcome.proto: 2`) | client↔server compatible both directions (tested) |
| Signing | committed `preview.keystore`, stable | unchanged |

## Deployment compatibility

- Client/back-end: compatible (old-client path tested; new-client-on-old-hub gated).
- PWA cache: no migration needed (single versioned cache; network-first HTML guarantees freshness; `version.txt` poll surfaces updates).
- No persistent-data schema changes → My List / Continue Watching / PIN / prefs untouched.

## Release blockers

**None** (application-owned). No unresolved P0/P1.

## Physical-device testing still required (not blockers per the brief's honest-labeling rule; listed for the field checklist)

1. iPhone Safari: orientation refusal path (bounded), keyboard/`interactive-widget`, safe-area, tap grammar.
2. Samsung Internet: full party flow.
3. Android TV box (1–2GB): 120-min session, remote-only party flow, memory ceiling (`dumpsys meminfo`).
4. 30/60/120-min battery/thermal runs, Standard vs Lite.
5. Cross-device party combos (desktop↔phone↔TV) incl. one throttled-network participant.
6. Upgrade install over 3.10 on both APK flavors + persistent-data spot check.

## Rollback instructions

1. Web: revert the release merge on `main` (site redeploys from the branch — immediate).
2. APKs: install `streambox.apk`/`streambox-lite.apk` from `apk-v3.10` (or earlier immutable tags).
3. Native: `native-v0.240` asset.
4. Worker: `npx wrangler rollback` or re-deploy the previous `backend/src` commit (CI deploy is serialized via `worker-deploy`).

## Final release recommendation

**CONDITIONALLY READY.** Every automated acceptance criterion passes with executed evidence (251 behavioral assertions + ~180 static invariants + 7 network profiles + 14 responsive viewports); the only outstanding verification is physical hardware (checklist above), which this environment cannot provide and which is not claimed anywhere in these reports.
