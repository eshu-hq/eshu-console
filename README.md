# Eshu Console

Standalone repository for the Eshu Console v2 SPA built on `@ui-sdk/core` and
`@ui-sdk/react`, its hardened static Go server (`cmd/console`), and the
`ghcr.io/eshu-hq/eshu-console` container image.

## Workspaces

Eshu Console consolidates code-to-cloud exploration, security correlation,
containers/Kubernetes inventory, and system observability into 6 workspaces:

| Route | Workspace | Capabilities |
| --- | --- | --- |
| `/` | **Atlas** | Interactive 3D Knowledge Globe, 2D Code-to-Cloud Blast-Radius Graph, tabular fleet view, layer toggles, and evidence inspector drawer |
| `/services` | **Services** | End-to-end Service Story dossiers, API surface, consumer/upstream chains, deployment lanes, live K8s attachments, and Markdown/JSON/PDF export |
| `/repositories` | **Repositories** | Repository hub with language, delivery-model, and code-finding facets |
| `/security` | **Security** | Security Command overview, Vulnerability Search, 5-column CVE Correlation Explainer (Advisory -> Reachability -> Workloads -> Cloud/Network -> Remediation), and Secret/CodeQL noise filtering |
| `/infra` | **Infra & K8s** | Live Kubernetes workload inventory, OCI container image posture, and cloud replatforming readiness |
| `/system` | **System** | Ingestion pipeline readiness, single-source queue telemetry, and deduplicated on-call schedules |

Global `⌘K` / `Ctrl+K` command palette jumps directly to services, repos,
CVEs, and cloud nodes.

## Repository Layout

| Path | What it is |
| --- | --- |
| `src/` | v2 React 19 + `@ui-sdk/react` SPA, typed `/eshu-api` client (`src/api/`), spatial canvas components (`src/components/`), and 6 feature workspaces (`src/features/`) |
| `cmd/console/` + `go.mod` | Static SPA server (`FROM scratch`, UID `65532:65532`, `:8080`, `GET /healthz`, `/readyz`, `/metrics`, W3C `traceparent` tracing, `/api` + `/eshu-api` 404s) |
| `docs/reference/telemetry.md` | [Telemetry Reference](docs/reference/telemetry.md): frontend `traceparent` injection, `/metrics`, probes, canonical JSON logs, and OTLP env vars |
| `Dockerfile`, `.dockerignore` | Multi-arch `ghcr.io/eshu-hq/eshu-console` image build |
| `e2e/` | Mocked Playwright E2E suite (`e2e:mock`), axe-core a11y gate (`a11y`), and wizard-credential helpers |
| `specs/` | Feature map (`console-feature-map.v1.yaml`) and shrink-only ESLint ratchet (`console-eslint-ratchet.v1.json`) |
| `scripts/` | Bundle budget/report, ESLint + ratchet verifier, fixture sanitization gate, and `console-verify` CLI |
| `.github/workflows/` | `ci.yml`, `console-explore.yml`, `docker-publish.yml` |

## Local Verification

```bash
npm ci
npm run typecheck             # tsc -b + e2e project
npm test                      # vitest (unit + component + contract)
npm run build                 # vite + bundle budget + composition report
npm run lint                  # eslint flat config + shrink-only ratchet
npm run format:check          # prettier
npm run fixtures:sanitize     # private-identifier hygiene check
npm run fixtures:sanitize:test
npm run audit                 # npm audit --audit-level=high
go test -race -v ./cmd/console/...
```

Browser gates (after `npx playwright install chromium`):

```bash
npm run e2e:mock              # mocked 6-workspace Playwright suite
npm run verify:test           # console-verify CLI harness against feature map
npm run a11y                  # axe-core critical/serious gate
```

## Live API Mode & Development

Run the dev server with `npm run dev` (proxies `/eshu-api` to
`ESHU_DEV_PROXY_TARGET`, defaulting to `http://127.0.0.1:8080`). Use the top
bar toggle to switch between **Fixtures** (real-shape synthetic fleet data) and
**Live API** (`/eshu-api/api/v0/auth/browser-session`, CSRF-aware local sign-in,
and SSO provider links).
