package embed

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"math"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode"
)

// Embedder converts texts into fixed-dimension vectors.
type Embedder interface {
	Embed(ctx context.Context, texts []string) ([][]float32, error)
	ModelVersion() string
	Dim() int
}

// ProviderFactory builds an Embedder for a named provider.
type ProviderFactory func(model, apiBase, apiKey string, dim int) (Embedder, error)

var providers = map[string]ProviderFactory{}

// RegisterProvider registers an embedding provider factory. New providers (e.g. a
// local ONNX runtime or another vendor API) can be added from an init() function
// without modifying the switch in New.
func RegisterProvider(name string, factory ProviderFactory) {
	providers[strings.ToLower(strings.TrimSpace(name))] = factory
}

func init() {
	RegisterProvider("hash", func(model, _, _ string, dim int) (Embedder, error) {
		if strings.TrimSpace(model) == "" {
			model = "hash-v1"
		}
		return &HashEmbedder{dim: dim, model: model}, nil
	})
	openAIFactory := func(model, apiBase, apiKey string, dim int) (Embedder, error) {
		if apiBase == "" {
			return nil, errors.New("EMBEDDING_API_BASE is required for openai_compatible provider")
		}
		if strings.TrimSpace(model) == "" {
			return nil, errors.New("EMBEDDING_MODEL is required for openai_compatible provider")
		}
		return &OpenAIEmbedder{
			dim:     dim,
			model:   model,
			apiBase: strings.TrimRight(apiBase, "/"),
			apiKey:  apiKey,
			client:  &http.Client{Timeout: 30 * time.Second},
		}, nil
	}
	RegisterProvider("openai_compatible", openAIFactory)
	RegisterProvider("openai", openAIFactory)
}

// New creates an embedder by registered provider name.
// Built-in providers:
//   - "hash": deterministic local character/word hashing embedder for offline development and tests.
//   - "openai_compatible" / "openai": calls POST {apiBase}/embeddings with an OpenAI-compatible payload.
func New(provider, model, apiBase, apiKey string, dim int) (Embedder, error) {
	if dim <= 0 {
		return nil, errors.New("embedding dim must be positive")
	}
	name := strings.ToLower(strings.TrimSpace(provider))
	if name == "" {
		name = "hash"
	}
	factory, ok := providers[name]
	if !ok {
		return nil, fmt.Errorf("unsupported embedding provider %q", provider)
	}
	return factory(model, apiBase, apiKey, dim)
}

// HashEmbedder is a deterministic, dependency-free embedder.
// It hashes lower-cased latin words and Chinese character unigrams/bigrams into a
// fixed-size vector. It is intended for offline development and tests only; it does
// not capture deep semantics. Configure EMBEDDING_PROVIDER=openai_compatible for real embeddings.
type HashEmbedder struct {
	dim   int
	model string
}

func (h *HashEmbedder) Dim() int             { return h.dim }
func (h *HashEmbedder) ModelVersion() string { return h.model }

func (h *HashEmbedder) Embed(_ context.Context, texts []string) ([][]float32, error) {
	out := make([][]float32, len(texts))
	for i, text := range texts {
		out[i] = h.embedOne(text)
	}
	return out, nil
}

func (h *HashEmbedder) embedOne(text string) []float32 {
	vec := make([]float32, h.dim)
	for _, tok := range tokenize(text) {
		fnvHash := fnv.New32a()
		_, _ = fnvHash.Write([]byte(tok))
		sum := fnvHash.Sum32()
		idx := int(sum % uint32(h.dim))
		sign := float32(1)
		if sum&0x80000000 != 0 {
			sign = -1
		}
		vec[idx] += sign
	}
	normalize(vec)
	return vec
}

