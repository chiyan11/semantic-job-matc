package main

import (
	"context"
	"errors"
	"net"
	"testing"
)

func TestLocalPostgresAddress(t *testing.T) {
	for _, tc := range []struct {
		url  string
		port int
	}{
		{"postgres://localhost/jobmatc", 5432},
		{"postgresql://127.0.0.1:45432/jobmatc?sslmode=disable", 45432},
	} {
		if _, p, err := localPostgresAddress(tc.url); err != nil || p != tc.port {
			t.Errorf("port = %d, error = %v", p, err)
		}
	}
	for _, v := range []string{
		"postgres://db.example/jobmatc", "postgres://localhost:65536/db", "postgres://localhost:0/db",
		"postgres://localhost/db?host=other", "postgres://localhost/db?sslmode=disable&port=5433",
		"postgres://localhost/db?service=other", "postgres://localhost/db?hostaddr=127.0.0.1",
		"host=localhost dbname=db", "http://localhost/db", "postgres://localhost/db?bad=%zz",
	} {
		if _, _, err := localPostgresAddress(v); err == nil {
			t.Error("unexpectedly accepted non-local or invalid URL")
		}
	}
}

func TestEnsureLocalPostgres(t *testing.T) {
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = l.Close() })
	raw := "postgres://" + l.Addr().String() + "/jobmatc"
	calls := 0
	failed := errors.New("start failed")
	start := func(_ context.Context, port int) error {
		calls++
		if port != l.Addr().(*net.TCPAddr).Port {
			t.Fatal("wrong port")
		}
		return failed
	}
	if err := ensureLocalPostgres(t.Context(), raw, start); err != nil || calls != 0 {
		t.Fatal("tried to start a second instance")
	}
	if err := l.Close(); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if err := ensureLocalPostgres(ctx, raw, start); !errors.Is(err, context.Canceled) || calls != 0 {
		t.Fatal("started after cancellation")
	}
	if err := ensureLocalPostgres(t.Context(), raw, start); !errors.Is(err, failed) || calls != 1 {
		t.Fatal("startup failure must be reported exactly once")
	}
}
