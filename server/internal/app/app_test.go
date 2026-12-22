package app_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"semantic-job-matc/server/internal/app"
	"semantic-job-matc/server/internal/config"
)

func TestSemanticRecommendFlow(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not set; skipping API integration test")
	}
	ctx := context.Background()
	cfg := config.Config{
		DatabaseURL:       dsn,
		JWTSecret:         "integration-test-secret",
		JWTExpireHours:    1,
		EmbeddingProvider: "hash",
		EmbeddingModel:    "hash-test-v1",
		EmbeddingDim:      256,
		CORSAllowOrigins:  []string{"http://localhost:5173"},
	}
	application, err := app.New(ctx, cfg)
	if err != nil {
		t.Fatalf("init app: %v", err)
	}
	defer application.Close()
	router := application.Router()

	suffix := fmt.Sprintf("%d", time.Now().UnixNano())
	employerEmail := "employer-" + suffix + "@test.local"
	seekerEmail := "seeker-" + suffix + "@test.local"
	jobTitle := "推荐算法工程师-" + suffix

	t.Cleanup(func() {
		pool := application.Store().Pool
		_, _ = pool.Exec(context.Background(), `DELETE FROM jobs WHERE title = $1`, jobTitle)
		_, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE email IN ($1, $2)`, employerEmail, seekerEmail)
	})

	doJSON := func(method, path, token string, body any) (int, map[string]any) {
		var reader *bytes.Reader
		if body != nil {
			raw, _ := json.Marshal(body)
			reader = bytes.NewReader(raw)
		} else {
			reader = bytes.NewReader(nil)
		}
		req := httptest.NewRequest(method, path, reader)
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		var parsed map[string]any
		_ = json.Unmarshal(rec.Body.Bytes(), &parsed)
		return rec.Code, parsed
	}

	// Register employer and seeker.
	code, resp := doJSON(http.MethodPost, "/api/auth/register", "", map[string]string{
		"email": employerEmail, "password": "secret123", "name": "测试企业", "role": "employer",
	})
	if code != http.StatusCreated {
		t.Fatalf("register employer: status=%d resp=%v", code, resp)
	}
	employerToken := resp["data"].(map[string]any)["token"].(string)

	code, resp = doJSON(http.MethodPost, "/api/auth/register", "", map[string]string{
		"email": seekerEmail, "password": "secret123", "name": "测试求职者", "role": "seeker",
	})
	if code != http.StatusCreated {
		t.Fatalf("register seeker: status=%d resp=%v", code, resp)
	}
	seekerToken := resp["data"].(map[string]any)["token"].(string)

	// Seeker cannot publish jobs.
	code, _ = doJSON(http.MethodPost, "/api/jobs", seekerToken, map[string]string{
		"title": "越权职位", "company": "测试", "description": "这是一段用于测试越权访问的职位描述",
	})
	if code != http.StatusForbidden {
		t.Fatalf("expected 403 for seeker creating job, got %d", code)
	}

	// Employer creates a job.
	code, resp = doJSON(http.MethodPost, "/api/jobs", employerToken, map[string]string{
		"title": jobTitle, "company": "测试企业", "city": "北京",
		"description": "负责推荐系统召回与排序，熟悉协同过滤、Embedding 召回与向量检索。",
	})
	if code != http.StatusCreated {
		t.Fatalf("create job: status=%d resp=%v", code, resp)
	}
	jobID := int64(resp["data"].(map[string]any)["id"].(float64))

	// Seeker recommends and expects the created job to be recalled.
	code, resp = doJSON(http.MethodPost, "/api/recommend", seekerToken, map[string]any{
		"resumeText": "做过推荐系统，熟悉协同过滤与 Embedding 召回", "topK": 10,
	})
	if code != http.StatusOK {
		t.Fatalf("recommend: status=%d resp=%v", code, resp)
	}
	items := resp["data"].(map[string]any)["items"].([]any)
	found := false
	for _, raw := range items {
		item := raw.(map[string]any)
		if int64(item["id"].(float64)) == jobID {
			found = true
			if score := item["score"].(float64); score <= 0 || score > 1.0001 {
				t.Fatalf("unexpected similarity score: %v", score)
			}
		}
	}
	if !found {
		t.Fatalf("expected created job %d in recommendation results, got %v", jobID, items)
	}

	// Seeker sends an intent and lists it.
	code, resp = doJSON(http.MethodPost, fmt.Sprintf("/api/jobs/%d/intents", jobID), seekerToken, map[string]string{
		"message": "希望应聘该职位",
	})
	if code != http.StatusCreated {
		t.Fatalf("create intent: status=%d resp=%v", code, resp)
	}
	code, resp = doJSON(http.MethodGet, "/api/intents", seekerToken, nil)
	if code != http.StatusOK {
		t.Fatalf("list intents: status=%d", code)
	}
	if int(resp["data"].(map[string]any)["total"].(float64)) < 1 {
		t.Fatalf("expected at least one intent")
	}
}
