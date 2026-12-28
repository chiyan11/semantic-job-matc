package app_test

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"semantic-job-matc/server/internal/repository"
)

func (p platformClient) register(name, role string) (string, float64) {
	p.t.Helper()
	data := p.call("POST", "/auth/register", "", map[string]string{
		"email": name + "@test.local", "name": name, "role": role, "password": p.t.Name(),
	}, 201)
	return data["token"].(string), data["user"].(map[string]any)["id"].(float64)
}

func TestEmployerJobsAndIntentMailboxes(t *testing.T) {
	a := testApplication(t)
	p := platformClient{t, a.Router()}
	employer, eid := p.register("owner", "employer")
	other, _ := p.register("other", "employer")
	seeker, sid := p.register("seeker", "seeker")
	stranger, _ := p.register("stranger", "seeker")
	p.call("PUT", "/auth/me", employer, map[string]string{"name": "单位甲", "bio": "公司简介", "phone": "123"}, 200)
	profile := p.call("GET", fmt.Sprintf("/employers/%v", eid), "", nil, 200)
	if len(profile) != 3 || profile["id"] != eid || profile["name"] != "单位甲" || profile["bio"] != "公司简介" {
		t.Fatal("public employer fields")
	}
	p.call("GET", fmt.Sprintf("/employers/%v", sid), "", nil, 404)
	p.call("GET", "/jobs/mine", "", nil, 401)
	p.call("GET", "/jobs/mine", seeker, nil, 403)
	fields := map[string]string{"title": "算法工程师", "company": "单位甲", "description": "熟悉协同过滤、Embedding 召回"}
	job := p.call("POST", "/jobs", employer, fields, 201)
	path := fmt.Sprintf("/jobs/%v", job["id"])
	if job["indexed"] != true || job["status"] != "open" {
		t.Fatal("new job status")
	}
	closeJob := map[string]string{"status": "closed"}
	p.call("PUT", path, other, fields, 404)
	p.call("PUT", path, employer, map[string]any{"title": "后端开发", "company": "单位乙", "description": fields["description"], "employerId": sid}, 400)
	p.call("PUT", path+"/status", other, closeJob, 404)
	p.call("PUT", path+"/status", employer, map[string]string{"status": "hidden"}, 400)
	fields["title"] = "平台开发"
	p.call("PUT", path, employer, fields, 200)
	if p.call("GET", path, "", nil, 200)["title"] != fields["title"] || p.call("GET", "/jobs/mine", other, nil, 200)["total"] != float64(0) {
		t.Fatal("job edit or ownership")
	}
	invite := map[string]any{"seekerId": sid, "message": "面试邀请"}
	p.call("POST", path+"/invitations", other, invite, 404)
	p.call("POST", path+"/invitations", seeker, invite, 403)
	p.call("POST", path+"/invitations", employer, map[string]any{"seekerId": eid}, 404)
	p.call("POST", path+"/invitations", employer, map[string]any{"seekerId": sid, "message": strings.Repeat("字", 501)}, 400)
	for _, tc := range []struct {
		box, sender, receiver, outsider, action string
		body                                    any
	}{
		{"/intents", seeker, employer, other, "accepted", map[string]string{"message": "申请"}},
		{"/invitations", employer, seeker, stranger, "rejected", invite},
	} {
		it := p.call("POST", path+tc.box, tc.sender, tc.body, 201)
		p.call("POST", path+tc.box, tc.sender, tc.body, 409)
		update := fmt.Sprintf("%s/%v/status", tc.box, it["id"])
		decision := map[string]string{"status": tc.action}
		withdraw := map[string]string{"status": "withdrawn"}
		p.call("PUT", update, "", decision, 401)
		p.call("PUT", update, tc.receiver, map[string]string{"status": "pending"}, 400)
		p.call("PUT", update, tc.sender, decision, 403)
		p.call("PUT", update, tc.receiver, withdraw, 403)
		p.call("PUT", update, tc.outsider, decision, 404)
		p.call("PUT", update, tc.receiver, decision, 200)
		p.call("PUT", update, tc.sender, withdraw, 409)
		p.call("POST", path+tc.box, tc.sender, tc.body, 409)
		for _, token := range []string{other, stranger} {
			if p.call("GET", tc.box, token, nil, 200)["total"] != float64(0) {
				t.Fatal("foreign records visible")
			}
		}
	}
	if p.call("GET", "/stats/me", employer, nil, 200)["invitationsSent"] != float64(1) || p.call("GET", "/stats/me", seeker, nil, 200)["invitationsReceived"] != float64(1) {
		t.Fatal("invitation stats")
	}
	p.call("PUT", path+"/status", employer, closeJob, 200)
	p.call("GET", path, "", nil, 404)
	p.call("POST", path+"/intents", stranger, map[string]string{}, 404)
	p.call("POST", path+"/invitations", employer, invite, 404)
	if p.call("GET", "/jobs/mine", employer, nil, 200)["items"].([]any)[0].(map[string]any)["status"] != "closed" ||
		p.call("POST", "/recommend", seeker, map[string]string{"resumeText": "做过推荐系统"}, 200)["total"] != float64(0) {
		t.Fatal("closed job visibility")
	}
	for _, token := range []string{employer, seeker} {
		for box, want := range map[string]string{"/intents": "accepted", "/invitations": "rejected"} {
			it := p.call("GET", box, token, nil, 200)["items"].([]any)[0].(map[string]any)
			if it["status"] != want || it["jobTitle"] != fields["title"] {
				t.Fatal("missing history")
			}
		}
	}
	p.call("PUT", path+"/status", employer, map[string]string{"status": "open"}, 200)
	p.call("GET", path, "", nil, 200)
}

