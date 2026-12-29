// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 eshu-hq

package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	sdkotel "github.com/eshu-hq/eshu-sdk/otel"
	"github.com/eshu-hq/eshu-sdk/runtimecontract/buildinfo"
	"github.com/eshu-hq/eshu-sdk/runtimecontract/telemetrycontract"
)

const (
	appName          = "eshu-console"
	componentName    = "console"
	runtimeRoleServe = "serve"

	defaultListenAddr = ":8080"
	defaultDistDir    = "/srv/console"

	readHeaderTimeout = 5 * time.Second
	readTimeout       = 15 * time.Second
	writeTimeout      = 30 * time.Second
	idleTimeout       = 60 * time.Second
	shutdownTimeout   = 5 * time.Second
)

type config struct {
	addr    string
	distDir string
}

type runOptions struct {
	logWriter              io.Writer
	disableGlobalProviders bool
	onListen               func(net.Addr)
}

func main() {
	if handled, err := buildinfo.PrintVersionFlag(os.Args[1:], os.Stdout, appName); handled {
		if err != nil {
			_, _ = fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}

	logger := newConsoleLogger(os.Stderr)
	cfg, err := parseConfig(os.Args[1:], os.Stderr)
	if err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return
		}
		logger.Error("invalid console configuration", "error", err)
		os.Exit(2)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	err = run(ctx, cfg, runOptions{logWriter: os.Stderr})
	stop()
	if err != nil {
		logger.Error("eshu-console exited with error", "error", err)
		os.Exit(1)
	}
}

func newConsoleLogger(w io.Writer) *slog.Logger {
	if w == nil {
		w = io.Discard
	}
	b, err := telemetrycontract.NewBootstrap(appName)
	if err != nil {
		return slog.New(slog.NewJSONHandler(w, nil))
	}
	return telemetrycontract.NewLoggerWithWriter(b, componentName, runtimeRoleServe, w)
}

func parseConfig(args []string, errOut io.Writer) (config, error) {
	fs := flag.NewFlagSet(appName, flag.ContinueOnError)
	fs.SetOutput(errOut)

	var cfg config
	fs.StringVar(&cfg.addr, "addr", defaultListenAddr, "TCP address to listen on")
	fs.StringVar(&cfg.distDir, "dist", defaultDistDir, "Directory containing built console static assets")

	if err := fs.Parse(args); err != nil {
		return config{}, err
	}
	cfg.addr = strings.TrimSpace(cfg.addr)
	cfg.distDir = strings.TrimSpace(cfg.distDir)
	if cfg.addr == "" {
		return config{}, errors.New("-addr must not be empty")
	}
	if cfg.distDir == "" {
		return config{}, errors.New("-dist must not be empty")
	}
	return cfg, nil
}

// run bootstraps telemetry, validates the asset directory, binds the listener,
// and serves requests until ctx is canceled.
func run(ctx context.Context, cfg config, opts runOptions) error {
	logWriter := opts.logWriter
	if logWriter == nil {
		logWriter = os.Stderr
	}

	rt, err := sdkotel.BootstrapService(ctx, sdkotel.ServiceConfig{
		ServiceName:            appName,
		ServiceNamespace:       telemetrycontract.DefaultServiceNamespace,
		ServiceVersion:         buildinfo.AppVersion(),
		Component:              componentName,
		RuntimeRole:            runtimeRoleServe,
		LogWriter:              logWriter,
		DisableGlobalProviders: opts.disableGlobalProviders,
	})
	if err != nil {
		return fmt.Errorf("bootstrap console telemetry: %w", err)
	}
	logger := rt.Logger
	defer func() {
		shutdownTelemetry(rt, logger)
	}()

	info, err := os.Stat(cfg.distDir)
	if err != nil {
		return fmt.Errorf("stat console dist dir %q: %w", cfg.distDir, err)
	}
	if !info.IsDir() {
		return fmt.Errorf("console dist path %q is not a directory", cfg.distDir)
	}

	handler, err := NewInstrumentedHandler(os.DirFS(cfg.distDir), rt)
	if err != nil {
		return fmt.Errorf("init console handler from %q: %w", cfg.distDir, err)
	}

	var lc net.ListenConfig
	ln, err := lc.Listen(ctx, "tcp", cfg.addr)
	if err != nil {
		return fmt.Errorf("listen on %q: %w", cfg.addr, err)
	}
	if opts.onListen != nil {
		opts.onListen(ln.Addr())
	}

	srv := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: readHeaderTimeout,
		ReadTimeout:       readTimeout,
		WriteTimeout:      writeTimeout,
		IdleTimeout:       idleTimeout,
	}

	errCh := make(chan error, 1)
	go func() {
		logger.Info("eshu-console listening",
			"addr", ln.Addr().String(),
			"dist", cfg.distDir,
			"version", buildinfo.AppVersion(),
		)
		if serveErr := srv.Serve(ln); serveErr != nil && !errors.Is(serveErr, http.ErrServerClosed) {
			errCh <- serveErr
			return
		}
		errCh <- nil
	}()

	select {
	case serveErr := <-errCh:
		shutdownTelemetry(rt, logger)
		return serveErr
	case <-ctx.Done():
		logger.Info("eshu-console shutting down")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
		defer cancel()
		if shutdownErr := srv.Shutdown(shutdownCtx); shutdownErr != nil {
			shutdownTelemetry(rt, logger)
			return fmt.Errorf("graceful shutdown: %w", shutdownErr)
		}
		serveErr := <-errCh
		shutdownTelemetry(rt, logger)
		return serveErr
	}
}

func shutdownTelemetry(rt *sdkotel.ServiceRuntime, logger *slog.Logger) {
	if rt == nil {
		return
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	if err := rt.Shutdown(shutdownCtx); err != nil && logger != nil {
		logger.Warn("eshu-console telemetry shutdown failed", "error", err)
	}
}
