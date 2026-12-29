// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 eshu-hq

package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	sdkotel "github.com/eshu-hq/eshu-sdk/otel"
	"github.com/eshu-hq/eshu-sdk/runtimecontract/telemetrycontract"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
)

type lockedBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *lockedBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.Write(p)
}

func (b *lockedBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.String()
}

func newTestServiceRuntime(t *testing.T, logWriter io.Writer) (*sdkotel.ServiceRuntime, *tracetest.InMemoryExporter) {
	t.Helper()

	rt, err := sdkotel.BootstrapService(context.Background(), sdkotel.ServiceConfig{
		ServiceName:            appName,
		ServiceNamespace:       telemetrycontract.DefaultServiceNamespace,
		ServiceVersion:         "test-version",
		Component:              componentName,
		RuntimeRole:            runtimeRoleServe,
		LogWriter:              logWriter,
		DisableGlobalProviders: true,
	})
	if err != nil {
		t.Fatalf("BootstrapService: %v", err)
	}
	exporter := tracetest.NewInMemoryExporter()
	rt.TracerProvider.RegisterSpanProcessor(sdktrace.NewSimpleSpanProcessor(exporter))
	t.Cleanup(func() {
		if err := rt.Shutdown(context.Background()); err != nil {
			t.Errorf("ServiceRuntime.Shutdown: %v", err)
		}
	})
	return rt, exporter
}

func decodeJSONLines(t *testing.T, raw string) []map[string]any {
	t.Helper()

	var entries []map[string]any
	for _, line := range strings.Split(strings.TrimSpace(raw), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		var entry map[string]any
		if err := json.Unmarshal([]byte(line), &entry); err != nil {
			t.Fatalf("unmarshal JSON log line %q: %v", line, err)
		}
		entries = append(entries, entry)
	}
	return entries
}

func TestNewInstrumentedHandlerRejectsInvalidInputs(t *testing.T) {
	t.Parallel()

	if _, err := NewInstrumentedHandler(testDistFS(), nil); err == nil {
		t.Fatal("expected error for nil ServiceRuntime")
	}
	if _, err := NewInstrumentedHandler(testDistFS(), &sdkotel.ServiceRuntime{}); err == nil {
		t.Fatal("expected error for ServiceRuntime with nil MetricsHandler")
	}
	rt, _ := newTestServiceRuntime(t, io.Discard)
	if _, err := NewInstrumentedHandler(nil, rt); err == nil {
		t.Fatal("expected error for nil distFS")
	}
}

func TestInstrumentedHandlerMetricsEndpoint(t *testing.T) {
	t.Parallel()

	var logs lockedBuffer
	rt, _ := newTestServiceRuntime(t, &logs)
	handler, err := NewInstrumentedHandler(testDistFS(), rt)
	if err != nil {
		t.Fatalf("NewInstrumentedHandler: %v", err)
	}

	// Verify /metrics responds 200 with canonical service labels before any traffic.
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /metrics: status = %d, want 200", rec.Code)
	}
	if got := rec.Header().Get("Cache-Control"); got != cacheControlNoStore {
		t.Fatalf("GET /metrics: Cache-Control = %q, want %q", got, cacheControlNoStore)
	}
	assertSecurityHeaders(t, rec.Header())

	initialBody := rec.Body.String()
	if !strings.Contains(initialBody, `service_name="eshu-console"`) {
		t.Fatalf("GET /metrics missing service_name label:\n%s", initialBody)
	}
	if !strings.Contains(initialBody, `service_namespace="eshu"`) {
		t.Fatalf("GET /metrics missing service_namespace label:\n%s", initialBody)
	}

	// Serve a static/SPA request and verify otelhttp metrics appear with service labels.
	spaRec := httptest.NewRecorder()
	handler.ServeHTTP(spaRec, httptest.NewRequest(http.MethodGet, "/services", nil))
	if spaRec.Code != http.StatusOK {
		t.Fatalf("GET /services: status = %d, want 200", spaRec.Code)
	}

	afterRec := httptest.NewRecorder()
	handler.ServeHTTP(afterRec, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	if afterRec.Code != http.StatusOK {
		t.Fatalf("GET /metrics after traffic: status = %d, want 200", afterRec.Code)
	}
	afterBody := afterRec.Body.String()
	if !strings.Contains(afterBody, "http_server_request_duration_seconds") {
		t.Fatalf("GET /metrics missing http_server_request_duration_seconds:\n%s", afterBody)
	}

	// HEAD /metrics must succeed with identical headers and empty body.
	headRec := httptest.NewRecorder()
	handler.ServeHTTP(headRec, httptest.NewRequest(http.MethodHead, "/metrics", nil))
	if headRec.Code != http.StatusOK {
		t.Fatalf("HEAD /metrics: status = %d, want 200", headRec.Code)
	}
	if got := headRec.Header().Get("Cache-Control"); got != cacheControlNoStore {
		t.Fatalf("HEAD /metrics: Cache-Control = %q, want %q", got, cacheControlNoStore)
	}
	assertSecurityHeaders(t, headRec.Header())

	// POST /metrics must fail closed with 405.
	postRec := httptest.NewRecorder()
	handler.ServeHTTP(postRec, httptest.NewRequest(http.MethodPost, "/metrics", nil))
	if postRec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("POST /metrics: status = %d, want 405", postRec.Code)
	}
	if got := postRec.Header().Get("Allow"); got != "GET, HEAD" {
		t.Fatalf("POST /metrics: Allow = %q, want %q", got, "GET, HEAD")
	}

	// Uninstrumented NewHandler must never serve index.html on /metrics.
	plainHandler, err := NewHandler(testDistFS(), nil)
	if err != nil {
		t.Fatalf("NewHandler: %v", err)
	}
	plainRec := httptest.NewRecorder()
	plainHandler.ServeHTTP(plainRec, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	if plainRec.Code != http.StatusNotFound {
		t.Fatalf("plain GET /metrics: status = %d, want 404", plainRec.Code)
	}
	if strings.Contains(plainRec.Body.String(), "eshu-console") {
		t.Fatalf("plain GET /metrics fell back to index.html: %q", plainRec.Body.String())
	}
}

