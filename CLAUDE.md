@AGENTS.md

## Before pushing

`pnpm exec prettier --check .`, `pnpm run lint`, `pnpm run typecheck` (ETL, e2e and worker only),
`pnpm run test:coverage`, `pnpm run build`.

## Pitfalls

- Never edit the catalogue data or the counts in `README.md` and `src/index.html` by hand:
  `pnpm run etl` rewrites them.
- The weekly data refresh opens a hotfix PR into `main`. Merge `main` back into `develop` afterwards.
- The full star catalogue hangs headless Chromium: open the page with `?stars=500`.
