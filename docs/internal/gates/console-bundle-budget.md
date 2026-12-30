# Console Bundle Budget

The console is a single-page operator UI built with Vite. To keep first-load
weight visible and prevent silent regressions, the build has a documented
per-chunk **bundle budget** that is checked after every build.

## How it works

1. `npm run build` builds the console into the generated `dist` directory.
2. The same `build` script then runs `node scripts/console-bundle-budget.mjs`,
   which reads the emitted JavaScript chunks under `dist/assets`, classifies
   each chunk to a stable budget key, and fails (exit code `1`) if any chunk
   exceeds its documented threshold.
3. After the budget gate passes, `build` runs
   `node scripts/console-bundle-report.mjs`, which reads the same emitted
   assets and prints a markdown composition table in local and CI logs.

The gate also guards against a broken or restructured build that ships no
usable JavaScript: if no main entry chunk is present (empty `assets` dir,
CSS-only output, or a Rollup naming change so no `index-*.js` is emitted), it
fails with exit code `2` and an actionable message rather than silently
reporting "0 chunks within budget". Exit codes: `0` pass, `1` a chunk exceeded
its budget, `2` the build is broken or `dist/assets` is unreadable.

Run the required build path locally or in CI:

```bash
npm run build
```

Sizes are **raw, un-gzipped minified bytes** — the same number Vite prints in
its build summary — so the budget output and the Vite log line up.

## Composition report

Run the report after a successful console build:

```bash
node scripts/console-bundle-report.mjs
```

The report prints a stable markdown table with these columns:

| Column        | Meaning                                                                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `chunk`       | Emitted Vite asset filename, including the content hash.                                                                                 |
| `dependency`  | Stable owner label for the chunk, such as `app/main`, `react/react-dom/react-router`, `lucide-react`, or `app/async` when no package owner is known. |
| `KB`          | Raw minified size in kibibytes, matching the budget gate's size basis.                                                                   |
| `first-load?` | `yes` for the main entry and eager vendor chunks; `no` for workspace and other async chunks.                                             |

The command exits non-zero if the built `dist/assets` directory is missing or
if no main `index-*.js` entry chunk is present, so CI does not publish a
report for a broken or CSS-only build.

## Chunk strategy (v2)

The v2 SPA has six workspaces, one per top-level route:

| Route          | Workspace id   | Loading |
| -------------- | -------------- | ------- |
| `/`            | `atlas`        | Eager, in the main entry chunk |
| `/services`    | `services`     | Lazy (`ServiceStoryWorkspace-*.js`) |
| `/repositories`| `repositories` | Lazy (`RepositoriesWorkspace-*.js`) |
| `/security`    | `security`     | Lazy (`SecurityWorkspace-*.js`) |
| `/infra`       | `infra`        | Lazy (`InfraK8sWorkspace-*.js`) |
| `/system`      | `system`       | Lazy (`SystemWorkspace-*.js`) |

`src/App.tsx` code-splits the five non-Atlas workspaces with `React.lazy` and
`Suspense`, so each of them downloads as its own async chunk only when the
operator navigates to it. Atlas, the app shell, and the router stay in the
main entry chunk because `/` is the landing route.

**Vendor code** is split by `manualChunks` in `vite.config.ts` for stable,
cache-friendly downloads: `react`/`react-router` (and the `react-dom` base
entry) into `react-vendor`, and `lucide-react` into `icons`. The function
also reserves a `d3` chunk name for any future `d3-*` package, but no d3
chunk is emitted by the current v2 build.

No diagram or graph-layout library (mermaid, cytoscape, wardley, katex, elk,
or d3) is emitted by the current v2 build. Their budget keys stay in
`scripts/console-bundle-budget.mjs` as caps only, so reintroducing one later
cannot land silently without a ceiling.

### Measured v2 output

A current `npm run build` emits 15 JavaScript chunks. The largest are:

| Chunk (hash omitted)        | Approx. raw size | First load? |
| --------------------------- | ---------------- | ----------- |
| `index-*.js` (main)         | 331.5 KiB        | yes         |
| `useAsyncResource-*.js`     | 133.7 KiB        | no          |
| `sheet-presentation-*.js`   | 38.9 KiB         | no          |
| `SecurityWorkspace-*.js`    | 23.1 KiB         | no          |
| `ServiceStoryWorkspace-*.js`| 20.2 KiB         | no          |
| `icons-*.js`                | 18.2 KiB         | yes         |
| `InfraK8sWorkspace-*.js`    | 11.1 KiB         | no          |
| `SystemWorkspace-*.js`      | 9.6 KiB          | no          |
| `RepositoriesWorkspace-*.js`| 9.4 KiB          | no          |
| `react-vendor-*.js`         | 4.2 KiB          | yes         |

The remaining chunks (`style-*`, `exportDossier-*`, `env-*`, `announce-*`,
and `rolldown-runtime-*`) are each about 2 KiB or smaller. Exact hashes and
sizes vary per build; `npm run build` prints the authoritative table.

## Budgets

Budgets live in `BUDGETS` and `DEFAULT_ASYNC_BUDGET_BYTES` in
`scripts/console-bundle-budget.mjs`. Each threshold has deliberate headroom
over the current measured size so ordinary churn does not trip the gate but a
large regression does. The ELK allowance is an aggregate cap, so duplicate
ELK chunks cannot each consume the full exception.

| Budget key     | Threshold | What it covers                                              |
| -------------- | --------- | ----------------------------------------------------------- |
| `main`         | 450 KiB   | Main entry chunk: app shell, router, Atlas workspace (~36% headroom over 331.5 KiB measured) |
| `react-vendor` | 120 KiB   | `react`, `react-dom`, `react-router`                        |
| `d3`           | 200 KiB   | d3 vendor chunk (not emitted in v2; cap only)               |
| `icons`        | 80 KiB    | `lucide-react` icon set                                     |
| `mermaid`      | 900 KiB   | Mermaid core (not emitted in v2; cap only)                  |
| `cytoscape`    | 700 KiB   | Cytoscape (not emitted in v2; cap only)                     |
| `wardley`      | 900 KiB   | Wardley map diagram (not emitted in v2; cap only)           |
| `katex`        | 400 KiB   | KaTeX math rendering (not emitted in v2; cap only)          |
| `elk`          | 1,500 KiB | ELK layout engine (not emitted in v2; aggregate cap only)   |
| _(default)_    | 700 KiB   | Any other async chunk, including each lazy workspace chunk  |

Vite's chunk-size warning threshold is set to `450` (matching the `main`
budget) in `vite.config.ts` so Vite warnings align with the budget gate. The
bundle budget script is the authoritative gate, not the Vite warning. The ELK
allowance is limited to hashed `elk-*.js` assets; other async chunks still
use the 700 KiB default.

## Changing a threshold

When a chunk legitimately needs to grow:

1. Reduce it first if you can (lazy-load or split the offending code).
2. If the growth is justified, raise the threshold in
   `scripts/console-bundle-budget.mjs`, update the table above in the same
   change, and explain why in the change description.

Never raise a threshold just to make a red gate green without understanding
why the chunk grew.
