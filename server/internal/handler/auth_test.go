package handler

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/resume"
)

func TestUploadResumeSizeLimits(t *testing.T) {
	// Isolate multipart validation. All these payloads must fail before a database write.
	mw := middleware.NewManager(nil, nil, nil)
	router := gin.New()
	handler := NewAuthHandler(nil, nil)
	const path = "/api/auth/resume/upload"
	router.POST(path, mw.BodyLimit(), handler.uploadResume)
	for _, size := range []int{resume.MaxFileSize + 1, resume.MaxFileSize + (1 << 20)} {
		var body bytes.Buffer
		form := multipart.NewWriter(&body)
		part, err := form.CreateFormFile("file", "private-resume.txt")
		if err != nil {
			t.Fatal(err)
		}
		if _, err := part.Write(make([]byte, size)); err != nil {
			t.Fatal(err)
		}
		if err := form.Close(); err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(http.MethodPost, path, &body)
		req.Header.Set("Content-Type", form.FormDataContentType())
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusRequestEntityTooLarge || !bytes.Contains(w.Body.Bytes(), []byte("41341")) {
			t.Fatalf("file of size %d: status=%d, body=%s", size, w.Code, w.Body.String())
		}
	}
}
