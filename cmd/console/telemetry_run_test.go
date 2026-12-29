// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 eshu-hq

package main

import (
	"bytes"
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/eshu-hq/eshu-sdk/runtimecontract/telemetrycontract"
)

func TestFormatHTTPSpanNameBoundsUnusualMethodsAndMetricsStayLowCardinality(t *testing.T) {
	var logs lockedBuffer
	rt, exporter := newTestServiceRuntime(t, &logs)
	handler, err := NewInstrumentedHandler(testDistFS(), rt)
	if err != nil {
		t.Fatalf("NewInstrumentedHandler: %v", err)
	}

	req := httptest.NewRequest("CUSTOMMETHOD", "/services/deep/id-99999", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("CUSTOMMETHOD /services/deep/id-99999: status = %d, want 405", rec.Code)
	}

	spans := exporter.GetSpans()
	if len(spans) != 1 {
		t.Fatalf("expected 1 span, got %d", len(spans))
	}
	if got := spans[0].Name; got != "OTHER /*" {
		t.Fatalf("span name = %q, want %q", got, "OTHER /*")
	}

	metricsRec := httptest.NewRecorder()
	handler.ServeHTTP(metricsRec, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	if metricsRec.Code != http.StatusOK {
		t.Fatalf("GET /metrics: status = %d, want 200", metricsRec.Code)
	}
	metricsText := metricsRec.Body.String()
	if strings.Contains(metricsText, "id-99999") || strings.Contains(metricsText, "CUSTOMMETHOD") {
		t.Fatalf("high-cardinality path or arbitrary method leaked into /metrics:\n%s", metricsText)
	}
}

func TestRunExposesMetricsProbesCanonicalLogsAndShutsDownCleanly(t *testing.T) {
	t.Setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "")

	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<!doctype html><html>ok</html>"), 0o600); err != nil {
		t.Fatalf("write index.html: %v", err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	var logs lockedBuffer
	addrCh := make(chan net.Addr, 1)
	errCh := make(chan error, 1)
	go func() {
		errCh <- run(ctx, config{addr: "127.0.0.1:0", distDir: dir}, runOptions{
			logWriter:              &logs,
			disableGlobalProviders: true,
			onListen: func(a net.Addr) {
				addrCh <- a
			},
		})
	}()

	var bound net.Addr
	select {
	case bound = <-addrCh:
	case err := <-errCh:
		t.Fatalf("run exited early: %v", err)
	case <-time.After(5 * time.Second):
		t.Fatal("timed out waiting for listener")
	}

	baseURL := "http://" + bound.String()

	for _, probe := range []string{"/healthz", "/readyz"} {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, baseURL+probe, nil)
		if err != nil {
			t.Fatalf("NewRequestWithContext(%s): %v", probe, err)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("GET %s: %v", probe, err)
		}
		body, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK || !bytes.Contains(body, []byte(`"ok"`)) {
			t.Fatalf("GET %s: unexpected %d %q", probe, resp.StatusCode, string(body))
		}
	}

	const wantTraceID = "0123456789abcdef0123456789abcdef"
	spaReq, err := http.NewRequestWithContext(ctx, http.MethodGet, baseURL+"/services", nil)
	if err != nil {
		t.Fatalf("NewRequestWithContext(/services): %v", err)
	}
	spaReq.Header.Set("traceparent", "00-"+wantTraceID+"-1111222233334444-01")
	spaResp, err := http.DefaultClient.Do(spaReq)
	if err != nil {
		t.Fatalf("GET /services: %v", err)
	}
	spaBody, _ := io.ReadAll(spaResp.Body)
	_ = spaResp.Body.Close()
	if spaResp.StatusCode != http.StatusOK || !bytes.Contains(spaBody, []byte("<html>ok</html>")) {
		t.Fatalf("GET /services: unexpected %d %q", spaResp.StatusCode, string(spaBody))
	}

	metricsReq, err := http.NewRequestWithContext(ctx, http.MethodGet, baseURL+"/metrics", nil)
	if err != nil {
		t.Fatalf("NewRequestWithContext(/metrics): %v", err)
	}
	metricsResp, err := http.DefaultClient.Do(metricsReq)
	if err != nil {
		t.Fatalf("GET /metrics: %v", err)
	}
	metricsBody, _ := io.ReadAll(metricsResp.Body)
	_ = metricsResp.Body.Close()
	if metricsResp.StatusCode != http.StatusOK {
		t.Fatalf("GET /metrics: status = %d, want 200", metricsResp.StatusCode)
	}
	metricsText := string(metricsBody)
	for _, want := range []string{
		`service_name="eshu-console"`,
		`service_namespace="eshu"`,
		"http_server_request_duration_seconds",
	} {
		if !strings.Contains(metricsText, want) {
			t.Fatalf("GET /metrics missing %q:\n%s", want, metricsText)
		}
	}

	cancel()
	select {
	case err := <-errCh:
		if err != nil {
			t.Fatalf("run returned error on shutdown: %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("timed out waiting for graceful shutdown")
	}

	entries := decodeJSONLines(t, logs.String())
	if len(entries) < 3 {
		t.Fatalf("expected at least 3 canonical log entries (listen, request, shutdown), got %d:\n%s", len(entries), logs.String())
	}

	var sawListen, sawRequestWithTrace, sawShutdown bool
	for _, entry := range entries {
		if entry["service_name"] != appName || entry["service_namespace"] != telemetrycontract.DefaultServiceNamespace {
			t.Errorf("log entry missing canonical service attributes: %+v", entry)
		}
		switch entry["message"] {
		case "eshu-console listening":
			sawListen = true
		case "eshu-console shutting down":
			sawShutdown = true
		case "console http request":
			if entry["trace_id"] == wantTraceID && entry["span_id"] != "" && entry["span_id"] != nil {
				sawRequestWithTrace = true
			}
		}
	}
	if !sawListen || !sawRequestWithTrace || !sawShutdown {
		t.Fatalf("missing expected log milestones (listen=%v, tracedRequest=%v, shutdown=%v)\nraw:\n%s",
			sawListen, sawRequestWithTrace, sawShutdown, logs.String())
	}
}
