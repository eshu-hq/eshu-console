# Eshu Console

This repo (`eshu-console`) is the standalone home of the private read-only product console for Eshu, separate from
the root Cloudflare Pages homepage. Search for a repository, service, or
workload from the front door, then open an entity workspace with story,
evidence, deployment, code, findings, and freshness context.

## Standalone Repository Layout

Extracted from the `eshu` monorepo (`apps/console`, `go/cmd/console`,
`docker/console`, console specs/scripts). Cross-repo Auth/MCP E2E suites live
in `eshu-e2e`; the served API lives in `eshu-api`.

| Path | What it is |
| --- | --- |
| `src/`, `e2e/`, `public/`, `index.html`, `vite.config.ts` | Console SPA (dev: `npm run dev`, build: `npm run build`) |
| `cmd/console/` + `go.mod` | Static SPA web server (`FROM scratch`, UID `65532:65532`, `:8080`, `GET /healthz` + `/readyz`, `/api` 404s) |
| `Dockerfile`, `.dockerignore` | `ghcr.io/eshu-hq/eshu-console` image build |
| `specs/` | Feature map + ESLint shrink-only ratchet baselines |
| `scripts/` + `scripts/lib/` | Bundle budget/report, contract types, verify CLI, ESLint guard/ratchet, live-E2E runtimes |
| `testdata/openapi.generated.json.gz` | Vendored OpenAPI 3.0 snapshot (refresh: render from `eshu-api`, `gzip -9 -n`) |
| `docs/internal/gates/console-bundle-budget.md` | Bundle budget gate contract |
| `.github/workflows/` | `ci.yml`, `console-explore.yml`, `docker-publish.yml` |

```bash
npm ci
npm run typecheck # tsc -b + e2e project
npm test # vitest (unit + contract)
npm run build # vite + bundle budget + composition report
npm run lint # eslint flat config + shrink-only ratchet
npm run format:check # prettier
npm run e2e:mock # mocked per-page Playwright suite (needs: npx playwright install chromium)
npm run verify:test # feature-map verification CLI in a real browser
npm run a11y # axe-core audit gate
```

Go server: `go test -race ./cmd/console/...`, `go build ./...`. Image:
`docker build -t eshu-console:local .` (needs `dist/` from `npm run build`).

## Product & Design Contract

Eshu Console turns Eshu's code-to-cloud graph into a readable operating
surface for engineers, platform teams, SREs, support, and leadership who need
the same graph truth at different depths:

- what a repository, service, or workload does, what deploys it, where it runs,
  and what depends on it
- what evidence supports each relationship, and what is known, missing,
  inferred, or stale
- whether indexing is healthy, stale, partial, or blocked, and what changed
  between retained generations
- which findings need action, which cloud resources are unmanaged or drifting,
  and which replatforming/import-plan candidates are ready or blocked
- who can reach secret metadata through reducer-owned Secrets/IAM posture facts,
  and which trust-chain gaps keep access provenance-only

Keep the surface bright, readable, and dense enough for repeated operational
use. Use color for relationship type, status, freshness, risk, and selection —
never as decoration or the only state indicator. Show story and proof together,
preserve truth/freshness/missing-evidence states in text, and avoid dark-card
sameness, decorative gradients, modal-first drilldowns, and mock-data language
on real-data surfaces.

## Home and Contracts

`/` is the knowledge-base front door: one search/ask box, a role lens
(Everyone, Engineering, Security, On-call & SRE, Platform, Support, Leadership),
"needs attention" items, browse tiles, teams and ownership from the service
catalog, data-source coverage, and guided investigations. The operator
dashboard stays at `/dashboard`. The default theme is light, with a
browser-persisted dark-theme toggle in the top bar.

Every Home read is typed from the served OpenAPI contract, and each panel
degrades independently (forbidden, slow, not ready) without blanking the page:

1. `src/api/contracts/homeContracts.json` pins the Home routes' 200-response
   JSON schemas (with `$ref`s resolved) to the OpenAPI 3.0 spec vendored at
   `testdata/openapi.generated.json.gz` (refreshed from `eshu-api`; canonical
   route/schema assembly lives there). There is no automated snapshot updater
   in this repo; after a contract change, render the OpenAPI 3.0 JSON from
   `eshu-api`, compress it with `gzip -9 -n` (no embedded mtime,
   byte-deterministic) into `testdata/openapi.generated.json.gz`, then update
   the matching resolved schemas in `src/api/contracts/homeContracts.json`.
2. `node scripts/console-contract-types.mjs` regenerates the wire types in
   `src/api/contracts/wire/` from `src/api/contracts/homeContracts.json`.
