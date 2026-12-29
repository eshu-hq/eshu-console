# Telemetry Reference

`eshu-console` combines browser-side W3C Trace Context injection on outbound
`/eshu-api` requests (`src/api/client.ts`) with canonical OpenTelemetry tracing,
Prometheus metrics, health probes, and structured JSON logging in its Go static
server (`cmd/console`) via `github.com/eshu-hq/eshu-sdk/otel`.

## Frontend W3C `traceparent` Injection (`src/api/client.ts`)

Every browser request issued through `EshuApiClient` (`GET` and `POST`) sets a
valid W3C Trace Context v00 `traceparent` header
(`00-<32-hex-trace-id>-<16-hex-span-id>-01`) so browser actions correlate end to
end with `eshu-api` spans and logs:

- **Implementation:** [`src/api/traceparent.ts`](../../src/api/traceparent.ts)
  and [`src/api/client.ts`](../../src/api/client.ts) (zero third-party runtime
  dependencies).
- **Generation and validation:** `isValidTraceparent` enforces W3C version `00`,
  lowercase hex formatting, and non-zero 16-byte `trace-id` and 8-byte
  `span-id`. `resolveTraceparent` preserves a valid caller-supplied
  `options.traceparent` (`ApiRequestOptions`) and mints a fresh non-zero header
  using `crypto.getRandomValues` when omitted or invalid.
- **Coalescing isolation:** Concurrent `GET` request deduplication keys in-flight
  requests by `GET:<path>:<traceparent>` whenever a caller supplies a valid
  `traceparent`, preventing explicitly traced requests from sharing an unrelated
  trace context.

## Go Static Server (`cmd/console`)

`cmd/console` initializes telemetry at startup via
`sdkotel.BootstrapService` (`service_name="eshu-console"`,
`service_namespace="eshu"`, `service_version` from
`runtimecontract/buildinfo.AppVersion()`, `component="console"`,
`runtime_role="serve"`). On `SIGINT` or `SIGTERM`, the server drains in-flight
HTTP requests first and then flushes OpenTelemetry providers cleanly via
`rt.Shutdown(ctx)`.

### Operational Endpoints

All endpoints share the server listener (default `:8080`). Keep `/metrics`,
`/healthz`, and `/readyz` reachable only inside the cluster; expose only SPA and
static asset routes on public ingress.

| Endpoint | Methods | Purpose | Traced / Logged as Request |
| --- | --- | --- | --- |
| `/healthz` | `GET`, `HEAD` | Process liveness (`200 {"status":"ok"}`, `Cache-Control: no-store`) | No |
| `/readyz` | `GET`, `HEAD` | Process readiness (`200 {"status":"ok"}`, `Cache-Control: no-store`) | No |
| `/metrics` | `GET`, `HEAD` | Private-registry Prometheus exposition (`rt.MetricsHandler()`, `Cache-Control: no-store`); other methods return `405` | No |

### Prometheus Metrics

`GET /metrics` serves the private `prometheus.Registry` allocated by
`sdkotel.BootstrapService` (never mutating `prometheus.DefaultRegisterer`):

- **Resource constant labels:** OpenTelemetry metrics exported through the
  Prometheus bridge carry constant labels `service_name="eshu-console"` and
  `service_namespace="eshu"` (including `target_info` before traffic arrives).
- **HTTP server metrics (`otelhttp`):** All non-operational routes record
  standard OpenTelemetry HTTP server metrics such as
  `http_server_request_duration_seconds`,
  `http_server_request_body_size_bytes`,
  `http_server_response_body_size_bytes`, and `http_server_active_requests`.
- **Runtime collectors:** Standard Go (`go_*`) and process (`process_*`)
  collectors are registered on the private registry.

### Inbound W3C Trace Context Propagation

All non-operational HTTP routes are wrapped with `sdkotel.WrapHTTPHandler`
using Eshu's composite W3C `TraceContext` + `Baggage` propagator:

- **Probe and scrape exclusion:** `otelhttp.WithFilter` excludes `/healthz`,
  `/readyz`, and `/metrics` (normalized via `path.Clean`) so liveness probes and
  Prometheus scrapes never emit trace spans or distort HTTP request metrics.
- **Bounded span names:** `otelhttp.WithSpanNameFormatter` maps request methods
  through an allowlist (`GET`, `HEAD`, or `OTHER`) and paths to closed
  low-cardinality route groups (`GET /`, `GET /assets/*`, `GET /api/*`,
  `GET /eshu-api/*`, `GET /*`) so arbitrary HTTP methods and dynamic SPA routes
  never create unbounded span cardinality.
- **Trace continuity and hygiene:** Valid inbound `traceparent` headers preserve
  `trace_id` and create a child server `span_id` visible in both exported spans
  and structured request logs. Missing or malformed `traceparent` headers start
  a fresh root trace and are never echoed into logs.

### Canonical JSON Logs (`stderr`)

`cmd/console` writes canonical JSON logs to `os.Stderr` via
`telemetrycontract.NewLoggerWithWriter` (through `rt.Logger`).

#### Top-level fields

| Field | Type | Value |
| --- | --- | --- |
| `timestamp` | string | UTC RFC3339Nano timestamp |
| `severity_text` | string | `INFO` (2xx/3xx and lifecycle), `WARN` (4xx and non-fatal write/shutdown errors), `ERROR` (5xx and fatal startup errors) |
| `severity_number` | integer | OpenTelemetry severity number (`9` for `INFO`, `13` for `WARN`, `17` for `ERROR`) when an active span context is present |
| `message` | string | Lifecycle event (`"eshu-console listening"`, `"eshu-console shutting down"`) or `"console http request"` |
| `service_name` | string | `"eshu-console"` |
| `service_namespace` | string | `"eshu"` |
| `component` | string | `"console"` |
| `runtime_role` | string | `"serve"` |
| `trace_id` | string | 32-character lowercase hex W3C trace ID injected by `telemetrycontract.TraceHandler` when a span is active |
| `span_id` | string | 16-character lowercase hex W3C server span ID injected by `telemetrycontract.TraceHandler` when a span is active |

#### Per-request fields (`message: "console http request"`)

| Field | Type | Description |
| --- | --- | --- |
| `method` | string | HTTP method (`GET`, `HEAD`, or rejected method) |
| `route` | string | Bounded route group (`/`, `/assets/*`, `/api/*`, `/eshu-api/*`, `/*`) |
| `status` | integer | HTTP response status code |
| `duration_ms` | number | Request handling duration in milliseconds |

Query strings, cookies, authorization headers, `tracestate`, and malformed
`traceparent` header values are never written to logs or `/metrics`.

### OTLP Environment Variables

Prometheus `/metrics` is always enabled on the server listener. OTLP export is
opt-in and incurs zero background exporter overhead when
`OTEL_EXPORTER_OTLP_ENDPOINT` is unset.

| Variable | Default | Effect |
| --- | --- | --- |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | *(unset)* | Enables OTLP trace and metric export when set (URL or `host:port`). |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | `grpc` | Selects OTLP transport: `grpc` or `http/protobuf`. |
| `OTEL_EXPORTER_OTLP_INSECURE` | `false` | Set `true` to disable TLS for bare `host:port` endpoints (`http://` URLs disable TLS automatically). |
