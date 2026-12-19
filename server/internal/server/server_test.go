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

func TestMoveEndpoint(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	if err := os.MkdirAll(filepath.Join(dir, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("hello"), 0o644); err != nil {
		t.Fatal(err)
	}

	if w := do(t, h, "POST", "/api/move?from=a.txt&to=b.txt", "", auth); w.Code != http.StatusNoContent {
		t.Fatalf("rename = %d, want 204 (%s)", w.Code, w.Body.String())
	}
	if data, err := os.ReadFile(filepath.Join(dir, "b.txt")); err != nil || string(data) != "hello" {
		t.Fatalf("renamed file = %q, %v", data, err)
	}

	if w := do(t, h, "POST", "/api/move?from=b.txt&to=sub/c.txt", "", auth); w.Code != http.StatusNoContent {
		t.Fatalf("move = %d, want 204", w.Code)
	}
	if data, err := os.ReadFile(filepath.Join(dir, "sub", "c.txt")); err != nil || string(data) != "hello" {
		t.Fatalf("moved file = %q, %v", data, err)
	}
}

func TestMoveEndpointErrors(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("a"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "existing.txt"), []byte("b"), 0o644); err != nil {
		t.Fatal(err)
	}

	cases := []struct {
		name   string
		method string
		target string
		mod    func(*http.Request)
		want   int
	}{
		{"missing params", "POST", "/api/move", auth, http.StatusBadRequest},
		{"missing to", "POST", "/api/move?from=a.txt", auth, http.StatusBadRequest},
		{"escape", "POST", "/api/move?from=a.txt&to=../evil.txt", auth, http.StatusBadRequest},
		{"exists", "POST", "/api/move?from=a.txt&to=existing.txt", auth, http.StatusConflict},
		{"missing parent", "POST", "/api/move?from=a.txt&to=nope/b.txt", auth, http.StatusNotFound},
		{"missing source", "POST", "/api/move?from=nope.txt&to=b.txt", auth, http.StatusNotFound},
		// Only POST is registered; other methods fall through to the asset
		// handler, which 404s every /api/ path (same as the other endpoints).
		{"wrong method", "GET", "/api/move?from=a.txt&to=b.txt", auth, http.StatusNotFound},
		{"no token", "POST", "/api/move?from=a.txt&to=b.txt", nil, http.StatusUnauthorized},
	}
	for _, c := range cases {
		if w := do(t, h, c.method, c.target, "", c.mod); w.Code != c.want {
			t.Errorf("%s = %d, want %d (%s)", c.name, w.Code, c.want, w.Body.String())
		}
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

func TestRawEndpoint(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	content := "0123456789"
	if err := os.WriteFile(filepath.Join(dir, "data.txt"), []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(dir, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}

	w := do(t, h, "GET", "/api/raw?path=data.txt", "", auth)
	if w.Code != http.StatusOK {
		t.Fatalf("full = %d, want 200", w.Code)
	}
	if w.Body.String() != content {
		t.Fatalf("full body = %q, want %q", w.Body.String(), content)
	}
	if ct := w.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/plain") {
		t.Fatalf("content type = %q, want text/plain", ct)
	}
	if cd := w.Header().Get("Content-Disposition"); cd != "inline" {
		t.Fatalf("content disposition = %q, want inline", cd)
	}

	w = do(t, h, "GET", "/api/raw?path=data.txt", "", func(r *http.Request) {
		auth(r)
		r.Header.Set("Range", "bytes=2-5")
	})
	if w.Code != http.StatusPartialContent {
		t.Fatalf("range = %d, want 206", w.Code)
	}
	if w.Body.String() != "2345" {
		t.Fatalf("range body = %q, want 2345", w.Body.String())
	}
	if cr := w.Header().Get("Content-Range"); cr != "bytes 2-5/10" {
		t.Fatalf("content range = %q", cr)
	}

	// Binary content and an unknown extension: the type is sniffed.
	png := []byte("\x89PNG\r\n\x1a\nrest-of-the-file")
	if err := os.WriteFile(filepath.Join(dir, "image"), png, 0o644); err != nil {
		t.Fatal(err)
	}
	w = do(t, h, "GET", "/api/raw?path=image", "", auth)
	if w.Code != http.StatusOK || w.Body.String() != string(png) {
		t.Fatalf("sniffed = %d %q", w.Code, w.Body.String())
	}
	if ct := w.Header().Get("Content-Type"); ct != "image/png" {
		t.Fatalf("sniffed content type = %q, want image/png", ct)
	}

	// Extension-based type wins when known.
	if err := os.WriteFile(filepath.Join(dir, "pic.png"), png, 0o644); err != nil {
		t.Fatal(err)
	}
	if w := do(t, h, "GET", "/api/raw?path=pic.png", "", auth); w.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("extension content type = %q, want image/png", w.Header().Get("Content-Type"))
	}
}

func TestRawEndpointErrors(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	if err := os.MkdirAll(filepath.Join(dir, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}

	cases := []struct {
		name   string
		target string
		mod    func(*http.Request)
		want   int
	}{
		{"missing path", "/api/raw", auth, http.StatusBadRequest},
		{"missing file", "/api/raw?path=nope.txt", auth, http.StatusNotFound},
		{"escape", "/api/raw?path=../etc/passwd", auth, http.StatusBadRequest},
		{"directory", "/api/raw?path=sub", auth, http.StatusBadRequest},
		{"no token", "/api/raw?path=sub", nil, http.StatusUnauthorized},
	}
	for _, c := range cases {
		if w := do(t, h, "GET", c.target, "", c.mod); w.Code != c.want {
			t.Errorf("%s = %d, want %d", c.name, w.Code, c.want)
		}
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
