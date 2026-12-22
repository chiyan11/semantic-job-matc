package resume

import (
	"bytes"
	"errors"
	"fmt"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"github.com/ledongthuc/pdf"
)

const MaxFileSize = 5 << 20 // 5 MB

// ExtractText extracts plain text from .txt, .md or .pdf resume attachments.
func ExtractText(filename string, data []byte) (string, error) {
	if len(data) == 0 {
		return "", errors.New("文件内容为空")
	}
	if len(data) > MaxFileSize {
		return "", errors.New("文件大小超过 5MB 限制")
	}
	ext := strings.ToLower(filepath.Ext(filename))
	switch ext {
	case ".txt", ".md":
		if !utf8.Valid(data) {
			return "", errors.New("文本文件需为 UTF-8 编码")
		}
		text := strings.TrimSpace(string(data))
		if text == "" {
			return "", errors.New("文件内容为空")
		}
		return text, nil
	case ".pdf":
		reader, err := pdf.NewReader(bytes.NewReader(data), int64(len(data)))
		if err != nil {
			return "", fmt.Errorf("解析 PDF 失败: %w", err)
		}
		var b strings.Builder
		for i := 1; i <= reader.NumPage(); i++ {
			p := reader.Page(i)
			if p.V.IsNull() {
				continue
			}
			text, err := p.GetPlainText(nil)
			if err != nil {
				continue
			}
			b.WriteString(text)
			b.WriteString("\n")
		}
		out := strings.TrimSpace(b.String())
		if out == "" {
			return "", errors.New("未能从 PDF 提取到文本（可能为扫描件或加密文件）")
		}
		return out, nil
	default:
		return "", errors.New("仅支持 .txt、.md、.pdf 文件")
	}
}
