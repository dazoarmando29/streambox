# dist/ - RETIRED

The old built worker bundle that lived here was generated 2026-11-05 and was
SEVERELY stale: wrong Durable Object handler names (webMessage instead of
webSocketMessage - it could never receive messages), pre-v2.1 protocol (no
readiness gate, holds, cohosts, media version), and missing API routes.

The worker is deployed from SOURCE: wrangler.toml points at src/index.js and
CI runs `npx wrangler@3 deploy` from backend/. Never place generated bundles
back in this directory - if a build step ever returns, add a CI guard first.

