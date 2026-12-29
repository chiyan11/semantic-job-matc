package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"time"
)

// Only handle the local development URL. Connection options that redirect the
// PostgreSQL client must never cause a different cluster to start.
func localPostgresAddress(raw string) (string, int, error) {
	invalid := errors.New("LOCAL_POSTGRES_AUTOSTART requires a localhost or 127.0.0.1 PostgreSQL URL with no options except sslmode")
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "postgres" && u.Scheme != "postgresql") ||
		(u.Hostname() != "localhost" && u.Hostname() != "127.0.0.1") || u.Fragment != "" {
		return "", 0, invalid
	}
	query, err := url.ParseQuery(u.RawQuery)
	if err != nil || len(query) > 1 || (len(query) == 1 && !query.Has("sslmode")) {
		return "", 0, invalid
	}
	port := 5432
	if u.Port() != "" {
		port, err = strconv.Atoi(u.Port())
		if err != nil || port < 1 || port > 65535 {
			return "", 0, invalid
		}
	}
	return u.Hostname(), port, nil
}

func ensureLocalPostgres(ctx context.Context, raw string, start func(context.Context, int) error) error {
	host, port, err := localPostgresAddress(raw)
	if err != nil {
		return err
	}
	dialer := net.Dialer{Timeout: time.Second}
	conn, err := dialer.DialContext(ctx, "tcp", net.JoinHostPort(host, strconv.Itoa(port)))
	if err == nil {
		// The normal application connection authenticates and checks the schema.
		// Never replace an existing listener, even on an authentication failure.
		_ = conn.Close()
		return nil
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	return start(ctx, port)
}

func startPortablePostgres(ctx context.Context, port int) error {
	if runtime.GOOS != "windows" {
		return errors.New("LOCAL_POSTGRES_AUTOSTART requires the Windows portable PostgreSQL installation")
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return errors.New("cannot locate portable PostgreSQL in the user profile")
	}
	root := filepath.Join(home, ".local", "pg16")
	data := os.Getenv("PGDATA")
	if data == "" {
		data = filepath.Join(root, "data")
	}
	if !filepath.IsAbs(data) || len(filepath.VolumeName(data)) != 2 {
		return errors.New("PGDATA must be an absolute local drive path")
	}
	ctl := filepath.Join(root, "pgsql", "bin", "pg_ctl.exe")
	if _, err := os.Stat(ctl); err != nil {
		return errors.New("portable PostgreSQL not found in .local/pg16/pgsql/bin")
	}
	if _, err := os.Stat(filepath.Join(data, "PG_VERSION")); err != nil {
		return errors.New("no initialized PostgreSQL data directory, check PGDATA")
	}
	slog.Info("starting local PostgreSQL", "port", port)
	// pg_ctl waits for readiness. The database has its own lifetime and log.
	cmd := exec.CommandContext(ctx, ctl, "-D", data, "-l", filepath.Join(data, "local-start.log"),
		"-o", fmt.Sprintf("-p %d -c listen_addresses=localhost", port), "-w", "-t", "30", "start")
	cmd.Dir = filepath.Dir(ctl)
	// Do not propagate application credentials into the long-running server.
	cmd.Env = []string{"USERPROFILE=" + home, "SystemRoot=" + os.Getenv("SystemRoot"),
		"TEMP=" + os.TempDir(), "TMP=" + os.TempDir(), "PATH=" + filepath.Dir(ctl) + ";" + filepath.Join(os.Getenv("SystemRoot"), "System32")}
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("local PostgreSQL startup failed on port %d, check local-start.log in the data directory: %w", port, err)
	}
	return nil
}
