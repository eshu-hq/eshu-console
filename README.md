# Eshu Console

Eshu Console is the browser interface for Eshu. Operators use it to see how
code, services, cloud resources, and security findings connect, and to answer
questions such as which workload runs a repository, what else is affected if a
service changes, and which running systems a CVE actually reaches.

The console stores no graph data of its own. It reads every answer from
`eshu-api` through `/eshu-api`. A small Go server in [`cmd/console`](cmd/console/)
serves the built app as static files in the published container image.

New to Eshu? Start with the documentation at
[docs.geteshu.com](https://docs.geteshu.com/).

## Architecture

```mermaid
flowchart LR
  Browser["Operator browser"]
  Server["Static Go server<br/>cmd/console :8080"]
  Console["Eshu Console SPA<br/>src/"]
  Api["eshu-api<br/>/eshu-api/api/v0/*"]
  Graph["Eshu knowledge graph"]

  Browser --> Server
  Server -->|"static files"| Console
  Browser -->|"runs"| Console
  Console -->|"typed API calls"| Api
  Api --> Graph
```

The SPA has six workspaces: Atlas, Services, Repositories, Security,
Infra & Kubernetes, and System. `⌘K` / `Ctrl+K` opens the command palette.

| Path | Role |
| --- | --- |
| `src/` | React 19 console, typed `/eshu-api` client, and workspace UI |
| `cmd/console/` | Static server: `FROM scratch`, UID `65532:65532`, `:8080`, `/healthz`, `/readyz`, `/metrics` |
| `docs/reference/telemetry.md` | Browser `traceparent` injection, metrics, probes, and logs |
| `Dockerfile` | Multi-arch `ghcr.io/eshu-hq/eshu-console` image |
| `e2e/` | Mocked Playwright, accessibility, and credential helpers |
| `specs/` | Feature map and shrink-only ESLint ratchet |

## Quickstart

Requirements: Node.js 22, npm, and Go 1.26.

```bash
npm ci
npm run dev
```

The Vite server proxies `/eshu-api` to `ESHU_DEV_PROXY_TARGET`, which defaults
to `http://127.0.0.1:8080`. Point that variable at a running `eshu-api` when
the API is not on the default port.

To serve a production build locally:

```bash
npm run build
go run ./cmd/console -dist ./dist -addr :8080
```

Put `cmd/console` and `eshu-api` behind a reverse proxy on the same origin so
`/eshu-api` routes to `eshu-api`.

## Live API mode and demo mode

The console starts in **Live API** mode. It probes
`/eshu-api/api/v0/auth/browser-session`, then asks the operator to sign in
when no session exists.

**Demo mode** uses real-shape sample data and does not call `eshu-api`. Open
it from the sign-in screen with **Explore sample data**, or switch later with
the **Live API** / **Fixtures** control in the top bar.

Truth badges show how directly evidence supports a value: `exact`, `derived`,
`heuristic`, `partial`, `fallback`, `missing evidence`, or `not observed`.

## Security and authentication

Live mode uses the `eshu-api` browser session. Local sign-in posts credentials
to the API and sends the CSRF cookie on later writes. SSO provider links are
restricted to same-origin paths under `/eshu-api/api/v0/auth/`; missing or
invalid URLs fall back to the canonical provider login route.

The static server sets `X-Content-Type-Options`, `X-Frame-Options`, and
`Referrer-Policy`. `/api` and `/eshu-api` return 404 from the console server
so a misrouted API call never receives `index.html`.

Report vulnerabilities privately. See [SECURITY.md](SECURITY.md).

## Commands

```bash
npm ci
npm run typecheck             # tsc for the app and e2e project
npm test                      # vitest unit, component, and contract suites
npm run build                 # vite build, bundle budget, composition report
npm run lint                  # ESLint plus the shrink-only ratchet
npm run format:check
npm run fixtures:sanitize
npm run fixtures:sanitize:test
npm run audit                 # fail on high or critical advisories
go test -race ./cmd/console/...
go vet ./...
```

Browser gates, after `npx playwright install chromium`:

```bash
npm run e2e:mock
npm run verify:test
npm run a11y
```

## Links

- Product docs: [docs.geteshu.com](https://docs.geteshu.com/)
- Console telemetry: [docs/reference/telemetry.md](docs/reference/telemetry.md)
- Static server contract: [cmd/console/README.md](cmd/console/README.md)
- Contribution guide: [CONTRIBUTING.md](CONTRIBUTING.md)
- Release history: [CHANGELOG.md](CHANGELOG.md)
- Third-party notices: [NOTICE](NOTICE)
- Security reports: [SECURITY.md](SECURITY.md)

## License

Eshu Console is released under the [MIT License](LICENSE). Third-party
packages keep their own licenses; see [NOTICE](NOTICE).
