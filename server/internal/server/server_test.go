package server

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"

	"github.com/chinmayghule/browser-file-viewer/server/internal/fsops"
)

func newTestServer(t *testing.T) (*Server, string) {
	t.Helper()
	dir := t.TempDir()
	root, err := fsops.NewRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	s, err := New(root, "secret-token")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.Close)
	return s, dir
}

func do(t *testing.T, h http.Handler, method, target, body string, mod func(*http.Request)) *httptest.ResponseRecorder {
	t.Helper()
	return doRequest(h, method, target, body, mod)
}

// doRequest is the goroutine-safe form: it never touches *testing.T.
func doRequest(h http.Handler, method, target, body string, mod func(*http.Request)) *httptest.ResponseRecorder {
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

	// And back to the root: the destination parent is the project root itself.
	if w := do(t, h, "POST", "/api/move?from=sub/c.txt&to=c.txt", "", auth); w.Code != http.StatusNoContent {
		t.Fatalf("move to root = %d, want 204 (%s)", w.Code, w.Body.String())
	}
	if data, err := os.ReadFile(filepath.Join(dir, "c.txt")); err != nil || string(data) != "hello" {
		t.Fatalf("file back at root = %q, %v", data, err)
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

func TestFilesEndpoint(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	if err := os.MkdirAll(filepath.Join(dir, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("a"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "sub", "b.txt"), []byte("b"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(dir, "node_modules"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "node_modules", "dep.js"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}

	w := do(t, h, "GET", "/api/files", "", auth)
	if w.Code != http.StatusOK {
		t.Fatalf("files = %d", w.Code)
	}
	got := map[string]bool{}
	for _, line := range strings.Split(strings.TrimSpace(w.Body.String()), "\n") {
		var e fsops.FileEntry
		if err := json.Unmarshal([]byte(line), &e); err != nil {
			t.Fatalf("bad ndjson line %q: %v", line, err)
		}
		got[e.Path] = e.Dir
	}
	for path, dir := range map[string]bool{"a.txt": false, "sub": true, "sub/b.txt": false} {
		d, ok := got[path]
		if !ok || d != dir {
			t.Errorf("entry %q = (%v, %v), want dir %v", path, d, ok, dir)
		}
	}
	if _, ok := got["node_modules"]; ok {
		t.Error("ignored directory was indexed")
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

// dialWS opens the event socket against s and waits until the hub sees it.
func dialWS(t *testing.T, s *Server) *websocket.Conn {
	t.Helper()
	ts := httptest.NewServer(s.Handler())
	t.Cleanup(ts.Close)
	wsURL := "ws" + strings.TrimPrefix(ts.URL, "http") + "/ws?token=secret-token"
	c, _, err := websocket.Dial(context.Background(), wsURL, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.CloseNow() })
	deadline := time.Now().Add(2 * time.Second)
	for s.Hub().Clients() == 0 && time.Now().Before(deadline) {
		time.Sleep(5 * time.Millisecond)
	}
	if s.Hub().Clients() == 0 {
		t.Fatal("websocket client did not connect")
	}
	return c
}

// waitWSMessage reads until a message matches, failing after the read timeout.
func waitWSMessage(t *testing.T, c *websocket.Conn, match func(map[string]any) bool) map[string]any {
	t.Helper()
	for {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		_, data, err := c.Read(ctx)
		cancel()
		if err != nil {
			t.Fatalf("ws read: %v", err)
		}
		var msg map[string]any
		if err := json.Unmarshal(data, &msg); err != nil {
			t.Fatalf("ws message %q: %v", data, err)
		}
		if match(msg) {
			return msg
		}
	}
}

func TestBrowseEndpoint(t *testing.T) {
	s, _ := newTestServer(t)
	h := s.Handler()
	dir := t.TempDir()
	for _, name := range []string{"zeta", "Alpha", "beta", ".hidden"} {
		if err := os.Mkdir(filepath.Join(dir, name), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(dir, "file.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}

	w := do(t, h, "GET", "/api/browse?path="+url.QueryEscape(dir), "", auth)
	if w.Code != http.StatusOK {
		t.Fatalf("browse = %d (%s)", w.Code, w.Body.String())
	}
	var got browseListing
	if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if got.Path != dir {
		t.Fatalf("path = %q, want %q", got.Path, dir)
	}
	if got.Parent != filepath.Dir(dir) {
		t.Fatalf("parent = %q, want %q", got.Parent, filepath.Dir(dir))
	}
	want := []string{".hidden", "Alpha", "beta", "zeta"} // dirs only, name-sorted, nothing skipped
	if len(got.Dirs) != len(want) {
		t.Fatalf("dirs = %+v, want %v", got.Dirs, want)
	}
	for i, name := range want {
		if got.Dirs[i].Name != name {
			t.Fatalf("dirs[%d].name = %q, want %q", i, got.Dirs[i].Name, name)
		}
		if got.Dirs[i].Path != filepath.Join(dir, name) {
			t.Fatalf("dirs[%d].path = %q, want %q", i, got.Dirs[i].Path, filepath.Join(dir, name))
		}
	}

	// No path: the picker starts at the user's home directory.
	home, err := os.UserHomeDir()
	if err != nil {
		t.Skip("no home directory")
	}
	w = do(t, h, "GET", "/api/browse", "", auth)
	if w.Code != http.StatusOK {
		t.Fatalf("browse home = %d (%s)", w.Code, w.Body.String())
	}
	if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if got.Path != home {
		t.Fatalf("default path = %q, want home %q", got.Path, home)
	}
}

func TestBrowseEndpointErrors(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	file := filepath.Join(dir, "f.txt")
	if err := os.WriteFile(file, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}

	cases := []struct {
		name   string
		target string
		mod    func(*http.Request)
		want   int
	}{
		{"relative", "/api/browse?path=sub", auth, http.StatusBadRequest},
		{"file", "/api/browse?path=" + url.QueryEscape(file), auth, http.StatusBadRequest},
		{"missing", "/api/browse?path=" + url.QueryEscape(filepath.Join(dir, "nope")), auth, http.StatusNotFound},
		{"no token", "/api/browse", nil, http.StatusUnauthorized},
	}
	for _, c := range cases {
		if w := do(t, h, "GET", c.target, "", c.mod); w.Code != c.want {
			t.Errorf("%s = %d, want %d (%s)", c.name, w.Code, c.want, w.Body.String())
		}
	}
}

func TestRootSwitch(t *testing.T) {
	s, oldDir := newTestServer(t)
	newDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(oldDir, "old.txt"), []byte("old"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(newDir, "new.txt"), []byte("new"), 0o644); err != nil {
		t.Fatal(err)
	}

	c := dialWS(t, s)

	s.mu.RLock()
	oldWatcher, oldLSP := s.watcher, s.lsp
	s.mu.RUnlock()

	body, err := json.Marshal(map[string]string{"path": newDir})
	if err != nil {
		t.Fatal(err)
	}
	w := do(t, s.Handler(), "POST", "/api/root", string(body), auth)
	if w.Code != http.StatusOK {
		t.Fatalf("switch = %d (%s)", w.Code, w.Body.String())
	}
	var switched map[string]string
	if err := json.Unmarshal(w.Body.Bytes(), &switched); err != nil {
		t.Fatal(err)
	}
	wantRoot, err := filepath.EvalSymlinks(newDir)
	if err != nil {
		t.Fatal(err)
	}
	if switched["root"] != wantRoot {
		t.Fatalf("root = %q, want %q", switched["root"], wantRoot)
	}

	// The switch is broadcast to connected clients.
	msg := waitWSMessage(t, c, func(m map[string]any) bool { return m["type"] == "root" })
	if msg["root"] != wantRoot {
		t.Fatalf("root event = %+v, want %q", msg, wantRoot)
	}

	// The watcher and the LSP manager were replaced (the old ones are closed).
	s.mu.RLock()
	newWatcher, newLSP := s.watcher, s.lsp
	s.mu.RUnlock()
	if newWatcher == oldWatcher {
		t.Fatal("watcher was not restarted")
	}
	if newLSP == oldLSP {
		t.Fatal("lsp manager was not reset")
	}

	// Endpoints now resolve in the new root.
	if w := do(t, s.Handler(), "GET", "/api/file?path=old.txt", "", auth); w.Code != http.StatusNotFound {
		t.Fatalf("old root file = %d, want 404", w.Code)
	}
	if w := do(t, s.Handler(), "GET", "/api/file?path=new.txt", "", auth); w.Code != http.StatusOK || w.Body.String() != "new" {
		t.Fatalf("new root file = %d %q", w.Code, w.Body.String())
	}
	w = do(t, s.Handler(), "GET", "/api/info", "", auth)
	var info map[string]string
	if err := json.Unmarshal(w.Body.Bytes(), &info); err != nil {
		t.Fatal(err)
	}
	if info["root"] != wantRoot {
		t.Fatalf("info root = %q, want %q", info["root"], wantRoot)
	}

	// The restarted watcher reports changes under the new root.
	if err := os.WriteFile(filepath.Join(newDir, "fresh.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	waitWSMessage(t, c, func(m map[string]any) bool {
		if m["type"] != "fs" {
			return false
		}
		events, _ := m["events"].([]any)
		for _, e := range events {
			ev, _ := e.(map[string]any)
			if ev["path"] == "fresh.txt" {
				return true
			}
		}
		return false
	})
}

func TestRootSwitchErrors(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	file := filepath.Join(dir, "f.txt")
	if err := os.WriteFile(file, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	missing := filepath.Join(t.TempDir(), "nope")

	cases := []struct {
		name string
		body string
		want int
	}{
		{"relative", `{"path":"sub"}`, http.StatusBadRequest},
		{"file", fmt.Sprintf(`{"path":%q}`, file), http.StatusBadRequest},
		{"missing", fmt.Sprintf(`{"path":%q}`, missing), http.StatusNotFound},
		{"empty", `{}`, http.StatusBadRequest},
		{"bad json", `{`, http.StatusBadRequest},
	}
	for _, c := range cases {
		if w := do(t, h, "POST", "/api/root", c.body, auth); w.Code != c.want {
			t.Errorf("%s = %d, want %d (%s)", c.name, w.Code, c.want, w.Body.String())
		}
	}
	if w := do(t, h, "POST", "/api/root", `{"path":"/tmp"}`, nil); w.Code != http.StatusUnauthorized {
		t.Errorf("no token = %d, want 401", w.Code)
	}
}

func TestCloseRoot(t *testing.T) {
	s, dir := newTestServer(t)
	h := s.Handler()
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("a"), 0o644); err != nil {
		t.Fatal(err)
	}
	c := dialWS(t, s)

	if w := do(t, h, "DELETE", "/api/root", "", auth); w.Code != http.StatusNoContent {
		t.Fatalf("close = %d (%s)", w.Code, w.Body.String())
	}

	// Connected clients are told, and the filesystem endpoints have no root.
	msg := waitWSMessage(t, c, func(m map[string]any) bool { return m["type"] == "root" })
	if msg["root"] != "" {
		t.Fatalf("root event = %+v, want an empty root", msg)
	}
	if w := do(t, h, "GET", "/api/tree", "", auth); w.Code != http.StatusConflict {
		t.Fatalf("tree after close = %d, want 409", w.Code)
	}
	w := do(t, h, "GET", "/api/info", "", auth)
	var info map[string]string
	if err := json.Unmarshal(w.Body.Bytes(), &info); err != nil {
		t.Fatal(err)
	}
	if info["root"] != "" || info["name"] != "" {
		t.Fatalf("info after close = %+v", info)
	}

	// A folder opens again normally.
	body, err := json.Marshal(map[string]string{"path": dir})
	if err != nil {
		t.Fatal(err)
	}
	if w := do(t, h, "POST", "/api/root", string(body), auth); w.Code != http.StatusOK {
		t.Fatalf("reopen = %d (%s)", w.Code, w.Body.String())
	}
	if w := do(t, h, "GET", "/api/file?path=a.txt", "", auth); w.Code != http.StatusOK || w.Body.String() != "a" {
		t.Fatalf("file after reopen = %d %q", w.Code, w.Body.String())
	}
}

func TestNoRoot(t *testing.T) {
	s, err := New(nil, "secret-token")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.Close)
	h := s.Handler()

	cases := []struct {
		method string
		target string
		body   string
	}{
		{"GET", "/api/tree", ""},
		{"GET", "/api/files", ""},
		{"GET", "/api/file?path=a.txt", ""},
		{"PUT", "/api/file?path=a.txt", "x"},
		{"POST", "/api/move?from=a&to=b", ""},
		{"POST", "/api/delete", `{"paths":["a"]}`},
		{"POST", "/api/restore", `{"trash":["b/a"]}`},
		{"GET", "/api/raw?path=a.txt", ""},
		{"GET", "/api/search?q=x", ""},
	}
	for _, c := range cases {
		w := do(t, h, c.method, c.target, c.body, auth)
		if w.Code != http.StatusConflict {
			t.Errorf("%s %s = %d, want 409 (%s)", c.method, c.target, w.Code, w.Body.String())
		}
		if !strings.Contains(w.Body.String(), "no project root open") {
			t.Errorf("%s %s error = %q", c.method, c.target, w.Body.String())
		}
	}

	w := do(t, h, "GET", "/api/info", "", auth)
	if w.Code != http.StatusOK {
		t.Fatalf("info = %d", w.Code)
	}
	var info map[string]string
	if err := json.Unmarshal(w.Body.Bytes(), &info); err != nil {
		t.Fatal(err)
	}
	if info["root"] != "" || info["name"] != "" {
		t.Fatalf("info without root = %+v", info)
	}

	// Browse and root switch still work without an active root.
	if w := do(t, h, "GET", "/api/browse?path="+url.QueryEscape(t.TempDir()), "", auth); w.Code != http.StatusOK {
		t.Fatalf("browse without root = %d (%s)", w.Code, w.Body.String())
	}
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("a"), 0o644); err != nil {
		t.Fatal(err)
	}
	body, err := json.Marshal(map[string]string{"path": dir})
	if err != nil {
		t.Fatal(err)
	}
	if w := do(t, h, "POST", "/api/root", string(body), auth); w.Code != http.StatusOK {
		t.Fatalf("root switch = %d (%s)", w.Code, w.Body.String())
	}
	if w := do(t, h, "GET", "/api/file?path=a.txt", "", auth); w.Code != http.StatusOK || w.Body.String() != "a" {
		t.Fatalf("file after switch = %d %q", w.Code, w.Body.String())
	}
}

func TestConcurrentRootSwitchAndRead(t *testing.T) {
	s, _ := newTestServer(t)
	h := s.Handler()
	dirs := []string{t.TempDir(), t.TempDir()}
	for i, dir := range dirs {
		if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("f%d.txt", i)), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	var wg sync.WaitGroup
	stop := make(chan struct{})
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for {
				select {
				case <-stop:
					return
				default:
				}
				for _, target := range []string{"/api/tree", "/api/info", "/api/file?path=f0.txt"} {
					w := doRequest(h, "GET", target, "", auth)
					// f0.txt exists only in dirs[0]: 404 is fine after a switch.
					if w.Code != http.StatusOK && w.Code != http.StatusNotFound {
						t.Errorf("%s = %d (%s)", target, w.Code, w.Body.String())
						return
					}
				}
			}
		}()
	}

	for i := 0; i < 10; i++ {
		body, err := json.Marshal(map[string]string{"path": dirs[i%2]})
		if err != nil {
			t.Fatal(err)
		}
		if w := doRequest(h, "POST", "/api/root", string(body), auth); w.Code != http.StatusOK {
			t.Fatalf("switch %d = %d (%s)", i, w.Code, w.Body.String())
		}
	}
	close(stop)
	wg.Wait()
}