func TestWithdrawalAndDisabledParties(t *testing.T) {
	a := testApplication(t)
	if err := a.SeedDemo(t.Context()); err != nil {
		t.Fatal(err)
	}
	p := platformClient{t, a.Router()}
	admin, _ := p.login("admin")
	employer, eid := p.login("employer")
	seeker, sid := p.login("seeker")
	id := p.call("GET", "/jobs/mine", employer, nil, 200)["items"].([]any)[0].(map[string]any)["id"]
	path := fmt.Sprintf("/jobs/%v", id)
	invite := map[string]any{"seekerId": json.Number(sid)}
	p.call("POST", path+"/invitations", admin, invite, 403)
	p.call("GET", "/invitations", admin, nil, 403)
	p.call("PUT", path+"/status", admin, map[string]string{"status": "closed"}, 404)
	application := p.call("POST", path+"/intents", seeker, map[string]string{}, 201)
	invitation := p.call("POST", path+"/invitations", employer, invite, 201)
	if p.call("GET", "/admin/stats", admin, nil, 200)["invitations"] != float64(1) {
		t.Fatal("platform invitation count")
	}
	for update, token := range map[string]string{
		fmt.Sprintf("/intents/%v/status", application["id"]):    seeker,
		fmt.Sprintf("/invitations/%v/status", invitation["id"]): employer,
	} {
		p.call("PUT", update, token, map[string]string{"status": "withdrawn"}, 200)
		p.call("PUT", update, token, map[string]string{"status": "withdrawn"}, 409)
	}
	p.call("PUT", "/admin/users/"+sid+"/disabled", admin, map[string]bool{"disabled": true}, 200)
	p.call("GET", "/invitations", seeker, nil, 403)
	p.call("POST", path+"/invitations", employer, invite, 404)
	p.call("PUT", "/admin/users/"+eid+"/disabled", admin, map[string]bool{"disabled": true}, 200)
	p.call("GET", "/employers/"+eid, "", nil, 404)
	p.call("GET", "/jobs/mine", employer, nil, 403)
}