func TestInstrumentedHandlerMalformedTraceparentStartsFreshRootTrace(t *testing.T) {
	t.Parallel()

	var logs lockedBuffer
	rt, exporter := newTestServiceRuntime(t, &logs)
	handler, err := NewInstrumentedHandler(testDistFS(), rt)
	if err != nil {
		t.Fatalf("NewInstrumentedHandler: %v", err)
	}

	const malformed = "not-a-valid-traceparent-secret-canary"
	req := httptest.NewRequest(http.MethodGet, "/services", nil)
	req.Header.Set("traceparent", malformed)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("GET /services: status = %d, want 200", rec.Code)
	}
	spans := exporter.GetSpans()
	if len(spans) != 1 {
		t.Fatalf("recorded spans = %d, want 1", len(spans))
	}
	if !spans[0].SpanContext.IsValid() || spans[0].Parent.IsValid() {
		t.Fatalf("expected valid fresh root span, got span=%+v parent=%+v", spans[0].SpanContext, spans[0].Parent)
	}
	rawLogs := logs.String()
	if strings.Contains(rawLogs, malformed) {
		t.Fatalf("malformed traceparent leaked into logs:\n%s", rawLogs)
	}
	entries := decodeJSONLines(t, rawLogs)
	if len(entries) != 1 {
		t.Fatalf("log entries = %d, want 1", len(entries))
	}
	if entries[0]["trace_id"] != spans[0].SpanContext.TraceID().String() {
		t.Fatalf("log trace_id = %v, want %s", entries[0]["trace_id"], spans[0].SpanContext.TraceID().String())
	}
	if entries[0]["span_id"] != spans[0].SpanContext.SpanID().String() {
		t.Fatalf("log span_id = %v, want %s", entries[0]["span_id"], spans[0].SpanContext.SpanID().String())
	}
}

func TestInstrumentedHandlerExcludesProbesAndMetricsFromTracing(t *testing.T) {
	t.Parallel()

	var logs lockedBuffer
	rt, exporter := newTestServiceRuntime(t, &logs)
	handler, err := NewInstrumentedHandler(testDistFS(), rt)
	if err != nil {
		t.Fatalf("NewInstrumentedHandler: %v", err)
	}

	const traceparent = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"
	for _, target := range []string{"/healthz", "/readyz", "/metrics", "//healthz", "/foo/../metrics"} {
		req := httptest.NewRequest(http.MethodGet, target, nil)
		req.Header.Set("traceparent", traceparent)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("GET %s: status = %d, want 200", target, rec.Code)
		}
		assertSecurityHeaders(t, rec.Header())
	}

	if spans := exporter.GetSpans(); len(spans) != 0 {
		t.Fatalf("expected 0 spans for probe and /metrics requests, got %d: %+v", len(spans), spans)
	}
	if got := strings.TrimSpace(logs.String()); got != "" {
		t.Fatalf("expected no request logs for probe and /metrics requests, got:\n%s", got)
	}
}

