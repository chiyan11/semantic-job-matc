package resume

import (
	"strings"
	"testing"
)

func TestExtractTextFromMarkdown(t *testing.T) {
	text, err := ExtractText("resume.md", []byte("  做过推荐系统，熟悉 Embedding 召回  "))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if text != "做过推荐系统，熟悉 Embedding 召回" {
		t.Fatalf("unexpected text: %q", text)
	}
}

func TestExtractTextRejectsUnsupportedType(t *testing.T) {
	if _, err := ExtractText("resume.exe", []byte("x")); err == nil || !strings.Contains(err.Error(), "仅支持") {
		t.Fatalf("expected unsupported type error, got %v", err)
	}
}

func TestExtractTextRejectsOversize(t *testing.T) {
	data := make([]byte, MaxFileSize+1)
	if _, err := ExtractText("resume.txt", data); err == nil || !strings.Contains(err.Error(), "5MB") {
		t.Fatalf("expected size limit error, got %v", err)
	}
}
