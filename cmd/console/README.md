# `cmd/console`

Minimal static HTTP server for the built Eshu Console SPA (`dist`),
packaged as `ghcr.io/eshu-hq/eshu-console` via the root `Dockerfile`.

## Contract

- **Startup validation:** Bootstraps canonical telemetry via
  `github.com/eshu-hq/eshu-sdk/otel` (`BootstrapService`,
  `service_name="eshu-console"`, `service_namespace="eshu"`), and fails closed
  at boot if `-dist` does not exist or does not contain a readable regular
  `index.html`.
- **Flags:**
  - `-addr` (default `:8080`): TCP listen address.
  - `-dist` (default `/srv/console`): Directory containing built Vite assets.
  - `--version` / `-v`: Prints binary version via
    `github.com/eshu-hq/eshu-sdk/runtimecontract/buildinfo`.
- **Routes:**
  - `GET`/`HEAD /healthz` and `/readyz`: `200 OK` JSON (`{"status":"ok"}`) with
    `Cache-Control: no-store`. Excluded from `otelhttp` tracing/metrics and
    per-request access logs.
  - `GET`/`HEAD /metrics`: `200 OK` Prometheus text exposition served from a
    private registry (`rt.MetricsHandler()`) with `Cache-Control: no-store` and
    constant `service_name="eshu-console"` and `service_namespace="eshu"`
    labels. Excluded from `otelhttp` tracing/metrics and per-request access
    logs.
  - For `GET`/`HEAD`, `/api`, `/api/*`, `/eshu-api`, `/eshu-api/*`: `404 Not Found`
    with `Cache-Control: no-store` so misrouted API requests never fall back to
    `index.html`.
  - Existing files under `-dist`: Served directly with `http.ServeContent`.
    Hashed Vite assets under `/assets/` receive
    `Cache-Control: public, max-age=31536000, immutable`; `index.html` receives
    `Cache-Control: no-cache`; other static files receive
    `Cache-Control: public, max-age=3600`.
  - Missing paths under `/assets/`: `404 Not Found` (never `index.html`).
  - All other `GET`/`HEAD` paths: SPA fallback serving `index.html` with
    `Cache-Control: no-cache` (including dotted routes such as repository names).
  - Non-`GET`/`HEAD` methods: `405 Method Not Allowed` with `Allow: GET, HEAD`.
- **Security headers:** Sets `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, and
  `Referrer-Policy: strict-origin-when-cross-origin` on every response.
- **Observability, signals, and logs:** Wraps all non-operational routes with
  `sdkotel.WrapHTTPHandler` (with `otelhttp.WithFilter` excluding probes and
  `/metrics`) so inbound W3C `traceparent` headers propagate into request spans
  and canonical JSON logs emitted on `stderr` via
  `telemetrycontract.NewLoggerWithWriter`. Flushes OpenTelemetry providers cleanly
  via `rt.Shutdown(ctx)` on graceful shutdown (`SIGINT`/`SIGTERM`). See
  [docs/reference/telemetry.md](../../docs/reference/telemetry.md).

## Verification

```bash
go test -race -count=1 ./cmd/console/...
```