func TestInstrumentedHandlerPropagatesW3CTraceparentIntoSpansAndLogs(t *testing.T) {
	t.Parallel()

	var logs lockedBuffer
	rt, exporter := newTestServiceRuntime(t, &logs)
	handler, err := NewInstrumentedHandler(testDistFS(), rt)
	if err != nil {
		t.Fatalf("NewInstrumentedHandler: %v", err)
	}

	const (
		wantTraceID  = "4bf92f3577b34da6a3ce929d0e0e4736"
		parentSpanID = "00f067aa0ba902b7"
		traceparent  = "00-" + wantTraceID + "-" + parentSpanID + "-01"
	)

	cases := []struct {
		path         string
		wantStatus   int
		wantSpanName string
		wantRoute    string
		wantSeverity string
	}{
		{
			path:         "/services",
			wantStatus:   http.StatusOK,
			wantSpanName: "GET /*",
			wantRoute:    "/*",
			wantSeverity: "INFO",
		},
		{
			path:         "/assets/app-abc123.js",
			wantStatus:   http.StatusOK,
			wantSpanName: "GET /assets/*",
			wantRoute:    "/assets/*",
			wantSeverity: "INFO",
		},
		{
			path:         "/api/v0/status",
			wantStatus:   http.StatusNotFound,
			wantSpanName: "GET /api/*",
			wantRoute:    "/api/*",
			wantSeverity: "WARN",
		},
	}

	for _, tc := range cases {
		req := httptest.NewRequest(http.MethodGet, tc.path, nil)
		req.Header.Set("traceparent", traceparent)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != tc.wantStatus {
			t.Fatalf("GET %s: status = %d, want %d", tc.path, rec.Code, tc.wantStatus)
		}
	}

	spans := exporter.GetSpans()
	if len(spans) != len(cases) {
		t.Fatalf("recorded spans = %d, want %d", len(spans), len(cases))
	}

	entries := decodeJSONLines(t, logs.String())
	if len(entries) != len(cases) {
		t.Fatalf("recorded log entries = %d, want %d\nraw:\n%s", len(entries), len(cases), logs.String())
	}

	for i, tc := range cases {
		span := spans[i]
		if span.Name != tc.wantSpanName {
			t.Errorf("case %d (%s): span name = %q, want %q", i, tc.path, span.Name, tc.wantSpanName)
		}
		if got := span.SpanContext.TraceID().String(); got != wantTraceID {
			t.Errorf("case %d (%s): span trace_id = %q, want %q", i, tc.path, got, wantTraceID)
		}
		if got := span.Parent.SpanID().String(); got != parentSpanID {
			t.Errorf("case %d (%s): span parent_id = %q, want %q", i, tc.path, got, parentSpanID)
		}
		serverSpanID := span.SpanContext.SpanID().String()
		if serverSpanID == "" || serverSpanID == parentSpanID {
			t.Errorf("case %d (%s): expected fresh server span_id, got %q", i, tc.path, serverSpanID)
		}

		entry := entries[i]
		if entry["service_name"] != appName {
			t.Errorf("case %d: service_name = %v, want %q", i, entry["service_name"], appName)
		}
		if entry["service_namespace"] != telemetrycontract.DefaultServiceNamespace {
			t.Errorf("case %d: service_namespace = %v, want %q", i, entry["service_namespace"], telemetrycontract.DefaultServiceNamespace)
		}
		if entry["component"] != componentName {
			t.Errorf("case %d: component = %v, want %q", i, entry["component"], componentName)
		}
		if entry["runtime_role"] != runtimeRoleServe {
			t.Errorf("case %d: runtime_role = %v, want %q", i, entry["runtime_role"], runtimeRoleServe)
		}
		if entry["severity_text"] != tc.wantSeverity {
			t.Errorf("case %d: severity_text = %v, want %q", i, entry["severity_text"], tc.wantSeverity)
		}
		if entry["trace_id"] != wantTraceID {
			t.Errorf("case %d: log trace_id = %v, want %q", i, entry["trace_id"], wantTraceID)
		}
		if entry["span_id"] != serverSpanID {
			t.Errorf("case %d: log span_id = %v, want %q", i, entry["span_id"], serverSpanID)
		}
		if entry["route"] != tc.wantRoute {
			t.Errorf("case %d: log route = %v, want %q", i, entry["route"], tc.wantRoute)
		}
		if _, ok := entry["timestamp"].(string); !ok {
			t.Errorf("case %d: missing string timestamp: %+v", i, entry)
		}
		if _, ok := entry["severity_number"].(float64); !ok {
			t.Errorf("case %d: missing numeric severity_number: %+v", i, entry)
		}
	}
}

func TestInstrumentedHandlerConcurrentRequestsAndScrape(t *testing.T) {
	t.Parallel()

	var logs lockedBuffer
	rt, _ := newTestServiceRuntime(t, &logs)
	handler, err := NewInstrumentedHandler(testDistFS(), rt)
	if err != nil {
		t.Fatalf("NewInstrumentedHandler: %v", err)
	}

	paths := []string{"/", "/services", "/assets/app-abc123.js", "/healthz", "/readyz", "/metrics", "/api/v0/status"}
	var wg sync.WaitGroup
	for g := range 8 {
		wg.Add(1)
		go func(worker int) {
			defer wg.Done()
			for i := range 20 {
				target := paths[(worker+i)%len(paths)]
				req := httptest.NewRequest(http.MethodGet, target, nil)
				req.Header.Set("traceparent", "00-0123456789abcdef0123456789abcdef-1111222233334444-01")
				rec := httptest.NewRecorder()
				handler.ServeHTTP(rec, req)
				if target == "/api/v0/status" {
					if rec.Code != http.StatusNotFound {
						t.Errorf("GET %s: status = %d, want 404", target, rec.Code)
					}
				} else if rec.Code != http.StatusOK {
					t.Errorf("GET %s: status = %d, want 200", target, rec.Code)
				}
			}
		}(g)
	}
	wg.Wait()
}
