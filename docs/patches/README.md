# Hammond's Arena Patch Update Logs & Release Process

This directory stores detailed per-version engineering patch logs for every **Hammond's Arena** release.

## Patch Index

| Version | Date | Scope | Git Tag | Patch Log |
| :---: | :---: | :--- | :---: | :--- |
| **v4.0.0** | 2026-12-14 | 3D Grapple Physics, 3 Arenas, Boss Wave Survival & Hardened RFC 6455 LAN Party Server Baseline (`21/21` PASS) | `v4.0.0` | [v4.0.0-hardened-baseline.md](./v4.0.0-hardened-baseline.md) |

---

## Mandatory Release & Version Control Workflow

1. **Bump SemVer (`MAJOR.MINOR.PATCH`)** in `hammonds-arena/package.json`.
2. **Update Changelogs:** Add an entry to `CHANGELOG.md`, create `docs/patches/vX.Y.Z-<slug>.md`, update this index table, and update the root `CHANGELOG.md` fleet matrix.
3. **Verify (only when no game is running):** `npm test; npm run build; node party-server/test.mjs`.
4. **Commit & Tag:** `git commit -m "release(vX.Y.Z): <summary>"` + `git tag -a vX.Y.Z -m "Hammond's Arena vX.Y.Z"`, then `git push origin main --tags`.
