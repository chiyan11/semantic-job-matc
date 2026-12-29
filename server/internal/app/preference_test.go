package app_test

import (
	"encoding/json"
	"fmt"
	"maps"
	"net/http/httptest"
	"strings"
	"testing"
)

const preferencePath = "/auth/me/preference"

func TestPreferenceAccessAndValidation(t *testing.T) {
	a := testApplication(t)
	if err := a.SeedDemo(t.Context()); err != nil {
		t.Fatal(err)
	}
	p := platformClient{t, a.Router()}
	owner, id := p.login("seeker")
	employer, _ := p.login("employer")
	admin, _ := p.login("admin")
	other, _ := p.register("other", "seeker")
	for _, method := range []string{"GET", "PUT", "DELETE"} {
		p.call(method, preferencePath, "", nil, 401)
		p.call(method, preferencePath, employer, nil, 403)
		p.call(method, preferencePath, admin, nil, 403)
	}
	req := httptest.NewRequest("GET", "/api"+preferencePath, nil)
	req.Header.Set("Authorization", "Bearer "+owner)
	rec := httptest.NewRecorder()
	p.router.ServeHTTP(rec, req)
	var envelope map[string]json.RawMessage
	if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &envelope) != nil || string(envelope["data"]) != "null" {
		t.Fatalf("expected explicit null for unset preference, HTTP %d", rec.Code)
	}
	want := map[string]any{"targetTitle": "开发", "city": "", "visibility": "private"}
	saved := p.call("PUT", preferencePath, owner, map[string]string{"targetTitle": "  开发　"}, 200)
	if !maps.Equal(saved, want) {
		t.Fatal("trim or defaults incorrect")
	}
	for _, body := range []map[string]any{
		{}, {"targetTitle": " 工 "}, {"targetTitle": strings.Repeat("岗", 101)},
		{"targetTitle": "完整岗位", "city": strings.Repeat("城", 51)},
		{"targetTitle": "完整岗位", "visibility": "public"}, {"targetTitle": "完整岗位", "visibility": ""},
		{"targetTitle": "完整岗位", "city": nil}, {"targetTitle": "完整岗位", "visibility": nil},
		{"targetTitle": "无\x00效"}, {"targetTitle": "完整岗位", "city": "无\x00效"},
		{"targetTitle": "完整岗位", "resumeText": "附加字段"},
	} {
		p.call("PUT", preferencePath, owner, body, 400)
	}
	p.call("PUT", preferencePath, other, map[string]any{"seekerId": json.Number(id), "targetTitle": "尝试代写"}, 400)
	if p.call("GET", preferencePath, other, nil, 200) != nil {
		t.Fatal("foreign preference disclosed")
	}
	maximum := map[string]any{"targetTitle": strings.Repeat("岗", 100), "city": strings.Repeat("城", 50), "visibility": "employers"}
	if !maps.Equal(p.call("PUT", preferencePath, other, maximum, 200), maximum) {
		t.Fatal("valid upper bounds rejected")
	}
	p.call("DELETE", preferencePath, other, nil, 200)
	if !maps.Equal(p.call("GET", preferencePath, owner, nil, 200), want) {
		t.Fatal("another request changed owner's preference")
	}
	p.call("PUT", "/admin/users/"+id+"/disabled", admin, map[string]bool{"disabled": true}, 200)
	for _, method := range []string{"GET", "PUT", "DELETE"} {
		p.call(method, preferencePath, owner, want, 403)
	}
}

func TestPreferenceVisibilityAndRevocation(t *testing.T) {
	a := testApplication(t)
	if err := a.SeedDemo(t.Context()); err != nil {
		t.Fatal(err)
	}
	p := platformClient{t, a.Router()}
	admin, _ := p.login("admin")
	first, eid := p.login("employer")
	second, _ := p.register("second", "employer")
	owner, id := p.register("candidate", "seeker")
	viewers := []string{first, second, admin}
	for _, viewer := range viewers {
		p.call("POST", "/favorites", viewer, map[string]any{"targetType": "talent", "targetId": id}, 200)
	}
	public := map[string]any{"targetTitle": "算法工程师", "city": "杭州", "visibility": "employers"}
	check := func(visible bool) {
		t.Helper()
		for _, viewer := range viewers {
			for _, path := range []string{"/talents?q=candidate", "/favorites?type=talent"} {
				items := p.call("GET", path, viewer, nil, 200)["items"].([]any)
				if len(items) != 1 || items[0].(map[string]any)["id"] != id {
					t.Fatalf("%s lost the candidate", path)
				}
				value, exists := items[0].(map[string]any)["preference"]
				if visible && viewer != admin {
					pref, ok := value.(map[string]any)
					if !ok || !maps.Equal(pref, public) {
						t.Fatalf("%s wrong public fields", path)
					}
				} else if exists {
					t.Fatalf("%s must omit preference", path)
				}
			}
		}
	}
	check(false)
	p.call("PUT", preferencePath, owner, map[string]string{"targetTitle": " 算法工程师 ", "city": " 杭州 ", "visibility": "employers"}, 200)
	check(true)
	if !maps.Equal(p.call("GET", preferencePath, owner, nil, 200), public) {
		t.Fatal("saved preference mismatch")
	}
	p.call("PUT", preferencePath, owner, map[string]string{"targetTitle": "后端开发", "visibility": "private"}, 200)
	check(false)
	p.call("PUT", preferencePath, owner, public, 200)
	p.call("PUT", preferencePath, owner, map[string]string{"targetTitle": "后端开发"}, 200)
	if got := p.call("GET", preferencePath, owner, nil, 200); got["city"] != "" || got["visibility"] != "private" {
		t.Fatal("omitted fields retained previously shared values")
	}
	check(false)
	p.call("PUT", preferencePath, owner, public, 200)
	if p.call("DELETE", preferencePath, owner, nil, 200)["deleted"] != true || p.call("GET", preferencePath, owner, nil, 200) != nil {
		t.Fatal("preference not cleared")
	}
	p.call("DELETE", preferencePath, owner, nil, 200)
	check(false)
	p.call("PUT", preferencePath, owner, public, 200)
	p.call("PUT", "/admin/users/"+eid+"/disabled", admin, map[string]bool{"disabled": true}, 200)
	p.call("PUT", fmt.Sprintf("/admin/users/%v/disabled", id), admin, map[string]bool{"disabled": true}, 200)
	for _, path := range []string{"/talents?q=candidate", "/favorites?type=talent"} {
		p.call("GET", path, first, nil, 403)
		if p.call("GET", path, second, nil, 200)["total"] != float64(0) {
			t.Fatal("disabled seeker visible")
		}
	}
}
