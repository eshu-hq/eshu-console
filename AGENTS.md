# Eshu Console — Agent Notes

Standalone repo for the Eshu Console SPA, its static Go server, and the
`ghcr.io/eshu-hq/eshu-console` image. Extracted Wave 0C from the `eshu`
monorepo.

## Ownership boundaries

- Served API truth lives in `eshu-api`. The vendored snapshot
  `testdata/openapi.generated.json.gz` is a copy — never hand-edit it.
  Refresh: render the OpenAPI 3.0 JSON from `eshu-api`, compress with
  `gzip -9 -n`, drop it in, then re-run `npm test`.
- Cross-repo Auth/MCP E2E suites live exclusively in `eshu-e2e` (owns
  `e2e/runAuthE2E.ts`, `e2e/runAuthMcpE2E.ts`, the `authMcpE2ECatalogSweep*`
  modules, and the OIDC/declarative secret fixtures). This repo keeps only
  the wizard-credential helpers its live gate imports
  (`e2e/authE2ESetupWizard.ts`, `e2e/authE2ESetupSeal.ts`,
  `e2e/authE2ECredential.ts`, `e2e/totpCode.ts`) plus the mocked/a11y suites.
- Retained-corpus (NornicDB) live runs stay in `eshu`. This repo's live gate
  (`npm run e2e:live`) is URL-only against an already-running stack.

## Gates (run before handing back)

```bash
npm ci
npm run typecheck   # tsc -b + e2e project
npm test            # vitest: unit + contract (545 files)
npm run build       # vite + bundle budget + composition report
npm run lint        # scripts/verify-eslint-config.sh (eslint + shrink-only ratchet)
npm run format:check
npm run audit       # fail on high/critical
go test -race ./cmd/console/...
```

Browser gates need `npx playwright install chromium` (+ `install-deps`
once per host): `npm run e2e:mock`, `npm run verify:test`, `npm run a11y`.

## Contracts that fail first, fix here

- `specs/console-feature-map.v1.yaml` — update in the same change as any
  route; `verify:test` and feature-parity tests fail on drift.
- `specs/console-eslint-ratchet.v1.json` — shrink-only. Counts may only
  decrease; never raise a cap to green a PR.
- `docs/internal/gates/console-bundle-budget.md` — raise a threshold only
  with the measured justification in the same change.
- `src/api/contracts/homeContracts.json` + `src/api/contracts/wire/` —
  regenerate with `npm run contract-types`; `homeContracts.test.ts` pins
  renderer output byte-for-byte.
- Server runtime contract (`cmd/console`, root `Dockerfile`): `FROM
  scratch`, UID/GID `65532:65532`, `:8080`, SPA fallback, `GET /healthz` +
  `/readyz`, `/api` + `/eshu-api` 404 (never HTML). The multi-arch publish
  path is `.github/workflows/docker-publish.yml`.

## Conventions

- TypeScript 6.x: `typescript-eslint` 8.x supports `<6.1` only, so the repo
  pins `^6.0.3` (the same major the monorepo lint gate already proved
  against this code). Do not bump to 7.x without a compatible
  `typescript-eslint`.
- Prettier owns formatting; ESLint must not fight it (`eslint-config-prettier`
  stays last). `prototype/` is frozen reference material — never reformat or
  lint it; parity tests pin its content.
- `src/api/` is the transport/data layer: no imports from `src/components/`
  or `src/pages/` (enforced by `import/no-restricted-paths`).
- Pages/admin forbid new raw `useEffect`/`setTimeout`/`requestAnimationFrame`/
  `requestIdleCallback` (enforced by `scripts/lib/eslint-console-guard.mjs`).
  Extract to a sanctioned hook under `src/hooks/` or helper under `src/lib/`.
