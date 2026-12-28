package embed

import (
	"context"
	"errors"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestHashEmbedderDeterministicAndNormalized(t *testing.T) {
	e, err := New("hash", "hash-v1", "", "", 64)
	if err != nil {
		t.Fatalf("new embedder: %v", err)
	}
	vecs, err := e.Embed(context.Background(), []string{"做过推荐系统", "熟悉协同过滤、Embedding 召回"})
	if err != nil {
		t.Fatalf("embed: %v", err)
	}
	if len(vecs) != 2 || len(vecs[0]) != 64 {
		t.Fatalf("unexpected shape: %d x %d", len(vecs), len(vecs[0]))
	}
	var norm float64
	for _, x := range vecs[0] {
		norm += float64(x) * float64(x)
	}
	if math.Abs(norm-1) > 1e-5 {
		t.Fatalf("vector not normalized, norm=%f", norm)
	}
	again, _ := e.Embed(context.Background(), []string{"做过推荐系统"})
	if CosineSimilarity(vecs[0], again[0]) < 0.9999 {
		t.Fatalf("embedding not deterministic")
	}
}

func TestOpenAIEmbedderRequiresBaseURL(t *testing.T) {
	if _, err := New("openai_compatible", "bge-m3", "", "", 256); err == nil {
		t.Fatal("expected error when EMBEDDING_API_BASE is empty")
	}
}

func TestOpenAIEmbedderRejectsInvalidVectors(t *testing.T) {
	for _, tc := range []struct {
		name, body string
		inputs     []string
	}{
		{"dimension", `{"data":[{"index":0,"embedding":[1]}]}`, []string{"test"}},
		{"zero", `{"data":[{"index":0,"embedding":[0,0]}]}`, []string{"test"}},
		{"model", `{"model":"other","data":[{"index":0,"embedding":[1,0]}]}`, []string{"test"}},
		{"duplicate", `{"data":[{"index":0,"embedding":[1,0]},{"index":0,"embedding":[0,1]}]}`, []string{"a", "b"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, tc.body) }))
			defer srv.Close()
			e, err := New("openai_compatible", "current", srv.URL, "", 2)
			if err != nil {
				t.Fatal(err)
			}
			if _, err = e.Embed(t.Context(), tc.inputs); err == nil {
				t.Fatal("invalid embedding accepted")
			}
		})
	}
}

func TestOpenAIEmbedderTimeout(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		<-r.Context().Done()
	}))
	defer srv.Close()
	e, err := New("openai_compatible", "current", srv.URL, "", 256)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 100*time.Millisecond)
	defer cancel()
	if vec, err := e.Embed(ctx, []string{"test"}); !errors.Is(err, context.DeadlineExceeded) || vec != nil {
		t.Fatalf("expected deadline without fallback, got %v", err)
	}
}
