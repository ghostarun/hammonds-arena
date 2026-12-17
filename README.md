# Hammond's Arena — 3D Grapple Physics Sandbox & LAN Party Server

A fast-paced Three.js 3D pendulum grapple-physics arena game inspired by Wrecking Ball mechanics, featuring 3 custom arenas, Boss Wave Survival, a 10-ring Ghost Time-Trial, and a hardened zero-dependency RFC 6455 LAN Party WebSocket server.

## Features
- **3D Grapple & Momentum Physics (`src/game/physics.ts`):** Pendulum tether swings, Fireball momentum boops, Piledriver slams, slow-mo impact triggers, and procedural Web Audio SFX.
- **3 Playable Arenas:** `Neo-Colosseum`, `Ilios Well Tribute`, and `Lijiang Garden Bridge`.
- **Game Modes:** AI Brawl, escalating Boss Wave Survival, 10-Ring Ghost Time-Trial, and real-time LAN Multiplayer.
- **Hardened Zero-Dep LAN Party Server (`party-server/server.mjs`):**
  - Full RFC 6455 WebSocket implementation with fragmented frame reassembly, pipelined HTTP upgrade handling, 30s Ping/Pong zombie reaper, `MAX_ROOMS=64` / `MAX_CLIENTS=256`, `60 msg/s` token-bucket rate limiter, schema clamping, and CSWSH `Origin` validation.

## Folder Structure

```text
hammonds-arena/
├── src/
│   ├── components/          # HUD & Overlays (React 19 + TypeScript)
│   └── game/                # Three.js renderer, physics, AI, audio, multiplayer & Vitest suite
├── party-server/
│   ├── server.mjs           # Zero-dependency RFC 6455 LAN Party WebSocket server
│   └── test.mjs             # Party server security & protocol tests
├── public/images/           # App icons
├── start-hammonds-arena.ps1 # Windows PowerShell 5.1 launcher
├── docs/patches/            # Per-release patch logs
├── CHANGELOG.md             # SemVer changelog
└── LICENSE                  # MIT License
```

## Setup & Usage (Windows PowerShell 5.1)

Requires **Node.js 20+**.

```powershell
# Install dependencies
npm install

# Run in dev mode
npm run dev

# Build production bundle
npm run build

# One-command build & launch on http://127.0.0.1:4174
powershell -ExecutionPolicy Bypass -File .\start-hammonds-arena.ps1
```

### Optional LAN Party Server
```powershell
node .\party-server\server.mjs
```

## Run Tests (`21/21`)
```powershell
npm test
node .\party-server\test.mjs
```

## Changelog & License
- **Changelog:** [CHANGELOG.md](./CHANGELOG.md) · [docs/patches/README.md](./docs/patches/README.md)
- **License:** [MIT License](./LICENSE)
