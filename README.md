# Eshu Console

Eshu Console is the web interface for Eshu. It helps engineers see how their
code, services, cloud resources, and security findings connect, so they can
answer questions like "what runs this repository?", "what breaks if this
service changes?", and "which workloads are actually affected by this CVE?"
without digging through separate tools.

The console is a browser app with no data of its own. It reads everything
from `eshu-api`, the Eshu API service, over `/eshu-api`. A small Go program
in [`cmd/console`](cmd/console/) serves the built app as static files in the
published container image; it does not hold API data either.

New to Eshu? Start with the documentation at
[docs.geteshu.com](https://docs.geteshu.com/).

```mermaid
flowchart LR
  Browser["Operator's browser"]
  Console["Eshu Console SPA<br/>(this repo, src/)"]
  Server["Static Go server<br/>(cmd/console, :8080)"]
  Api["eshu-api<br/>(/eshu-api/api/v0/*)"]
  Graph["Eshu knowledge graph<br/>(behind eshu-api)"]

  Browser --> Server
  Server -->|"serves static files"| Console
  Browser -->|"runs"| Console
  Console -->|"typed API calls"| Api
  Api --> Graph
```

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
npm run fixtures:sanitize     # fixture sanitization check
npm run fixtures:sanitize:test
npm run audit                 # npm audit --audit-level=high
go test -race -v ./cmd/console/...
go vet ./...
golangci-lint run ./...
```

Browser gates (after `npx playwright install chromium`):

```bash
npm run e2e:mock              # mocked 6-workspace Playwright suite
npm run verify:test           # console-verify CLI harness against feature map
npm run a11y                  # axe-core critical/serious gate
```

## Live API Mode & Development

Eshu Console starts in **Live API** mode by default (probing
`/eshu-api/api/v0/auth/browser-session` when no prior local storage mode is
saved, with CSRF-aware local sign-in and SSO provider links). Run the dev
server with `npm run dev` (proxies `/eshu-api` to `ESHU_DEV_PROXY_TARGET`,
defaulting to `http://127.0.0.1:8080`). To explore without a live `eshu-api`
backend, switch to **Fixtures** (real-shape synthetic fleet data) from the
sign-in shell or the top bar toggle.

## Security

See [SECURITY.md](SECURITY.md) for how to report a vulnerability privately.
