package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/chinmayghule/browser-file-viewer/server/internal/fsops"
)

func newTestServer(t *testing.T) (*Server, string) {
	t.Helper()
	dir := t.TempDir()
	root, err := fsops.NewRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	return New(root, "secret-token"), dir
}

func do(t *testing.T, h http.Handler, method, target, body string, mod func(*http.Request)) *httptest.ResponseRecorder {
	t.Helper()
	var r *http.Request
	if body != "" {
		r = httptest.NewRequest(method, target, strings.NewReader(body))
	} else {
		r = httptest.NewRequest(method, target, nil)
	}
	r.Host = "127.0.0.1:8080"
	if mod != nil {
		mod(r)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func auth(r *http.Request) {
	r.Header.Set(TokenHeader, "secret-token")
}

func TestAuthRequired(t *testing.T) {
	s, _ := newTestServer(t)
	h := s.Handler()

	if w := do(t, h, "GET", "/api/tree", "", nil); w.Code != http.StatusUnauthorized {
		t.Fatalf("no token = %d, want 401", w.Code)
	}
	if w := do(t, h, "GET", "/api/tree", "", func(r *http.Request) {
		r.Header.Set(TokenHeader, "wrong")
	}); w.Code != http.StatusUnauthorized {
		t.Fatalf("wrong token = %d, want 401", w.Code)
	}
	if w := do(t, h, "GET", "/api/tree", "", auth); w.Code != http.StatusOK {
		t.Fatalf("header token = %d, want 200", w.Code)
	}
	if w := do(t, h, "GET", "/api/tree?token=secret-token", "", nil); w.Code != http.StatusOK {
		t.Fatalf("query token = %d, want 200", w.Code)
	}
	if w := do(t, h, "GET", "/api/tree", "", func(r *http.Request) {
		r.AddCookie(&http.Cookie{Name: TokenCookie, Value: "secret-token"})
	}); w.Code != http.StatusOK {
		t.Fatalf("cookie token = %d, want 200", w.Code)
	}
}

func TestQueryTokenRefreshesStaleCookie(t *testing.T) {
	s, _ := newTestServer(t)
	h := s.Handler()
	w := do(t, h, "GET", "/api/tree?token=secret-token", "", func(r *http.Request) {
		r.AddCookie(&http.Cookie{Name: TokenCookie, Value: "stale-from-an-old-run"})
	})
	if w.Code != http.StatusOK {
		t.Fatalf("code = %d, want 200", w.Code)
	}
	found := false
	for _, c := range w.Result().Cookies() {
		if c.Name == TokenCookie && c.Value == "secret-token" {
			found = true
		}
	}
	if !found {
		t.Fatal("stale cookie was not refreshed")
	}
}

func TestRejectsNonLoopbackHost(t *testing.T) {
	s, _ := newTestServer(t)
	w := do(t, s.Handler(), "GET", "/api/tree", "", func(r *http.Request) {
		auth(r)
		r.Host = "evil.example.com:80"
	})
	if w.Code != http.StatusForbidden {
		t.Fatalf("foreign host = %d, want 403", w.Code)
	}
}

func TestTreeAndFileRoundtrip(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	if err := os.MkdirAll(filepath.Join(dir, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "sub", "a.txt"), []byte("hello"), 0o644); err != nil {
		t.Fatal(err)
	}

	w := do(t, h, "GET", "/api/tree?path=sub", "", auth)
	if w.Code != http.StatusOK {
		t.Fatalf("tree = %d", w.Code)
	}
	var entries []fsops.Entry
	if err := json.Unmarshal(w.Body.Bytes(), &entries); err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 || entries[0].Name != "a.txt" || entries[0].Path != "sub/a.txt" {
		t.Fatalf("entries = %+v", entries)
	}

	if w := do(t, h, "GET", "/api/file?path=sub/a.txt", "", auth); w.Code != http.StatusOK || w.Body.String() != "hello" {
		t.Fatalf("read = %d %q", w.Code, w.Body.String())
	}

	if w := do(t, h, "PUT", "/api/file?path=sub/a.txt", "changed", auth); w.Code != http.StatusNoContent {
		t.Fatalf("save = %d", w.Code)
	}
	if data, err := os.ReadFile(filepath.Join(dir, "sub", "a.txt")); err != nil || string(data) != "changed" {
		t.Fatalf("on disk = %q, %v", data, err)
	}
}

func TestSearchEndpoint(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	if err := os.MkdirAll(filepath.Join(dir, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("one\ntwo needle\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "sub", "b.txt"), []byte("needle too\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	w := do(t, h, "GET", "/api/search?q=needle", "", auth)
	if w.Code != http.StatusOK {
		t.Fatalf("search = %d", w.Code)
	}
	var got []fsops.Match
	for _, line := range strings.Split(strings.TrimSpace(w.Body.String()), "\n") {
		var m fsops.Match
		if err := json.Unmarshal([]byte(line), &m); err != nil {
			t.Fatalf("bad ndjson line %q: %v", line, err)
		}
		got = append(got, m)
	}
	if len(got) != 2 || got[0].Path != "a.txt" || got[0].Line != 2 {
		t.Fatalf("matches = %+v", got)
	}

	if w := do(t, h, "GET", "/api/search", "", auth); w.Code != http.StatusBadRequest {
		t.Fatalf("missing q = %d, want 400", w.Code)
	}
}

func TestFileErrors(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	if err := os.WriteFile(filepath.Join(dir, "bin.dat"), []byte("a\x00b"), 0o644); err != nil {
		t.Fatal(err)
	}

	cases := []struct {
		name   string
		method string
		target string
		body   string
		want   int
	}{
		{"missing", "GET", "/api/file?path=nope.txt", "", http.StatusNotFound},
		{"escape", "GET", "/api/file?path=../etc/passwd", "", http.StatusBadRequest},
		{"binary", "GET", "/api/file?path=bin.dat", "", http.StatusUnsupportedMediaType},
		{"save escape", "PUT", "/api/file?path=../evil", "x", http.StatusBadRequest},
		{"wrong method", "POST", "/api/file?path=bin.dat", "x", http.StatusMethodNotAllowed},
	}
	for _, c := range cases {
		if w := do(t, h, c.method, c.target, c.body, auth); w.Code != c.want {
			t.Errorf("%s = %d, want %d", c.name, w.Code, c.want)
		}
	}
}
