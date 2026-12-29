package config

import (
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"

	"github.com/joho/godotenv"
)

// Config holds all runtime configuration loaded from environment variables.
type Config struct {
	AppEnv                 string
	ServerHost             string
	ServerPort             string
	DatabaseURL            string
	JWTSecret              string
	JWTExpireHours         int
	EmbeddingProvider      string
	EmbeddingModel         string
	EmbeddingDim           int
	EmbeddingAPIBase       string
	EmbeddingAPIKey        string
	CORSAllowOrigins       []string
	SeedDemo               bool
	LocalPostgresAutostart bool
}

func Load() (Config, error) {
	// Only load the nearest file. Process variables always take priority.
	for _, path := range []string{".env", "../.env", "../../.env"} {
		err := godotenv.Load(path)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			return Config{}, fmt.Errorf("cannot read %s, check permissions and syntax", path)
		}
		break
	}
	env := strings.ToLower(getEnv("APP_ENV", "development"))
	autostart, err := strconv.ParseBool(getEnv("LOCAL_POSTGRES_AUTOSTART", "false"))
	if err != nil {
		return Config{}, errors.New("LOCAL_POSTGRES_AUTOSTART must be true or false")
	}
	seed, err := strconv.ParseBool(getEnv("SEED_DEMO", strconv.FormatBool(env == "development")))
	if err != nil {
		return Config{}, errors.New("SEED_DEMO must be true or false")
	}
	expiry, err := strconv.Atoi(getEnv("JWT_EXPIRE_HOURS", "24"))
	if err != nil {
		return Config{}, errors.New("JWT_EXPIRE_HOURS must be an integer")
	}
	dim, err := strconv.Atoi(getEnv("EMBEDDING_DIM", "256"))
	if err != nil {
		return Config{}, errors.New("EMBEDDING_DIM must be an integer")
	}
	origins := "http://localhost:5173"
	if env == "production" {
		origins = ""
	}

	cfg := Config{
		AppEnv:                 env,
		ServerHost:             getEnv("SERVER_HOST", "127.0.0.1"),
		ServerPort:             getEnv("SERVER_PORT", "18080"),
		DatabaseURL:            getEnv("DATABASE_URL", "postgres://postgres@localhost:5432/jobmatc?sslmode=disable"),
		JWTSecret:              getEnv("JWT_SECRET", "dev-secret-change-me"),
		JWTExpireHours:         expiry,
		EmbeddingProvider:      strings.ToLower(getEnv("EMBEDDING_PROVIDER", "hash")),
		EmbeddingModel:         getEnv("EMBEDDING_MODEL", "hash-v1"),
		EmbeddingDim:           dim,
		EmbeddingAPIBase:       strings.TrimRight(getEnv("EMBEDDING_API_BASE", ""), "/"),
		EmbeddingAPIKey:        getEnv("EMBEDDING_API_KEY", ""),
		CORSAllowOrigins:       splitCSV(getEnv("CORS_ALLOW_ORIGINS", origins)),
		SeedDemo:               seed,
		LocalPostgresAutostart: autostart,
	}
	port, err := strconv.Atoi(cfg.ServerPort)
	if err != nil || port < 1 || port > 65535 {
		return Config{}, errors.New("SERVER_PORT must be between 1 and 65535")
	}
	if cfg.ServerHost != "localhost" && net.ParseIP(cfg.ServerHost) == nil {
		return Config{}, errors.New("SERVER_HOST must be localhost or an IP address")
	}
	return cfg, cfg.Validate()
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func validURL(s string) (*url.URL, bool) {
	u, err := url.Parse(s)
	return u, err == nil && (u.Scheme == "https" || u.Scheme == "http") &&
		u.Hostname() != "" && u.User == nil && u.RawQuery == "" && !u.ForceQuery &&
		u.Fragment == "" && !strings.Contains(u.Host, "*")
}

func (c Config) Validate() error {
	if c.LocalPostgresAutostart && c.AppEnv != "development" {
		return errors.New("LOCAL_POSTGRES_AUTOSTART is only available in development")
	}
	if c.AppEnv != "" && c.AppEnv != "development" && c.AppEnv != "production" {
		return errors.New("APP_ENV must be development or production")
	}
	if c.DatabaseURL == "" || c.JWTSecret == "" || c.JWTExpireHours < 1 || c.JWTExpireHours > 8760 {
		return errors.New("DATABASE_URL and JWT_SECRET required, JWT_EXPIRE_HOURS must be 1..8760")
	}
	if c.AppEnv == "production" && (c.SeedDemo || len(c.JWTSecret) < 32) {
		return errors.New("production requires SEED_DEMO=false and a random JWT_SECRET of at least 32 bytes")
	}
	for _, origin := range c.CORSAllowOrigins {
		if u, ok := validURL(origin); !ok || u.Path != "" {
			return errors.New("CORS_ALLOW_ORIGINS must contain exact HTTP(S) origins without paths")
		}
	}
	if c.EmbeddingDim < 1 || c.EmbeddingModel == "" {
		return errors.New("EMBEDDING_MODEL and positive EMBEDDING_DIM required")
	}
	if c.EmbeddingProvider == "openai_compatible" || c.EmbeddingProvider == "openai" {
		u, ok := validURL(c.EmbeddingAPIBase)
		if !ok || strings.HasPrefix(strings.ToLower(c.EmbeddingModel), "hash-") {
			return errors.New("configure EMBEDDING_API_BASE and a distinct EMBEDDING_MODEL for real embeddings")
		}
		local := u.Hostname() == "localhost" || net.ParseIP(u.Hostname()).IsLoopback()
		if !local && u.Scheme != "https" {
			return errors.New("remote EMBEDDING_API_BASE must use HTTPS")
		}
	}
	if c.EmbeddingProvider == "hash" && !strings.HasPrefix(c.EmbeddingModel, "hash-") {
		return errors.New("offline EMBEDDING_MODEL must start with hash- to isolate test vectors")
	}
	return nil
}

func splitCSV(s string) []string {
	var out []string
	for _, part := range strings.Split(s, ",") {
		if p := strings.TrimSpace(part); p != "" {
			out = append(out, p)
		}
	}
	return out
}
