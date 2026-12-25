# TEST_REPORT.md — TIM TECH HUB V2.1.0

## CI Root Cause Diagnosis

- Running `npm install --package-lock-only --dry-run` reproduced an exact `ERESOLVE` peer dependency conflict:
  - `vite@8.4.6` declares `peerOptional esbuild@"^0.27.0 || ^0.28.0"`
  - `tsx@4.23.16` requires `esbuild: ~0.28.0`
  - `package.json` pinned stale `esbuild@"^0.25.0"` and lacked a `package-lock.json` (only `bun.lock` existed), causing `npm ci` / `npm install` failures in CI.
- **Fix**: Upgraded `esbuild` to `^0.28.0` cleanly (no `--force`, no `--legacy-peer-deps`), generated `package-lock.json`, added `"engines": { "node": ">=22.0.0" }`, and updated `.github/workflows/ci.yml` to run `npm ci` on Node 22 with npm cache.

## Verified Local Results

- `npm install --package-lock-only`: passed (0 peer conflicts, 0 overrides).
- `npm run lint` (`tsc --noEmit`): verified cleanly.
- `npm run build` (`vite build`): verified cleanly (static assets copied to `dist/src/assets/images/`).
- `npm test` (`tsx --test tests/smoke.test.mjs`): 6/6 tests pass covering V2.1.0 seed, async optimistic locking, 16 workflow states, Multi-AI provider statuses, strict Production `401` on unauthenticated reads & writes, minimal public `/api/health`, AI self-approval block (`403`), and store sanitization.

## Not Yet Verified From This Environment

- Live GitHub Actions run (`taminhnghia/TIM-TECH-HUB`) and live Vercel URL (`https://tim-tech-hub.vercel.app/`) require pushing the updated files and `package-lock.json` to GitHub first.
- Playwright E2E browser suite is planned for CI once Chromium binaries are enabled on the runner.
