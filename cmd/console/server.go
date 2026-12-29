// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 eshu-hq

package main

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"path"
	"strings"
	"time"

	sdkotel "github.com/eshu-hq/eshu-sdk/otel"
	"go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp"
)

const (
	indexFileName          = "index.html"
	cacheControlNoStore    = "no-store"
	cacheControlNoCache    = "no-cache"
	cacheControlImmutable  = "public, max-age=31536000, immutable"
	cacheControlStaticFile = "public, max-age=3600"
)

var healthBody = []byte("{\"status\":\"ok\"}\n")

// Server serves the built Eshu Console SPA, operational probes, and Prometheus
// metrics from a read-only filesystem.
type Server struct {
	distFS         fs.FS
	indexBytes     []byte
	indexMod       time.Time
	logger         *slog.Logger
	metricsHandler http.Handler
}

// NewHandler validates that distFS contains a readable regular index.html and
// returns an HTTP handler serving static assets, SPA fallback, and probes.
func NewHandler(distFS fs.FS, logger *slog.Logger) (http.Handler, error) {
	return newServer(distFS, logger, nil)
}

// NewInstrumentedHandler constructs the console HTTP handler wired to rt's
// private Prometheus /metrics endpoint, canonical JSON logger, and otelhttp
// middleware with W3C Trace Context propagation. Probe and /metrics routes are
// excluded from otelhttp tracing via otelhttp.WithFilter.
func NewInstrumentedHandler(distFS fs.FS, rt *sdkotel.ServiceRuntime) (http.Handler, error) {
	if rt == nil {
		return nil, errors.New("telemetry service runtime is required")
	}
	metricsHandler := rt.MetricsHandler()
	if metricsHandler == nil {
		return nil, errors.New("telemetry service runtime metrics handler is required")
	}

	srv, err := newServer(distFS, rt.Logger, metricsHandler)
	if err != nil {
		return nil, err
	}

	opts := []otelhttp.Option{
		otelhttp.WithFilter(shouldInstrumentRequest),
		otelhttp.WithSpanNameFormatter(formatHTTPSpanName),
	}
	if rt.Propagator != nil {
		opts = append(opts, otelhttp.WithPropagators(rt.Propagator))
	}
	if rt.TracerProvider != nil {
		opts = append(opts, otelhttp.WithTracerProvider(rt.TracerProvider))
	}
	if rt.MeterProvider != nil {
		opts = append(opts, otelhttp.WithMeterProvider(rt.MeterProvider))
	}

	return sdkotel.WrapHTTPHandler(srv, appName, opts...), nil
}

func newServer(distFS fs.FS, logger *slog.Logger, metricsHandler http.Handler) (*Server, error) {
	if distFS == nil {
		return nil, errors.New("dist filesystem is required")
	}
	if logger == nil {
		logger = newConsoleLogger(io.Discard)
	}

	f, err := distFS.Open(indexFileName)
	if err != nil {
		return nil, fmt.Errorf("open %s: %w", indexFileName, err)
	}
	defer func() { _ = f.Close() }()

	stat, err := f.Stat()
	if err != nil {
		return nil, fmt.Errorf("stat %s: %w", indexFileName, err)
	}
	if stat.IsDir() {
		return nil, fmt.Errorf("%s is a directory", indexFileName)
	}
	indexBytes, err := io.ReadAll(f)
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", indexFileName, err)
	}
	if len(indexBytes) == 0 {
		return nil, fmt.Errorf("%s is empty", indexFileName)
	}

	return &Server{
		distFS:         distFS,
		indexBytes:     indexBytes,
		indexMod:       stat.ModTime(),
		logger:         logger,
		metricsHandler: metricsHandler,
	}, nil
}

// ServeHTTP handles operational routes (/healthz, /readyz, /metrics), static
// file delivery, and SPA fallback.
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	setSecurityHeaders(w.Header())
	cleanURLPath := path.Clean("/" + r.URL.Path)

	if isOperationalPath(cleanURLPath) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			serveMethodNotAllowed(w)
			return
		}
		switch cleanURLPath {
		case "/healthz", "/readyz":
			s.serveHealth(w, r)
		case "/metrics":
			if s.metricsHandler == nil {
				s.serveNotFound(w)
				return
			}
			w.Header().Set("Cache-Control", cacheControlNoStore)
			s.metricsHandler.ServeHTTP(w, r)
		}
		return
	}

	start := time.Now()
	rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
	s.serveApplication(rec, r, cleanURLPath)
	s.logRequest(r, cleanURLPath, rec.status, time.Since(start))
}

func (s *Server) serveApplication(w http.ResponseWriter, r *http.Request, cleanURLPath string) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		serveMethodNotAllowed(w)
		return
	}

	if isReservedAPIPrefix(cleanURLPath) {
		s.serveNotFound(w)
		return
	}

	relPath := strings.TrimPrefix(cleanURLPath, "/")
	if relPath == "" || relPath == indexFileName {
		s.serveIndex(w, r)
		return
	}

	if fs.ValidPath(relPath) && s.tryServeFile(w, r, relPath) {
		return
	}

	// Missing hashed assets under /assets/ must never receive index.html.
	if relPath == "assets" || strings.HasPrefix(relPath, "assets/") {
		s.serveNotFound(w)
		return
	}

	s.serveIndex(w, r)
}

