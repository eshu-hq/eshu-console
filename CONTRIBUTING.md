# Contributing to Eshu Console

This repository holds the Eshu Console browser app, its static Go server, and
the published `ghcr.io/eshu-hq/eshu-console` image. API truth lives in
`eshu-api`. Do not hand-edit the vendored OpenAPI snapshot in
`testdata/openapi.generated.json.gz`.

## Setup

Use Node.js 22 and Go 1.26.

```bash
npm ci
npm run typecheck
npm test
```

`npm run dev` starts the Vite server and proxies `/eshu-api` to
`ESHU_DEV_PROXY_TARGET` (default `http://127.0.0.1:8080`).

## Before you open a pull request

Run the same gates CI runs:

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run lint
npm run format:check
npm run fixtures:sanitize
npm run fixtures:sanitize:test
npm run audit
go test -race -v ./cmd/console/...
go vet ./cmd/console/...
golangci-lint run ./...
test -z "$(gofmt -l cmd/console)"
```

Browser gates need Chromium (`npx playwright install chromium`):

```bash
npm run e2e:mock
npm run verify:test
npm run a11y
```

Fix the cause of a failing gate. Do not skip hooks, raise the ESLint ratchet,
or weaken an assertion to make a check pass.

## Change rules

- Keep `src/api/` free of imports from `src/components/`, `src/features/`,
  and `src/pages/`.
- Feature workspaces must not use raw `useEffect`, `setTimeout`,
  `requestAnimationFrame`, or `requestIdleCallback`.
- If you add or rename a route in `src/appRoutePaths.ts`, update
  `specs/console-feature-map.v1.yaml` in the same change.
- Update `doc.go` or package README files when a Go package contract changes.
- Write user-facing copy in plain operator language.

## Pull requests

Describe the problem, the change, and the commands you ran. Keep commits
focused. Do not include generated secrets, local machine paths, or unrelated
formatting.

Security reports belong in [SECURITY.md](SECURITY.md), not in a public issue.