func TestIntentConcurrentDecisions(t *testing.T) {
	p := platformClient{t, testApplication(t).Router()}
	employer, _ := p.register("owner", "employer")
	seeker, sid := p.register("candidate", "seeker")
	job := p.call("POST", "/jobs", employer, map[string]string{"title": "财务会计", "company": "乙公司", "description": "负责财务报表和账目核算工作"}, 201)
	path := fmt.Sprintf("/jobs/%v", job["id"])
	for _, box := range []string{"/intents", "/invitations"} {
		sender, receiver := seeker, employer
		body := map[string]any{}
		if box == "/invitations" {
			sender, receiver = employer, seeker
			body["seekerId"] = sid
		}
		record := p.call("POST", path+box, sender, body, 201)
		update := fmt.Sprintf("/api%s/%v/status", box, record["id"])
		results := make(chan int, 2)
		for token, status := range map[string]string{sender: "withdrawn", receiver: "accepted"} {
			go func() {
				req := httptest.NewRequest("PUT", update, strings.NewReader(fmt.Sprintf(`{"status":%q}`, status)))
				req.Header.Set("Content-Type", "application/json")
				req.Header.Set("Authorization", "Bearer "+token)
				rec := httptest.NewRecorder()
				p.router.ServeHTTP(rec, req)
				results <- rec.Code
			}()
		}
		first, second := <-results, <-results
		if min(first, second) != http.StatusOK || max(first, second) != http.StatusConflict {
			t.Fatalf("%s: %d %d", box, first, second)
		}
	}
}

func TestEmbeddingInvalidationAndRetry(t *testing.T) {
	var invalid atomic.Bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		vec := make([]float32, 256)
		vec[0] = 1
		if invalid.Load() {
			vec = vec[:1]
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"data": []any{map[string]any{"index": 0, "embedding": vec}}})
	}))
	defer srv.Close()
	a := testApplicationWithModel(t, "openai_compatible", "fixture-v2", srv.URL)
	p := platformClient{t, a.Router()}
	employer, _ := p.register("owner", "employer")
	seeker, _ := p.register("candidate", "seeker")
	fields := map[string]string{"title": "后端开发", "company": "示例单位", "description": "负责高并发服务端接口开发"}
	job := p.call("POST", "/jobs", employer, fields, 201)
	if job["indexed"] != true {
		t.Fatal("missing original index")
	}
	ctx := t.Context()
	old, err := a.Store().GetJob(ctx, int64(job["id"].(float64)))
	if err != nil {
		t.Fatal(err)
	}
	path := fmt.Sprintf("/jobs/%d", old.ID)
	query := map[string]string{"resumeText": "熟悉后端服务"}
	invalid.Store(true)
	fields["city"] = "北京"
	if p.call("PUT", path, employer, fields, 200)["indexed"] != false {
		t.Fatal("retained stale index on failure")
	}
	p.call("POST", "/recommend", seeker, query, 502)
	if p.call("GET", "/jobs?q=北京", "", nil, 200)["total"] != float64(1) {
		t.Fatal("missing keyword result")
	}
	invalid.Store(false)
	vec := make([]float32, 256)
	vec[0] = 1
	if err := a.Store().UpsertJobEmbedding(ctx, old, vec, "fixture-v2"); !errors.Is(err, repository.ErrConflict) {
		t.Fatalf("stale write: %v", err)
	}
	if p.call("POST", "/recommend", seeker, query, 200)["total"] != float64(0) {
		t.Fatal("recalled stale content")
	}
	if p.call("PUT", path, employer, fields, 200)["indexed"] != true {
		t.Fatal("retry failed")
	}
	if _, err := a.Store().Pool.Exec(ctx, `UPDATE job_embeddings SET model_version='fixture-v1'`); err != nil {
		t.Fatal(err)
	}
	if p.call("POST", "/recommend", seeker, query, 200)["total"] != float64(0) ||
		p.call("GET", "/jobs/mine", employer, nil, 200)["items"].([]any)[0].(map[string]any)["indexed"] != false {
		t.Fatal("mixed embedding versions")
	}
	if n, err := a.EnsureEmbeddings(ctx); err != nil || n != 1 {
		t.Fatalf("rebuild: %d %v", n, err)
	}
	if p.call("POST", "/recommend", seeker, query, 200)["total"] != float64(1) {
		t.Fatal("missing rebuilt vector")
	}
}
