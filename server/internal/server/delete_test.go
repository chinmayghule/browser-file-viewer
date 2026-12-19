package server

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// writeFiles creates each root-relative path with its own content.
func writeFiles(t *testing.T, dir string, paths ...string) {
	t.Helper()
	for _, p := range paths {
		full := filepath.Join(dir, p)
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(full, []byte(p), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func decodeReport[T any](t *testing.T, body []byte) T {
	t.Helper()
	var report T
	if err := json.Unmarshal(body, &report); err != nil {
		t.Fatalf("report %q: %v", body, err)
	}
	return report
}

func TestDeleteEndpointMovesToTrashAndRestores(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	writeFiles(t, dir, "a.txt", "sub/b.txt", "sub/deep/c.txt", "keep.txt")

	// A file and a directory tree, plus a child listed with its parent: the
	// child is deleted first, so every path succeeds.
	w := do(t, h, "POST", "/api/delete", `{"paths":["a.txt","sub","sub/b.txt"]}`, auth)
	if w.Code != http.StatusOK {
		t.Fatalf("delete = %d (%s)", w.Code, w.Body.String())
	}
	report := decodeReport[deleteReport](t, w.Body.Bytes())
	if len(report.Failed) != 0 || len(report.Deleted) != 3 {
		t.Fatalf("report = %+v, want 3 deleted and no failures", report)
	}
	for _, p := range []string{"a.txt", "sub"} {
		if _, err := os.Stat(filepath.Join(dir, p)); !os.IsNotExist(err) {
			t.Fatalf("%s still exists: %v", p, err)
		}
	}
	if _, err := os.Stat(filepath.Join(dir, "keep.txt")); err != nil {
		t.Fatalf("untouched file was removed: %v", err)
	}

	// Every trashed entry carries a token; restoring them brings the paths back.
	tokens := make([]string, 0, len(report.Deleted))
	for _, d := range report.Deleted {
		if d.Trash == "" {
			t.Fatalf("no trash token for %q", d.Path)
		}
		tokens = append(tokens, d.Trash)
	}
	body, err := json.Marshal(map[string]any{"trash": tokens})
	if err != nil {
		t.Fatal(err)
	}
	w = do(t, h, "POST", "/api/restore", string(body), auth)
	if w.Code != http.StatusOK {
		t.Fatalf("restore = %d (%s)", w.Code, w.Body.String())
	}
	restored := decodeReport[restoreReport](t, w.Body.Bytes())
	if len(restored.Failed) != 0 || len(restored.Restored) != 3 {
		t.Fatalf("restore report = %+v", restored)
	}
	for _, p := range []string{"a.txt", "sub/b.txt", "sub/deep/c.txt"} {
		if _, err := os.Stat(filepath.Join(dir, p)); err != nil {
			t.Fatalf("%s was not restored: %v", p, err)
		}
	}

	// The trash directory is hidden from the tree.
	w = do(t, h, "GET", "/api/tree?path=", "", auth)
	if w.Code != http.StatusOK || strings.Contains(w.Body.String(), ".bfv-trash") {
		t.Fatalf("tree = %d %s, want no trash", w.Code, w.Body.String())
	}
}

func TestDeleteEndpointPermanent(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	writeFiles(t, dir, "gone.txt")

	w := do(t, h, "POST", "/api/delete", `{"paths":["gone.txt"],"permanent":true}`, auth)
	if w.Code != http.StatusOK {
		t.Fatalf("delete = %d (%s)", w.Code, w.Body.String())
	}
	report := decodeReport[deleteReport](t, w.Body.Bytes())
	if len(report.Deleted) != 1 || report.Deleted[0].Trash != "" {
		t.Fatalf("report = %+v, want one permanent delete with no token", report)
	}
	if _, err := os.Stat(filepath.Join(dir, "gone.txt")); !os.IsNotExist(err) {
		t.Fatalf("file still exists: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dir, ".bfv-trash")); !os.IsNotExist(err) {
		t.Fatalf("permanent delete used the trash: %v", err)
	}
}

func TestDeleteEndpointFailures(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	writeFiles(t, dir, "keep.txt")

	w := do(t, h, "POST", "/api/delete", `{"paths":["keep.txt","../evil","nope.txt",""]}`, auth)
	if w.Code != http.StatusOK {
		t.Fatalf("partial delete = %d (%s)", w.Code, w.Body.String())
	}
	report := decodeReport[deleteReport](t, w.Body.Bytes())
	if len(report.Deleted) != 1 || report.Deleted[0].Path != "keep.txt" {
		t.Fatalf("deleted = %+v, want keep.txt", report.Deleted)
	}
	if len(report.Failed) != 3 {
		t.Fatalf("failed = %+v, want 3 entries", report.Failed)
	}
	failed := map[string]string{}
	for _, f := range report.Failed {
		failed[f.Path] = f.Error
	}
	if !strings.Contains(failed["../evil"], "escapes") {
		t.Errorf("escape error = %q", failed["../evil"])
	}
	if !strings.Contains(failed[""], "project root") {
		t.Errorf("root error = %q", failed[""])
	}

	cases := []struct {
		name   string
		method string
		target string
		body   string
		mod    func(*http.Request)
		want   int
	}{
		{"empty paths", "POST", "/api/delete", `{"paths":[]}`, auth, http.StatusBadRequest},
		{"bad json", "POST", "/api/delete", `{`, auth, http.StatusBadRequest},
		{"wrong method", "GET", "/api/delete", ``, auth, http.StatusNotFound},
		{"no token", "POST", "/api/delete", `{"paths":["x"]}`, nil, http.StatusUnauthorized},
	}
	for _, c := range cases {
		if w := do(t, h, c.method, c.target, c.body, c.mod); w.Code != c.want {
			t.Errorf("%s = %d, want %d (%s)", c.name, w.Code, c.want, w.Body.String())
		}
	}
}

func TestRestoreEndpointFailures(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	writeFiles(t, dir, "a.txt")
	w := do(t, h, "POST", "/api/delete", `{"paths":["a.txt"]}`, auth)
	if w.Code != http.StatusOK {
		t.Fatalf("delete = %d", w.Code)
	}
	report := decodeReport[deleteReport](t, w.Body.Bytes())
	token := report.Deleted[0].Trash
	writeFiles(t, dir, "a.txt") // the original path is taken again

	body, err := json.Marshal(map[string]any{"trash": []string{token, "../outside", "missing-batch/x"}})
	if err != nil {
		t.Fatal(err)
	}
	w = do(t, h, "POST", "/api/restore", string(body), auth)
	if w.Code != http.StatusOK {
		t.Fatalf("restore = %d (%s)", w.Code, w.Body.String())
	}
	restored := decodeReport[restoreReport](t, w.Body.Bytes())
	if len(restored.Restored) != 0 || len(restored.Failed) != 3 {
		t.Fatalf("report = %+v, want 3 failures", restored)
	}
	failed := map[string]string{}
	for _, f := range restored.Failed {
		failed[f.Trash] = f.Error
	}
	if !strings.Contains(failed[token], "already exists") {
		t.Errorf("collision error = %q", failed[token])
	}
	if !strings.Contains(failed["../outside"], "reserved") {
		t.Errorf("escape error = %q", failed["../outside"])
	}

	cases := []struct {
		name string
		body string
		mod  func(*http.Request)
		want int
	}{
		{"empty", `{"trash":[]}`, auth, http.StatusBadRequest},
		{"bad json", `{`, auth, http.StatusBadRequest},
		{"no token", `{"trash":["x/y"]}`, nil, http.StatusUnauthorized},
	}
	for _, c := range cases {
		if w := do(t, h, "POST", "/api/restore", c.body, c.mod); w.Code != c.want {
			t.Errorf("%s = %d, want %d (%s)", c.name, w.Code, c.want, w.Body.String())
		}
	}
}