3. `src/api/contracts/homeContracts.test.ts` fails if the wire types are stale
   or if any demo Home fixture (`src/api/demoHomeFixtures.ts`) diverges from its
   contract.

## Modes

- **Demo mode**: uses typed fixtures only and is explicit, not the local
  default. Use it for public demos, screenshots, and UI development without an
  Eshu API. Demo mode must not imply public access to real Eshu data.
- **Private real-data mode**: points at an Eshu API base URL (local Compose or
  internal deployment). Local dev defaults to `/eshu-api/`, proxied by Vite to
  `http://127.0.0.1:8080` (override with `ESHU_DEV_PROXY_TARGET`). Real-data
  deployments are protected by local sessions, OIDC/SAML/GitHub SSO, TOTP MFA,
  RBAC with repository/scope grants, and governance audit logs. The console is
  read-only for graph and infrastructure data (admin identity/policy routes are
  RBAC-gated and audit-logged). Keep private deployments behind TLS.

## Local Development

From the repository root:

```bash
npm run test
npm run i18n:check
npm run typecheck
npm run build
npm run bundle-report
```

- `typecheck` builds two projects over `src`. `tsconfig.app.json` checks
  shipped code with no Node, Vitest, or jest-dom globals (excluding
  `src/test/`, `*.test.ts(x)`, `*.testSupport.ts(x)`, `*TestSupport.ts(x)`, and
  `*TestFixtures.ts(x)`). `tsconfig.test.json` checks all of `src` with test and
  Node types.
- `build` runs the Vite build and enforces the bundle budget against
  emitted chunks.
- `i18n:check` validates shell message references against the default
  English catalog.
- `bundle-report` prints the chunk composition table (`first-load?`
  marks eager entry/vendor chunks vs lazy route/diagram chunks).

Run the dev server with `npm run dev`.

## Feature Map & Verification CLI

[`specs/console-feature-map.v1.yaml`](specs/console-feature-map.v1.yaml)
lists every route in `src/appRoutePaths.ts` (feature id, entry path, primary
interactions, DOM/request checks, capture target). Update it in the same change
as any route; `test` fails on drift. After
`npx playwright install chromium`, run from the repo root:

```bash
npm run verify -- list
npm run verify -- open admin click 'role=tab[name="Sign-in policy"]' \
  snapshot screenshot e2e-artifacts/console-verify/admin.png check-invariants
npm run verify -- session
npm run verify -- explore --seed 7 --steps 400 [--feature admin]
npm run verify:test
```

| Command | Effect |
| --- | --- |
| `open <feature>` | Load the entry path and check the map's selectors and requests. |
| `click` / `fill` / `select` | Drive the first match of a Playwright selector. |
| `snapshot` / `screenshot <path>` | Print an accessibility snapshot or save a `.png`/`.jpg`. |
| `check-invariants` | Fail on console errors, uncaught page errors, or HTTP 5xx. |

Commands on one line share a browser; failed steps exit 1 and usage errors exit
2. `session` reads one command per stdin line (malformed lines fail loudly and
exit 2 at EOF). `explore` runs every feature and its interactions, then
makes `--steps` seeded random moves (open, interaction, back, forward); it runs
daily in `console-explore.yml` and prints the seed to replay failures.

The CLI drives only the mocked API (`e2e/mockApi.ts`) with no trace capture, so
it is not proof of live-data behavior; use the live gate below for that.

## Live E2E Gate

`npm run e2e:live` drives the private/live console against a local Docker
Compose stack and proves every major route renders real data or an explicit
empty/unavailable state with **no demo fallback, no unhandled console errors,
and no unexpected failed requests**. Pass/fail logic lives in
`src/e2e/routeAssertions.ts`; the runner `e2e/runConsoleLiveE2E.ts` is
bootstrapped via `scripts/console-live-e2e-runtime.mjs` and type-checked by
`npm run typecheck` / `e2e:typecheck`.

The gate seeds `{ mode: "private", apiBaseUrl: "/eshu-api/" }`, starts the Vite
dev server, claims a fresh identity through the setup wizard in an isolated auth
schema, and runs every catalogued route with the resulting HttpOnly session
cookie. Artifacts (per-route screenshots and redacted JSON report) are written
under gitignored `e2e-artifacts/console-live-e2e/<ESHU_E2E_PROOF_ID>/` — never
headers, query values, cookies, or credentials.

Key route contracts exercised:

- **Code Graph**: authenticated repository catalog + bounded
  `POST /api/v0/code/structure/inventory` (100-entity cap with explicit
  truncation); dead-code findings stay a derived overlay. Deep links
  canonicalize to `/code-graph?repo_id=<canonical-id>&entity_id=<optional-anchor>`.
