package embed

import (
	"context"
	"math"
	"testing"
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
