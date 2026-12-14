# Changelog — Hammond's Arena (3D Grapple Physics & LAN Party)

All notable changes to **Hammond's Arena** (`hammonds-arena/`) are documented in this file.

This project follows [Semantic Versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`) and [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Detailed per-release engineering patch logs live under [`docs/patches/`](./docs/patches/README.md).

---

## [Unreleased]

- Game-feel & tactile grapple physics polish (swing momentum, camera feel, sound punch, stripped HUD chrome).
- Live 2-player LAN party playtest with Tarun.

---

## [4.0.0] — 2026-12-14

**Patch log:** [`docs/patches/v4.0.0-hardened-baseline.md`](./docs/patches/v4.0.0-hardened-baseline.md) · **Git tag:** `v4.0.0` · **Baseline commit:** `8e00048`

### Added
- **3D Arena & Physics Engine (`src/game/`):** Three.js Wrecking Ball grapple/swing/piledriver physics across 3 arenas (`Neo-Colosseum`, `Ilios Well Tribute`, `Lijiang Garden Bridge`) + escalating Boss Wave Survival (`ai.ts`).
- **Hardened RFC 6455 LAN Party WebSocket Server (`party-server/server.mjs`):** Fragmented frame reassembly (`FIN=0` + `opcode=0x0`), pipelined `upgrade(req, socket, head)` handling, 30s Ping/Pong zombie reaper, `MAX_ROOMS=64` / `MAX_CLIENTS=256`, `60 msg/s` token-bucket rate limiter, schema clamping, and CSWSH `Origin` validation.
- **QA:** `17/17` Vitest + `4/4` Party WebSocket tests PASS (`21/21`), Headless Chrome CDP verified `0` console errors / `0px` overflow.
- **Governance:** Established `CHANGELOG.md` and `docs/patches/` release workflow.