- **Semantic Search**: canonical ID in URL/requests with human label shown;
  refuses ambiguous legacy links instead of running unscoped search.
- **Vulnerabilities ("Reachable in services" → "By service")**: queries
  `GET /api/v0/supply-chain/impact/inventory` (`profile=precise` default,
  `comprehensive` via toggle; mismatched echo is an error). Unattributed groups
  render as "No service attributed".

Traces default off because they can retain bearer headers. Opt in with
`ESHU_CONSOLE_E2E_TRACE=1 npm run e2e:live` and delete
`e2e-artifacts/console-live-e2e/<ESHU_E2E_PROOF_ID>/trace.zip` immediately.

### Retained-Corpus Runs

Retained-corpus runs (NornicDB-backed proof stacks,
`run-console-retained-e2e.sh`) stay in the `eshu` monorepo / `eshu-e2e` lane:
they need the server Go tree and Compose stacks this repo does not ship. The
URL-only live gate above (`npm run e2e:live`) is this repo's live proof path:
point `ESHU_E2E_API_BASE` at an already-running stack. Diagnostic flags:
`ESHU_E2E_ROUTE_PATHS` (comma-separated subset; does not replace the full
gate) and `ESHU_E2E_AUTH_MODE=bearer` with `ESHU_E2E_API_KEY` (excludes
Profile/Admin). The retained wizard-credential helper additionally needs
`ESHU_GO_DIR` (an `eshu` checkout) or `ESHU_E2E_ESHU_BINARY` (a prebuilt
`eshu` binary). Never commit `e2e-artifacts/`.

## Browser-Auth E2E Gate

First-run browser-auth E2E (setup wizard, credential claim, OIDC/SAML/GitHub
provider flows, `require_sso` guardrails, MFA, negative-secret-leakage
scanning) lives exclusively in the `eshu-e2e` repository (Wave 0D extraction
owns `e2e/runAuthE2E.ts`, `e2e/runAuthMcpE2E.ts`, and the OIDC/declarative
fixtures). This repo keeps only the wizard-credential helpers its own live
gate imports via `e2e/liveE2EBrowserSession.ts` (`e2e/authE2ESetupWizard.ts`,
`e2e/authE2ESetupSeal.ts`, `e2e/authE2ECredential.ts`, plus the
`e2e/totpCode.ts` helper the wizard uses) and their unit tests
(`e2e/authE2ECredential.test.ts`, `e2e/authE2ESetupSeal.test.ts`,
`e2e/totpCode.test.ts`).

## API Contract

The console treats `application/eshu.envelope+json` as canonical and preserves:

- `truth.level`, `truth.profile`, and `truth.freshness.state`
- structured `error.code`
- limits, truncation, and unsupported-capability states
- Secrets/IAM posture routes as reducer read models even when graph projection
  is gated/default-off

Do not flatten truth and freshness into generic loading or error states.

### Dead Code, Cloud Drift, Changed Since, and IaC

- **Dead Code**: `POST /api/v0/code/dead-code` returns a bounded candidate
  window, not a corpus-wide aggregate. Keep `display_truncated` and
  `candidate_scan_truncated` distinct. Repository choices show friendly name
  and canonical id; language choices combine advertised
  `analysis.dead_code_language_maturity` keys with observed row languages.
  Only live mode issues the POST and renders server selectors. Keep the route
  shell eager while lazy-loading the coverage tile, hidden breakdown, and row
  renderer to stay inside the bundle budget.
- **Cloud drift** (read-only; never emits or runs Terraform):
  - `POST /api/v0/cloud/runtime-drift/findings`
  - `POST /api/v0/aws/runtime-drift/findings`
  - `POST /api/v0/iac/unmanaged-resources`
  - `POST /api/v0/iac/management-status/explain`
  - `POST /api/v0/iac/terraform-import-plan/candidates`
- **Changed Since**: `GET /api/v0/freshness/changed-since`,
  `GET /api/v0/freshness/services/changed-since`, and
  `GET /api/v0/freshness/generations`. Surface `unavailable=true` or
  `unavailable_reason=retention_expired` instead of rendering an empty diff.
  Selecting a new repository clears prior-scope state, resets URL scope/baseline
  params, and runs one bounded generation lookup.
- **IaC Inventory (`/iac`)**: bounded view of `GET /api/v0/iac/resources` with
  URL-owned query, filter, and keyset paging state. Filter, history, and page
  changes abort superseded reads. Rows link to
  `/repositories/:repoId/source?path=...&lineStart=...`. Demo mode filters
  fixtures locally without calling the live API.

## Service Evidence Graph

