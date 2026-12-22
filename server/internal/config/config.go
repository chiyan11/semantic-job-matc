package config

import (
	"os"
	"strconv"
	"strings"

	"github.com/joho/godotenv"
)

// Config holds all runtime configuration loaded from environment variables.
type Config struct {
	ServerPort        string
	DatabaseURL       string
	JWTSecret         string
	JWTExpireHours    int
	EmbeddingProvider string
	EmbeddingModel    string
	EmbeddingDim      int
	EmbeddingAPIBase  string
	EmbeddingAPIKey   string
	CORSAllowOrigins  []string
	SeedDemo          bool
}

func Load() Config {
	// Load .env from common working directories; missing file is fine.
	_ = godotenv.Load(".env", "../.env", "../../.env")

	cfg := Config{
		ServerPort:        getEnv("SERVER_PORT", "18080"),
		DatabaseURL:       getEnv("DATABASE_URL", "postgres://postgres@localhost:5432/jobmatc?sslmode=disable"),
		JWTSecret:         getEnv("JWT_SECRET", "dev-secret-change-me"),
		JWTExpireHours:    getEnvInt("JWT_EXPIRE_HOURS", 24),
		EmbeddingProvider: getEnv("EMBEDDING_PROVIDER", "hash"),
		EmbeddingModel:    getEnv("EMBEDDING_MODEL", "hash-v1"),
		EmbeddingDim:      getEnvInt("EMBEDDING_DIM", 256),
		EmbeddingAPIBase:  strings.TrimRight(getEnv("EMBEDDING_API_BASE", ""), "/"),
		EmbeddingAPIKey:   getEnv("EMBEDDING_API_KEY", ""),
		CORSAllowOrigins:  splitCSV(getEnv("CORS_ALLOW_ORIGINS", "http://localhost:5173")),
		SeedDemo:          getEnvBool("SEED_DEMO", true),
	}
	return cfg
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil || n <= 0 {
		return fallback
	}
	return n
}

func getEnvBool(key string, fallback bool) bool {
	v := strings.TrimSpace(strings.ToLower(os.Getenv(key)))
	if v == "" {
		return fallback
	}
	return v == "1" || v == "true" || v == "yes" || v == "on"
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
