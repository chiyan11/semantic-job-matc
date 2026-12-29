package config

import (
	"strings"
	"testing"
)

func TestValidateRuntime(t *testing.T) {
	base := Config{AppEnv: "production", DatabaseURL: "postgres://localhost/jobmatc",
		JWTSecret: strings.Repeat("x", 32), JWTExpireHours: 24,
		EmbeddingProvider: "hash", EmbeddingModel: "hash-v1", EmbeddingDim: 256}
	if err := base.Validate(); err != nil {
		t.Fatal(err)
	}
	for name, mutate := range map[string]func(*Config){
		"unknown environment":     func(c *Config) { c.AppEnv = "prod" },
		"production demo":         func(c *Config) { c.SeedDemo = true },
		"short production secret": func(c *Config) { c.JWTSecret = "short" },
		"zero expiry":             func(c *Config) { c.JWTExpireHours = 0 },
		"wildcard":                func(c *Config) { c.CORSAllowOrigins = []string{"*"} },
		"origin path":             func(c *Config) { c.CORSAllowOrigins = []string{"https://example.com/private"} },
		"hash label collision":    func(c *Config) { c.EmbeddingModel = "real-model" },
		"invalid dim":             func(c *Config) { c.EmbeddingDim = 0 },
	} {
		t.Run(name, func(t *testing.T) {
			c := base
			mutate(&c)
			if c.Validate() == nil {
				t.Fatal("invalid configuration accepted")
			}
		})
	}
	base.EmbeddingProvider = "openai_compatible"
	base.EmbeddingAPIBase = "http://127.0.0.1:8080/v1"
	if base.Validate() == nil {
		t.Fatal("should reject hash-v1 with remote provider")
	}
	base.EmbeddingModel = "test-model"
	if err := base.Validate(); err != nil {
		t.Fatal(err)
	}
	base.EmbeddingAPIBase = "http://remote.example/v1"
	if base.Validate() == nil {
		t.Fatal("should reject external HTTP endpoint")
	}
}

func TestLoadInvalidEnvironment(t *testing.T) {
	t.Chdir(t.TempDir())
	for key, val := range map[string]string{
		"SERVER_PORT": "65536", "SERVER_HOST": "localhost:8080", "JWT_EXPIRE_HOURS": "abc",
		"SEED_DEMO": "maybe", "EMBEDDING_DIM": "NaN", "LOCAL_POSTGRES_AUTOSTART": "invalid",
	} {
		t.Run(key, func(t *testing.T) {
			t.Setenv(key, val)
			if _, err := Load(); err == nil || !strings.Contains(err.Error(), key) {
				t.Fatalf("expected error for %s, got %v", key, err)
			}
		})
	}
}

func TestLocalPostgresAutostart(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("APP_ENV", "development")
	t.Setenv("LOCAL_POSTGRES_AUTOSTART", "")
	cfg, err := Load()
	if err != nil || cfg.LocalPostgresAutostart {
		t.Fatalf("expected opt-in only, got %v", err)
	}
	t.Setenv("LOCAL_POSTGRES_AUTOSTART", "true")
	cfg, err = Load()
	if err != nil || !cfg.LocalPostgresAutostart {
		t.Fatalf("development opt-in failed: %v", err)
	}
	t.Setenv("APP_ENV", "production")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "LOCAL_POSTGRES_AUTOSTART") {
		t.Fatalf("expected production refusal, got %v", err)
	}
}
