// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 eshu-hq

// Package main runs the eshu-console binary, a minimal static HTTP server for
// the built Eshu Console single-page application (dist).
//
// It bootstraps canonical OpenTelemetry tracing, metrics, Prometheus /metrics
// exposition, and structured JSON stderr logging via
// github.com/eshu-hq/eshu-sdk/otel; serves static assets with immutable caching
// under /assets/; falls back to index.html for client-side SPA routes; wraps
// all non-operational routes with W3C Trace Context propagation while excluding
// /healthz, /readyz, and /metrics from otelhttp tracing; and refuses API
// prefixes (/api, /eshu-api) with 404 so misrouted API traffic never receives
// HTML silently.
package main