`/service-story` and `/service-story/:serviceName` render the bounded
`service_story` visualization packet as an interactive code-to-cloud graph:

- Fetches `GET /api/v0/services/{service_name}/story`, then derives the packet
  via `POST /api/v0/visualizations/derive` (`view: "service_story"`). The derive
  route is side-effect-free; the console performs no client-side graph
  synthesis.
- Packet roles keep the workload as the sole service anchor and separate source,
  deployment config, proven runtime, and downstream lanes.
- Relationship rows lead with human labels, roles, and readable verbs; opaque
  `viznode:*` endpoints stay secondary diagnostics. Truncation and
  empty/unsupported/partial/error states stay visible, and failures never render
  stale graphs.
- Selecting a node or edge pill opens the inline `EvidencePanel` (see below),
  showing truth label, truth basis/level/freshness, joined facts, source
  evidence handles, and limitations. It is keyboard-closable (`Escape`).

### Workbench tabs

`/service-story/:serviceName` is a three-tab workbench using `useAsyncResource`
with `AbortSignal` and `resetDataOnReload` (no `useEffect`). Only the active tab
mounts. The service name lives in the path; `tab`, `list`, `lane`, `section`,
`offset`, and `limit` live in the query string (default tab omitted).

| Tab | Requests | What it shows |
| --- | --- | --- |
| Story & Evidence Graph (default) | `GET /services/{name}/story`, `POST /visualizations/derive` | Graph, relationship rows, and inline evidence panel. |
| Derived Lanes | the same story and derive pair | Nodes (filterable by lane) or edges as a table. |
| Context & Instances | `GET /services/{name}/context` | Instances, entrypoints, hostnames, network paths, dependents, and consumer repositories. |

Paging is client-side: context lists are capped server-side at 50 rows with
pre-cut totals on `result_limits`, and derive packets are capped at 60 nodes and
120 edges. Tabs page 10, 25 (default), or 50 rows, show the server cap when cut,
and never send paging parameters. Demo mode and Playwright doubles share
`src/api/demoServiceStoryFixtures.ts`.

## Evidence Panel Primitive

`EvidencePanel` (`src/components/EvidencePanel.tsx`) is the reusable inline
evidence panel with no modal scrim. It maps any selection into
`EvidencePanelData`:

- `title` / `kindLabel` — identity and selection kind.
- `truthLabel` — known labels (`exact`, `derived`, `fallback` → `inferred`)
  render as a colored Truth chip; unknown labels render literally.
- `truth` — envelope basis/level/freshness, or `null` when unavailable.
- `facts` / `sections` — joined label/value rows (empty values omitted).
- `evidence` / `limitations` — supporting evidence and bounded-subset caveats.
- `sourceHref` / `sourceLabel` — optional deep link into indexed source.

Per-surface mappers (`visualizationEvidencePanelData`,
`graphNodeEvidencePanelData`, `graphEdgeEvidencePanelData`) keep pages thin
and testable.

## Service Intelligence Report

`/service-report` and `/service-report/:serviceName` render
`GET /api/v0/investigations/services/{service_name}` coverage state, evidence
families, findings, repository scope, and suggested investigations. Preserve
complete, partial, unsupported, empty, stale, and failure states without showing
stale content on error. Suggested investigations link only when the backing
tool maps to a valid console destination (e.g. `get_service_story`).

## Ask Eshu

`/ask` fronts `POST /api/v0/ask`. The client (`src/api/askEshu.ts`) defaults to
SSE (`Accept: text/event-stream`) with synchronous JSON fallback and abort
support; normalization lives in `src/api/askEshuNormalize.ts`. Components live in
`src/components/ask/`: `AskInput`, `ReasoningTrace`, `AnswerView`,
`ArtifactCard`, `TruthBadge`, `EvidenceList`, and the empty/error states.
Mermaid is **lazy-loaded** (`import`) with `securityLevel: "strict"`, falling
back to the diagram source on failure.

Every answer leads with the truth-class label and evidence. When narration is
off (`answer_prose` empty), the page shows the trace, artifacts, and limitations
without presenting partial results as complete. States are first-class:
streaming, success, partial, evidence-only, disabled (503), bad request (400),
network abort, and demo mode. The capability probe is
`GET /api/v0/status/answer-narration`. Scoped tokens work through the same
allowlisted route gate (non-allowlisted inner tools return 403 and surface as
unsupported tools). No customer or workspace identity is baked into examples.

## Related Docs (eshu monorepo)

- `docs/public/reference/http-api.md`
- `docs/public/reference/truth-label-protocol.md`
- `docs/public/reference/answer-packets.md#visualization-packets`
- `docs/public/use/trace-infrastructure.md#visualization-and-bundles`
