package assets

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"
)

func testDist() fstest.MapFS {
	return fstest.MapFS{
		"index.html":      {Data: []byte("<html>shell</html>")},
		"assets/app-1.js": {Data: []byte("console.log(1)")},
	}
}

func get(t *testing.T, h http.Handler, path string) *httptest.ResponseRecorder {
	t.Helper()
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
	return w
}

func TestServesIndexWithCSP(t *testing.T) {
	w := get(t, NewHandler(testDist()), "/")
	if w.Code != http.StatusOK || w.Body.String() != "<html>shell</html>" {
		t.Fatalf("index = %d %q", w.Code, w.Body.String())
	}
	if w.Header().Get("Content-Security-Policy") == "" {
		t.Fatal("index.html has no CSP header")
	}
	if cc := w.Header().Get("Cache-Control"); cc != "no-cache" {
		t.Fatalf("index cache = %q, want no-cache", cc)
	}
}

func TestHashedAssetsAreImmutable(t *testing.T) {
	w := get(t, NewHandler(testDist()), "/assets/app-1.js")
	if w.Code != http.StatusOK || w.Body.String() != "console.log(1)" {
		t.Fatalf("asset = %d %q", w.Code, w.Body.String())
	}
	if cc := w.Header().Get("Cache-Control"); cc != "public, max-age=31536000, immutable" {
		t.Fatalf("asset cache = %q", cc)
	}
	if w.Header().Get("Content-Security-Policy") != "" {
		t.Fatal("CSP should only apply to HTML")
	}
}

func TestSPAFallback(t *testing.T) {
	w := get(t, NewHandler(testDist()), "/some/client/route")
	if w.Code != http.StatusOK || w.Body.String() != "<html>shell</html>" {
		t.Fatalf("fallback = %d %q", w.Code, w.Body.String())
	}
}

func TestRejectsUnknownAPIAndMethods(t *testing.T) {
	h := NewHandler(testDist())
	if w := get(t, h, "/api/unknown"); w.Code != http.StatusNotFound {
		t.Fatalf("/api/unknown = %d, want 404", w.Code)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("POST", "/api/file", nil))
	if w.Code != http.StatusMethodNotAllowed {
		t.Fatalf("POST = %d, want 405", w.Code)
	}
}
