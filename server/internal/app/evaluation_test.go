//go:build evaluation

package app_test

import (
	"fmt"
	"net/url"
	"slices"
	"testing"
	"time"

	"github.com/pgvector/pgvector-go"

	"semantic-job-matc/server/internal/embed"
)

// Run against eval/qwen.py and an empty, isolated test schema only.
func TestQwenEvaluation(t *testing.T) {
	const model = "Qwen3-Embedding-0.6B-q4-c25a394-256"
	const base = "http://127.0.0.1:18563/v1"
	const k = 3
	a := testApplicationWithModel(t, "openai_compatible", model, base)
	p := platformClient{t, a.Router()}
	employer, _ := p.register("employer", "employer")
	seeker, _ := p.register("candidate", "seeker")
	encoder, err := embed.New("openai_compatible", model, base, "", 256)
	if err != nil {
		t.Fatal(err)
	}
	start := time.Now()
	for i, job := range [][2]string{
		{"个性化算法工程师", "熟悉协同过滤、Embedding 召回，优化用户兴趣排序"},
		{"会计", "负责财务核算、月末结账和税务申报"},
		{"前端工程师", "使用 React 和 TypeScript 开发网页组件"},
		{"后端工程师", "使用 Go 和 PostgreSQL 构建高并发接口"},
		{"数据分析师", "用 SQL 制作经营报表，分析销售趋势"},
		{"用户增长算法工程师", "依据点击行为预测用户偏好，优化个性化信息流排序"},
		{"已关闭算法岗", "做过推荐系统，负责协同过滤与排序"},
	} {
		item := p.call("POST", "/jobs", employer, map[string]string{
			"title": job[0], "company": "示例单位", "city": "北京", "description": job[1],
		}, 201)
		if item["indexed"] != true || item["id"] != float64(i+1) {
			t.Fatalf("job %d not indexed", i+1)
		}
	}
	p.call("PUT", "/jobs/7/status", employer, map[string]string{"status": "closed"}, 200)
	t.Logf("model=%s dim=256 k=%d 7 writes and close=%v", model, k, time.Since(start))
	var recall, mrr [2]float64
	var labeled int
	var latency time.Duration
	queries := []struct {
		text     string
		relevant []int
	}{
		{"做过推荐系统", []int{1, 6}},
		{"财务核算", []int{2}},
		{"开发浏览器端交互界面", []int{3}},
		{"搭建高并发服务端 API", []int{4}},
		{"擅长法式甜点烘焙", nil},
	}
	for _, q := range queries {
		keywords := p.call("GET", fmt.Sprintf("/jobs?q=%s&limit=%d", url.QueryEscape(q.text), k), "", nil, 200)
		start = time.Now()
		result := p.call("POST", "/recommend", seeker, map[string]any{"resumeText": q.text, "topK": k}, 200)
		elapsed := time.Since(start)
		latency += elapsed
		if result["modelVersion"] != model || result["topK"] != float64(k) || result["total"] != float64(k) {
			t.Fatal("model or K mismatch")
		}
		var ranks [2][]int
		var scores []string
		for method, list := range []map[string]any{keywords, result} {
			for _, v := range list["items"].([]any) {
				item := v.(map[string]any)
				id := int(item["id"].(float64))
				if id == 7 {
					t.Fatal("closed job returned")
				}
				ranks[method] = append(ranks[method], id)
				if method == 1 {
					scores = append(scores, fmt.Sprintf("%.5f", item["score"]))
				}
			}
			r, rr := metrics(ranks[method], q.relevant)
			recall[method] += r
			mrr[method] += rr
		}
		if len(q.relevant) > 0 {
			labeled++
		}
		// Adding zero prevents the HNSW distance-ordering optimization for the reference query.
		vec, err := encoder.Embed(t.Context(), []string{q.text})
		if err != nil {
			t.Fatal(err)
		}
		var exact []int
		err = a.Store().Pool.QueryRow(t.Context(), `SELECT ARRAY(
			SELECT j.id FROM available_jobs j JOIN job_embeddings e ON e.job_id=j.id
			WHERE e.model_version=$2 ORDER BY (e.embedding <=> $1::vector)+0, j.id LIMIT $3)`,
			pgvector.NewVector(vec[0]), model, k).Scan(&exact)
		if err != nil || !slices.Equal(exact, ranks[1]) {
			t.Fatalf("exact=%v API=%v err=%v", exact, ranks[1], err)
		}
		t.Logf("%s relevant=%v keyword=%v semantic=%v scores=%v exact=%v latency=%v", q.text, q.relevant, ranks[0], ranks[1], scores, exact, elapsed)
	}
	p.call("POST", "/recommend", seeker, map[string]string{"resumeText": ""}, 400)
	for i, name := range []string{"keyword", "semantic"} {
		t.Logf("%s n=%d Recall@%d=%.4f MRR@%d=%.4f", name, labeled, k, recall[i]/float64(labeled), k, mrr[i]/float64(labeled))
	}
	t.Logf("%d non-empty queries, mean=%v", len(queries), latency/time.Duration(len(queries)))
}

func metrics(rank, relevant []int) (float64, float64) {
	var hits, rr float64
	for i, id := range rank {
		if slices.Contains(relevant, id) {
			hits++
			if rr == 0 {
				rr = 1 / float64(i+1)
			}
		}
	}
	if len(relevant) == 0 {
		return 0, 0
	}
	return hits / float64(len(relevant)), rr
}

func TestMetrics(t *testing.T) {
	if r, rr := metrics([]int{9, 1, 3}, []int{1, 6}); r != 0.5 || rr != 0.5 {
		t.Fatal(r, rr)
	}
	if r, rr := metrics([]int{9}, nil); r != 0 || rr != 0 {
		t.Fatal(r, rr)
	}
}
