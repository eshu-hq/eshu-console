# Eshu Console — Agent Notes

Standalone repo for the Eshu Console v2 SPA (`@ui-sdk/core` + `@ui-sdk/react`),
its static Go server, and the `ghcr.io/eshu-hq/eshu-console` image.

## Ownership boundaries

- Served API truth lives in `eshu-api`. The vendored snapshot
  `testdata/openapi.generated.json.gz` is a copy — never hand-edit it.
- Cross-repo Auth/MCP E2E suites live exclusively in `eshu-e2e`. This repo
  keeps the wizard-credential helpers (`e2e/authE2ESetupWizard.ts`,
  `e2e/authE2ESetupSeal.ts`, `e2e/authE2ECredential.ts`, `e2e/totpCode.ts`)
  plus the mocked Playwright (`e2e:mock`), feature-map verification CLI
  (`verify:test`), and axe-core (`a11y`) suites for the 6 v2 workspaces.

## Gates (run before handing back)

```bash
npm ci
npm run typecheck      # tsc -b + e2e project
npm test               # vitest: unit + component + contract suites
npm run build          # vite + bundle budget + composition report
npm run lint           # scripts/verify-eslint-config.sh (eslint + shrink-only ratchet)
npm run format:check
npm run fixtures:sanitize
npm run fixtures:sanitize:test
npm run audit          # fail on high/critical
go test -race ./cmd/console/...
```

Browser gates need `npx playwright install chromium` (+ `install-deps`
once per host): `npm run e2e:mock`, `npm run verify:test`, `npm run a11y`.

## Contracts that fail first, fix here

- `specs/console-feature-map.v1.yaml` — update in the same change as any route
  in `src/appRoutePaths.ts`; `src/e2e/featureMap.test.ts` and `verify:test`
  fail on drift.
- `specs/console-eslint-ratchet.v1.json` — shrink-only (`0` eslint-disable
  comments, `0` raw page effects). Never raise a cap to green a PR.
- `docs/internal/gates/console-bundle-budget.md` — raise a threshold only with
  measured justification in the same change.
- Server runtime contract (`cmd/console`, root `Dockerfile`): `FROM scratch`,
  UID/GID `65532:65532`, `:8080`, SPA fallback, `GET /healthz` + `/readyz` +
  `/metrics`, `/api` + `/eshu-api` 404 (never HTML). Multi-arch publishing runs
  in `.github/workflows/docker-publish.yml`.

## Conventions

- TypeScript 6.x: `typescript-eslint` 8.x supports `<6.1` only, so the repo
  pins `^6.0.3`. Do not bump to 7.x without a compatible `typescript-eslint`.
- Prettier owns formatting; ESLint must not fight it (`eslint-config-prettier`
  stays last). `prototype/` is frozen reference material — never reformat or
  lint it.
- `src/api/` is the transport/data layer: no imports from `src/components/`,
  `src/features/`, or `src/pages/` (enforced by `import/no-restricted-paths`).
- Feature workspaces under `src/features/` forbid raw `useEffect`/`setTimeout`/
  `requestAnimationFrame`/`requestIdleCallback` (enforced by
  `scripts/lib/eslint-console-guard.mjs` and `scripts/verify-eslint-ratchet.mjs`).