func (s *Server) logRequest(r *http.Request, cleanPath string, status int, duration time.Duration) {
	attrs := []any{
		"method", r.Method,
		"route", classifyRoute(cleanPath),
		"status", status,
		"duration_ms", float64(duration.Microseconds()) / 1000.0,
	}
	switch {
	case status >= http.StatusInternalServerError:
		s.logger.ErrorContext(r.Context(), "console http request", attrs...)
	case status >= http.StatusBadRequest:
		s.logger.WarnContext(r.Context(), "console http request", attrs...)
	default:
		s.logger.InfoContext(r.Context(), "console http request", attrs...)
	}
}

func (s *Server) serveHealth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", cacheControlNoStore)
	w.WriteHeader(http.StatusOK)
	if r.Method == http.MethodHead {
		return
	}
	if _, err := w.Write(healthBody); err != nil {
		s.logger.WarnContext(r.Context(), "failed to write health response", "path", r.URL.Path, "error", err)
	}
}

func (s *Server) serveNotFound(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", cacheControlNoStore)
	http.Error(w, "not found", http.StatusNotFound)
}

func serveMethodNotAllowed(w http.ResponseWriter) {
	w.Header().Set("Allow", "GET, HEAD")
	w.Header().Set("Cache-Control", cacheControlNoStore)
	http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
}

func (s *Server) serveIndex(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", cacheControlNoCache)
	http.ServeContent(w, r, indexFileName, s.indexMod, bytes.NewReader(s.indexBytes))
}

func (s *Server) tryServeFile(w http.ResponseWriter, r *http.Request, relPath string) bool {
	f, err := s.distFS.Open(relPath)
	if err != nil {
		return false
	}
	defer func() { _ = f.Close() }()

	stat, err := f.Stat()
	if err != nil || stat.IsDir() {
		return false
	}

	if strings.HasPrefix(relPath, "assets/") {
		w.Header().Set("Cache-Control", cacheControlImmutable)
	} else {
		w.Header().Set("Cache-Control", cacheControlStaticFile)
	}

	if rs, ok := f.(io.ReadSeeker); ok {
		http.ServeContent(w, r, stat.Name(), stat.ModTime(), rs)
		return true
	}

	data, err := io.ReadAll(f)
	if err != nil {
		s.logger.WarnContext(r.Context(), "failed to read static asset", "path", relPath, "error", err)
		w.Header().Set("Cache-Control", cacheControlNoStore)
		http.Error(w, "internal server error", http.StatusInternalServerError)
		return true
	}
	http.ServeContent(w, r, stat.Name(), stat.ModTime(), bytes.NewReader(data))
	return true
}

func isOperationalPath(cleanPath string) bool {
	switch cleanPath {
	case "/healthz", "/readyz", "/metrics":
		return true
	default:
		return false
	}
}

func shouldInstrumentRequest(r *http.Request) bool {
	if r == nil || r.URL == nil {
		return false
	}
	return !isOperationalPath(path.Clean("/" + r.URL.Path))
}

func classifyRoute(cleanPath string) string {
	switch {
	case cleanPath == "/" || cleanPath == "/"+indexFileName:
		return "/"
	case cleanPath == "/assets" || strings.HasPrefix(cleanPath, "/assets/"):
		return "/assets/*"
	case cleanPath == "/api" || strings.HasPrefix(cleanPath, "/api/"):
		return "/api/*"
	case cleanPath == "/eshu-api" || strings.HasPrefix(cleanPath, "/eshu-api/"):
		return "/eshu-api/*"
	default:
		return "/*"
	}
}

func normalizeHTTPMethod(method string) string {
	switch method {
	case http.MethodGet, http.MethodHead:
		return method
	default:
		return "OTHER"
	}
}

func formatHTTPSpanName(_ string, r *http.Request) string {
	if r == nil || r.URL == nil {
		return appName
	}
	return normalizeHTTPMethod(r.Method) + " " + classifyRoute(path.Clean("/"+r.URL.Path))
}

func isReservedAPIPrefix(cleanPath string) bool {
	return cleanPath == "/api" ||
		strings.HasPrefix(cleanPath, "/api/") ||
		cleanPath == "/eshu-api" ||
		strings.HasPrefix(cleanPath, "/eshu-api/")
}

func setSecurityHeaders(h http.Header) {
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Frame-Options", "DENY")
	h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
}

type statusRecorder struct {
	http.ResponseWriter
	status      int
	wroteHeader bool
}

func (r *statusRecorder) WriteHeader(code int) {
	if !r.wroteHeader {
		r.status = code
		r.wroteHeader = true
		r.ResponseWriter.WriteHeader(code)
	}
}

func (r *statusRecorder) Write(b []byte) (int, error) {
	if !r.wroteHeader {
		r.status = http.StatusOK
		r.wroteHeader = true
	}
	return r.ResponseWriter.Write(b)
}

func (r *statusRecorder) Unwrap() http.ResponseWriter {
	return r.ResponseWriter
}