// tokenize extracts latin words/numbers and Chinese unigrams + bigrams.
func tokenize(text string) []string {
	text = strings.ToLower(text)
	var tokens []string
	var word []rune
	var han []rune

	flushWord := func() {
		if len(word) > 0 {
			tokens = append(tokens, string(word))
			word = word[:0]
		}
	}
	flushHan := func() {
		if len(han) == 0 {
			return
		}
		for i, r := range han {
			tokens = append(tokens, string(r))
			if i+1 < len(han) {
				tokens = append(tokens, string(han[i:i+2]))
			}
		}
		han = han[:0]
	}

	for _, r := range text {
		switch {
		case unicode.Is(unicode.Han, r):
			flushWord()
			han = append(han, r)
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			flushHan()
			word = append(word, r)
		default:
			flushWord()
			flushHan()
		}
	}
	flushWord()
	flushHan()
	return tokens
}

func normalize(v []float32) {
	var sum float64
	for _, x := range v {
		sum += float64(x) * float64(x)
	}
	if sum == 0 {
		return
	}
	inv := float32(1 / math.Sqrt(sum))
	for i := range v {
		v[i] *= inv
	}
}

// OpenAIEmbedder calls an OpenAI-compatible /embeddings endpoint.
type OpenAIEmbedder struct {
	dim     int
	model   string
	apiBase string
	apiKey  string
	client  *http.Client
}

func (o *OpenAIEmbedder) Dim() int             { return o.dim }
func (o *OpenAIEmbedder) ModelVersion() string { return o.model }

type embeddingRequest struct {
	Model string   `json:"model"`
	Input []string `json:"input"`
}

type embeddingResponse struct {
	Model string `json:"model"`
	Data  []struct {
		Embedding []float32 `json:"embedding"`
		Index     int       `json:"index"`
	} `json:"data"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error"`
}

func (o *OpenAIEmbedder) Embed(ctx context.Context, texts []string) ([][]float32, error) {
	body, err := json.Marshal(embeddingRequest{Model: o.model, Input: texts})
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, o.apiBase+"/embeddings", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if o.apiKey != "" {
		req.Header.Set("Authorization", "Bearer "+o.apiKey)
	}
	resp, err := o.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("embedding request failed: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	var parsed embeddingResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, fmt.Errorf("decode embedding response: %w", err)
	}
	if resp.StatusCode >= 300 {
		msg := "unknown error"
		if parsed.Error != nil {
			msg = parsed.Error.Message
		}
		return nil, fmt.Errorf("embedding service status %d: %s", resp.StatusCode, msg)
	}
	if parsed.Model != "" && parsed.Model != o.model {
		return nil, errors.New("embedding response model mismatch")
	}
	if len(parsed.Data) != len(texts) {
		return nil, fmt.Errorf("embedding service returned %d vectors for %d inputs", len(parsed.Data), len(texts))
	}
	out := make([][]float32, len(texts))
	for _, item := range parsed.Data {
		if item.Index < 0 || item.Index >= len(texts) {
			return nil, errors.New("embedding response index out of range")
		}
		if out[item.Index] != nil {
			return nil, errors.New("duplicate embedding response index")
		}
		if len(item.Embedding) != o.dim {
			return nil, fmt.Errorf("embedding dimension mismatch: got %d, configured %d", len(item.Embedding), o.dim)
		}
		if !slices.ContainsFunc(item.Embedding, func(x float32) bool { return x != 0 }) {
			return nil, errors.New("zero vector has no cosine similarity")
		}
		out[item.Index] = item.Embedding
	}
	return out, nil
}

// CosineSimilarity is a small helper used by tests and local tooling.
func CosineSimilarity(a, b []float32) float64 {
	if len(a) == 0 || len(a) != len(b) {
		return 0
	}
	var dot, na, nb float64
	for i := range a {
		dot += float64(a[i]) * float64(b[i])
		na += float64(a[i]) * float64(a[i])
		nb += float64(b[i]) * float64(b[i])
	}
	if na == 0 || nb == 0 {
		return 0
	}
	return dot / (math.Sqrt(na) * math.Sqrt(nb))
}

// StableTextHash returns a short stable hash used in logs/tests.
func StableTextHash(text string) string {
	sum := sha256.Sum256([]byte(text))
	return fmt.Sprintf("%x", binary.BigEndian.Uint32(sum[:4]))
}
