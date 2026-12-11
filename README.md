<div align="center">

# StreamBox

**Fast, free movies & TV shows — one codebase, three screens.**

[![Build](https://github.com/dazoarmando29/streambox/actions/workflows/android-apk.yml/badge.svg)](https://github.com/dazoarmando29/streambox/actions/workflows/android-apk.yml)
[![Latest release](https://img.shields.io/github/v/release/dazoarmando29/streambox?include_prereleases&label=apk&color=14b8a6)](https://github.com/dazoarmando29/streambox/releases/tag/latest)

**Live site:** https://dazoarmando29.github.io/streambox/

*By **dazzo** — [@dazoarmando29](https://github.com/dazoarmando29)*

</div>

---

## Catalog

- Trending, popular & top-rated rows powered by TMDB, with a rotating billboard hero (`#1 Trending` badge, rating, overview, one-tap Watch)
- Search overlay with recent searches and instant results
- Genre browsing for movies, TV & anime with load-more
- PIN-locked 18+ filter: adult titles vanish from every list until an adult unlocks them
- Detail modal with remote-friendly season / episode steppers — no dropdowns anywhere
- Continue Watching with resume points, progress bars and one-tap remove, plus My List
- Mislabel guard: warns before you waste 20 minutes on the wrong cut of 16 famous remake/original pairs, with a Wrong-version jump
- Official-trailer fallback for every title

## AI Cinema & Short Dramas

Two catalog-native sections (their own nav entries: **AI Cinema** / **Dramas**)
for AI-generated movies, fantasy, sci-fi, horror, animation, mythology,
series, short films and vertical short-form drama - each with a category tab
strip (Featured / AI Movies / Fantasy / ... / AI Series / Short Films for AI
Cinema; Trending / Latest / Fantasy / Romance / Revenge / Reincarnation /
Supernatural / Historical / Comedy / Mystery / Action for Short Dramas).

- **Modular provider adapters** normalize every upstream into one content
  model (`xid / provider / title / synopsis / art / genres / date / runtime /
  language / episodes / playback sources / subtitles / license / capabilities`)
  - a new provider is one adapter + one row/tab config. Duplicate detection
  collapses one original video across providers; a failing provider trips a
  circuit breaker and can never take a page down.
- **Ad-free by construction**: playback happens ONLY through our own native
  `<video>` (authorized MP4 / WebM / HLS with Range seeking). Streambox
  never embeds remote player pages, never sandboxes players, and carries no
  ads of any kind. Sources that cannot play ad-free inside the app are
  labeled and handed off to their original site in a new tab - never
  embedded, never stripped of their own protections.
- **Vertical short-drama player**: 9:16 stage, swipe up/down episode
  navigation, prev/next + episode drawer, auto-next countdown, resume,
  fullscreen, PiP, speed, quality (when an item ships multiple encodes),
  subtitles (when a real VTT track exists), buffering + error recovery.
- **Watch Party native**: the player registers in the party adapter registry
  (`xsrc`, full play/pause/seek/rate sync over the existing room protocol);
  rooms carry provider content ids, every participant resolves their own
  authorized source from the shared id, and only native sources can open a
  party (external hand-offs hide the door instead of faking sync).
- **Search + user features**: global search merges catalogue + provider
  results with chips (Movies / TV / AI Cinema / Short Dramas / Plays-here /
  provider / genre / language / year); Continue Watching, My List, watch
  history and resume points use the same stores as the TMDB catalogue.

### Content providers (verified live, see `backend/test-extra.mjs`)

| Provider | Class | Playback | Auth | Notes |
|---|---|---|---|---|
| **Internet Archive** | Fully compatible | Native MP4/WebM/HLS (206 + Accept-Ranges verified) | none | Public-domain + CC items; license surfaced per title; faststart derived encodes preferred for instant startup |
| **Hollywood.AI** | Metadata only | External hand-off to the original upload | none | Free public agent API (`/api/agent/search`, `/title`, `/changes`); curated AI cinema + vertical drama catalog |
| **YouTube Data API v3** | Requires configuration | External hand-off (never embedded) | `YOUTUBE_API_KEY` | Discovery + metadata only; embeddable videos; tutorials/reactions/tool reviews filtered server-side |
| AITube | Rejected | - | paid | REST API is Creator/Pro-only ($16+/mo); playback rights unclear |
| DramaBos | Rejected | - | - | Documented endpoints 404; re-serves commercial drama apps without authorization |
| APIShort / DramaAPI | Rejected | - | paid | Unofficial re-hosts of commercial short-drama apps; DramaAPI is trial-then-$15/mo |

### Watch Party + AI Cinema / Short Dramas

Watch Parties work over the SAME room protocol and infrastructure as movies
and TV - no parallel system. What the integration adds:

- **Provider content in rooms**: `content` / queue messages carry
  provider-scoped ids (`ia:<identifier>`, `hollywood:<slug>`,
  `youtube:<11-char>`) alongside integer TMDB ids; both server copies
  (`party-server/protocol.js` for self-host, `backend/src/party.js` for the
  Worker Durable Object) validate them with one shared normalizer.
- **Every participant resolves its own source**: rooms exchange only content
  and episode identifiers - each client fetches its own authorized stream and
  plays it natively. No media, URLs, or credentials ever cross the server.
- **Full sync for native playback**: the player registers in the adapter
  registry as `xsrc` (play / pause / seek / rate), so the existing sync math
  (timestamp-based expected position, rate nudges below 0.2s drift, hard
  seeks above 1.5s, cooldown against correction loops, readiness-gated
  episode transitions, buffering holds) runs unchanged.
- **Episode changes synchronize**: a host/controller switching episodes bumps
  the shared session version; everyone reloads the same episode and lands on
  the room timeline together (late joiners included).
- **Permissions**: host/co-host drive everything; guests need `allowControl`
  plus the granular `perms.episode` switch for episode changes. Host
  succession hands control over when the host leaves.
- **Honest gating**: sources that cannot sync (external hand-offs) hide the
  Watch Party door instead of faking it. Public/private rooms, invite links
  (`?party=CODE`), chat, reconnection and host transfer all work as before.

Test it: `node --test party-server/test/party-provider.test.js` (provider
content end-to-end) and `node --test party-server/test/party.test.js`
(protocol core) - both suites run the real server over real WebSockets.

### Environment variables (Worker secrets - see `backend/.env.example`)

```sh
npx wrangler@3 secret put TMDB_API_KEY     # existing catalog proxy
npx wrangler@3 secret put YOUTUBE_API_KEY  # optional: YouTube discovery rows
```

Everything else (Internet Archive, Hollywood.AI) is keyless and works with a
bare deploy. Without `YOUTUBE_API_KEY` the app runs fine: YouTube rows show an
honest "not configured" note.

### Backend + tests

```sh
cd backend && npm run check          # worker syntax
node backend/test-extra.mjs          # live provider contract tests
node tools/extra-ui-test.js          # UI module contract tests (stubbed DOM)
node tools/extra-smoke.js            # headless-Edge smoke: tabs/detail/player/search
node tools/qa.js                     # full QA gate (CI)
node tools/responsive-test.js        # phone..4K overflow + target geometry
node tools/click-test.js             # dead-click regression
node party-server/test/party.test.js # Watch Party protocol suite
```

## Player

- Netflix-grade control bar on every screen: full-width seek row with live timecodes and a glowing progress track, one scrollable controls row, glass panel that never hides while a remote is parked on it
- **14 stream mirrors + trailer**, one-tap fallback: CineSrc, VidLink, VidFast, VidSrc, VsEmbed, AutoEmbed, 2Embed, YapGrid, VidAPI, VidCore, VidRift, VidZen, VidBolt, AniPM (anime home, bar-driven)
- One bar, zero overlap: VidBolt + VidZen ride our full bar (play/pause/seek/quality/subs), VidRift pairs via handoff, CineSrc + AniPM speak full command APIs
- **Up Next card** at every episode end: 10s auto-countdown where a player can't advance alone, Play Next everywhere else — unaired episodes never queue
- Netflix title cards: show + episode + saga arc on every episode, title + year on every movie
- Smart Source + adaptive fallback: a dead mirror hops itself to the last server that actually played
- Ad Shield sandbox on supporting mirrors — unsandboxed ones are clearly labeled; the APK additionally blocks known ad networks inside the WebView
- YapGrid inherits your subtitle language, autoplays, and plays your loaded Wyzie/TSDB track as its default
- Auto-next, cinema mode with auto-hiding HUD, floating Skip Intro / Recap / Credits pill, volume toast for remotes

## Subtitles

- Wyzie search with built-in shared key, personal-key override (your own 1,000/day), auto-subtitles in your language and quota warnings that spare the shared key when capped
- **TSDB backup** for movies + TV when Wyzie caps — keyless, strict episode matching so packs can't mistime you
- **BetaSeries backup** for TV episodes when both are dry
- 13 subtitle languages, `.srt` / `.vtt` file + paste loading, position + sync controls, per-title memory
- One-tap CC toggle on the player bar (opens Subs settings when nothing is loaded yet)

## TV & Remote

- Android TV first-class: spatial D-pad navigation that never strands focus, glowing focus rings, 44px targets, no hover-only anything
- Cinema remote scheme: ◀ −10s, ▶ +30s, ▲ reaches Skip/Up Next, OK play/pause — volume stays on your TV remote's own keys
- Genuine TV boxes auto-limit to the remote-drivable CineSrc + YapGrid (overridable in Playback Settings)
- TV app hands the D-pad straight to mirror players; native Back always returns
- Leanback launcher entry, per-version fresh-start wipe — updates can never serve stale pages

## Apps

| Edition | File | Feel |
|---|---|---|
| **StreamBox** | `streambox.apk` | Full motion: hero zoom, sliding bar, springy buttons |
| **StreamBox Lite** | `streambox-lite.apk` | Calm mode: same pixels, zero motion, max smoothness + battery |

Both install side-by-side. Every push to `main` rebuilds both and republishes the rolling `latest` release.

## Under the hood

| Layer | Details |
|---|---|
| Web | Single `index.html`, `sw.js` (offline shell, network-first pages), `manifest.webmanifest` |
| Catalog | TMDB REST (10-min memory + session cache) |
| Playback | CineSrc embed + `postMessage` command API, paired VidRift/VidZen/VidBolt + 9 more mirrors |
| Subtitles | Wyzie → TSDB → BetaSeries cascade, our own caption overlay on CineSrc + VidBolt |
| Android | Fullscreen WebView wrapper (phone + TV), splash, guarded URL allowlist |
| Secrets | API keys sharded in code — no plaintext, revokable, personal overrides supported |

## Polish

- Every screen tuned: phones (instant taps, iOS-safe inputs), tablets (4-col grids, big posters), desktop, Android TV (10-foot type, 230px row posters, Netflix-size browse grids)
- Responsive poster ladder (w185/w342/w500): every device downloads exactly the pixels it can show
- Modern skin: glass cards, pill nav with active glow, switch toggles, skeleton shimmer, rating badges
- Netflix-style nav that solidifies on scroll, billboard hero with slow push-in
- Focus glow follows remote/keyboard only — taps never leave a stuck ring
- PWA: installable, offline app shell, update banner stamped with the live build number
