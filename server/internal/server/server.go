// Package server wires the HTTP API: token auth, loopback-only access and the
// filesystem endpoints backed by fsops.
package server

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"

	"github.com/chinmayghule/browser-file-viewer/server/internal/assets"
	"github.com/chinmayghule/browser-file-viewer/server/internal/fsops"
	"github.com/chinmayghule/browser-file-viewer/server/internal/lsp"
	"github.com/chinmayghule/browser-file-viewer/server/internal/watch"
)

// TokenHeader is the header the web app uses to authenticate.
const TokenHeader = "X-BFV-Token"

// TokenCookie carries the token for subresource requests.
const TokenCookie = "bfv_token"

const (
	// maxSearchResults caps the hits streamed by one search request.
	maxSearchResults = 1000
	// sniffLen is the prefix http.DetectContentType inspects.
	sniffLen = 512
	// maxDeleteBody caps the JSON body of a delete request and the paths in it.
	maxDeleteBody  = 1 << 20 // 1 MiB
	maxDeletePaths = 1000
)

// NewToken returns a random per-session token (32 bytes, URL-safe base64).
func NewToken() string {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		panic(err) // crypto/rand does not fail on supported systems
	}
	return base64.RawURLEncoding.EncodeToString(b)
}

// Server is the HTTP API for one switchable project root.
type Server struct {
	token string
	mux   *http.ServeMux
	hub   *Hub

	// switchMu serializes root switches so clients see root events in order;
	// it also guards closed.
	switchMu sync.Mutex
	closed   bool
	// mu guards the mutable root, its trash, watcher and the LSP manager.
	mu      sync.RWMutex
	root    *fsops.Root
	trash   *fsops.Trash
	watcher *watch.Watcher
	lsp     *lsp.Manager
}

// New builds the API for root, authenticated by token. A nil root starts with
// no project open: the UI picks one through POST /api/root.
func New(root *fsops.Root, token string) (*Server, error) {
	s := &Server{
		token: token,
		mux:   http.NewServeMux(),
		hub:   NewHub(),
	}
	s.mux.HandleFunc("GET /api/tree", s.handleList)
	s.mux.HandleFunc("GET /api/file", s.handleRead)
	s.mux.HandleFunc("PUT /api/file", s.handleSave)
	s.mux.HandleFunc("POST /api/move", s.handleMove)
	s.mux.HandleFunc("POST /api/delete", s.handleDelete)
	s.mux.HandleFunc("POST /api/restore", s.handleRestore)
	s.mux.HandleFunc("GET /api/raw", s.handleRaw)
	s.mux.HandleFunc("GET /api/search", s.handleSearch)
	s.mux.HandleFunc("GET /api/info", s.handleInfo)
	s.mux.HandleFunc("GET /api/browse", s.handleBrowse)
	s.mux.HandleFunc("POST /api/root", s.handleRoot)
	s.mux.HandleFunc("DELETE /api/root", s.handleCloseRoot)
	s.mux.HandleFunc("GET /ws", s.handleWS)
	s.mux.HandleFunc("GET /ws/lsp", s.handleLSPWS)
	s.mux.Handle("/", assets.Handler())
	if root != nil {
		if err := s.installRoot(root); err != nil {
			return nil, err
		}
	}
	return s, nil
}

// Hub returns the WebSocket fan-out hub (watcher and LSP feed it).
func (s *Server) Hub() *Hub { return s.hub }

// Handler returns the secured HTTP handler.
func (s *Server) Handler() http.Handler {
	return s.secure(s.mux)
}

// secure enforces loopback hosts and the session token on every request.
func (s *Server) secure(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		if !IsLoopbackHost(r.Host) {
			http.Error(w, "forbidden host", http.StatusForbidden)
			return
		}
		if !s.authorized(r) {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		// A valid ?token= also plants a cookie so that subresource requests
		// (<script>, stylesheets) authenticate without headers. The token
		// changes per server run, so refresh a stale cookie too.
		if tok := r.URL.Query().Get("token"); tok != "" {
			if c, err := r.Cookie(TokenCookie); err != nil || c.Value != s.token {
				http.SetCookie(w, &http.Cookie{
					Name:     TokenCookie,
					Value:    s.token,
					Path:     "/",
					HttpOnly: true,
					SameSite: http.SameSiteStrictMode,
				})
			}
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) authorized(r *http.Request) bool {
	got := r.Header.Get(TokenHeader)
	if got == "" {
		got = r.URL.Query().Get("token")
	}
	if got == "" {
		if c, err := r.Cookie(TokenCookie); err == nil {
			got = c.Value
		}
	}
	return subtle.ConstantTimeCompare([]byte(got), []byte(s.token)) == 1
}

// IsLoopbackHost reports whether a Host header names the local machine.
func IsLoopbackHost(host string) bool {
	h := host
	if hostPart, _, err := net.SplitHostPort(host); err == nil {
		h = hostPart
	}
	switch h {
	case "127.0.0.1", "localhost", "::1":
		return true
	}
	return false
}

// currentRoot returns the active root, or nil when no project is open.
func (s *Server) currentRoot() *fsops.Root {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.root
}

// fsRoot returns the active root or writes the no-root error and returns nil.
func (s *Server) fsRoot(w http.ResponseWriter) *fsops.Root {
	root, _ := s.fsPair(w)
	return root
}

// fsPair returns the active root and its trash under one lock, or writes the
// no-root error and returns nil.
func (s *Server) fsPair(w http.ResponseWriter) (*fsops.Root, *fsops.Trash) {
	s.mu.RLock()
	root, trash := s.root, s.trash
	s.mu.RUnlock()
	if root == nil {
		writeJSON(w, http.StatusConflict, map[string]string{"error": errNoRoot.Error()})
		return nil, nil
	}
	return root, trash
}

// handleInfo reports the project root so clients can build file URIs.
func (s *Server) handleInfo(w http.ResponseWriter, _ *http.Request) {
	path, name := "", ""
	if root := s.currentRoot(); root != nil {
		path = root.Path()
		name = filepath.Base(path)
	}
	writeJSON(w, http.StatusOK, map[string]string{"root": path, "name": name})
}

func (s *Server) handleList(w http.ResponseWriter, r *http.Request) {
	root := s.fsRoot(w)
	if root == nil {
		return
	}
	entries, err := root.List(r.URL.Query().Get("path"))
	if err != nil {
		s.fsError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, entries)
}

func (s *Server) handleRead(w http.ResponseWriter, r *http.Request) {
	root := s.fsRoot(w)
	if root == nil {
		return
	}
	data, err := root.Read(r.URL.Query().Get("path"))
	if err != nil {
		s.fsError(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(data)
}

// handleRaw streams a file with Range support for images, PDFs and files too
// large or too binary for the editor endpoint.
func (s *Server) handleRaw(w http.ResponseWriter, r *http.Request) {
	root := s.fsRoot(w)
	if root == nil {
		return
	}
	path := r.URL.Query().Get("path")
	if path == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing path"})
		return
	}
	f, info, err := root.Open(path)
	if err != nil {
		s.fsError(w, err)
		return
	}
	defer f.Close()

	ct := mime.TypeByExtension(filepath.Ext(path))
	if ct == "" {
		probe := make([]byte, sniffLen)
		n, err := io.ReadFull(f, probe)
		if err != nil && err != io.EOF && err != io.ErrUnexpectedEOF {
			s.fsError(w, err)
			return
		}
		ct = http.DetectContentType(probe[:n])
		if _, err := f.Seek(0, io.SeekStart); err != nil {
			s.fsError(w, err)
			return
		}
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Content-Disposition", "inline")
	w.Header().Set("Cache-Control", "no-store")
	http.ServeContent(w, r, info.Name(), info.ModTime(), f)
}

func (s *Server) handleSave(w http.ResponseWriter, r *http.Request) {
	root := s.fsRoot(w)
	if root == nil {
		return
	}
	body := http.MaxBytesReader(w, r.Body, fsops.MaxEditorFile)
	data, err := io.ReadAll(body)
	if err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "file too large"})
			return
		}
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if err := root.Save(r.URL.Query().Get("path"), data); err != nil {
		s.fsError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// handleMove renames or relocates a file or directory. A rename is a move
// whose target shares the source's parent directory.
func (s *Server) handleMove(w http.ResponseWriter, r *http.Request) {
	root := s.fsRoot(w)
	if root == nil {
		return
	}
	from := r.URL.Query().Get("from")
	to := r.URL.Query().Get("to")
	if from == "" || to == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing from or to"})
		return
	}
	if err := root.Move(from, to); err != nil {
		s.fsError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// deletedEntry is one path that left the project; trash is the token that
// restores it (empty for a permanent delete).
type deletedEntry struct {
	Path  string `json:"path"`
	Trash string `json:"trash,omitempty"`
}

// deleteFailure is one path a delete request could not remove.
type deleteFailure struct {
	Path  string `json:"path"`
	Error string `json:"error"`
}

// deleteReport answers a delete request: what went, and what did not and why.
type deleteReport struct {
	Deleted []deletedEntry  `json:"deleted"`
	Failed  []deleteFailure `json:"failed"`
}

// handleDelete removes a list of files and directory trees. The body is
// {"paths": ["a", "dir/b"], "permanent": false}; by default entries move to the
// project trash and can be restored, permanent deletes them from disk. Paths
// are confined, nested duplicates collapse and one failure does not stop the
// rest.
func (s *Server) handleDelete(w http.ResponseWriter, r *http.Request) {
	root, trash := s.fsPair(w)
	if root == nil {
		return
	}
	var req struct {
		Paths     []string `json:"paths"`
		Permanent bool     `json:"permanent"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxDeleteBody)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	if len(req.Paths) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing paths"})
		return
	}
	if len(req.Paths) > maxDeletePaths {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "too many paths"})
		return
	}
	paths := orderedPaths(req.Paths)
	report := deleteReport{Deleted: []deletedEntry{}, Failed: []deleteFailure{}}
	for _, p := range paths {
		if req.Permanent {
			if err := root.Delete(p); err != nil {
				report.Failed = append(report.Failed, deleteFailure{Path: p, Error: err.Error()})
			} else {
				report.Deleted = append(report.Deleted, deletedEntry{Path: p})
			}
			continue
		}
		token, err := trash.Move(p)
		if err != nil {
			report.Failed = append(report.Failed, deleteFailure{Path: p, Error: err.Error()})
		} else {
			report.Deleted = append(report.Deleted, deletedEntry{Path: p, Trash: token})
		}
	}
	writeJSON(w, http.StatusOK, report)
}

// restoredEntry is one trashed path that came back.
type restoredEntry struct {
	Path  string `json:"path"`
	Trash string `json:"trash"`
}

// restoreFailure is one trash token that could not be restored.
type restoreFailure struct {
	Trash string `json:"trash"`
	Error string `json:"error"`
}

// restoreReport answers an undo request.
type restoreReport struct {
	Restored []restoredEntry  `json:"restored"`
	Failed   []restoreFailure `json:"failed"`
}

// handleRestore undoes deletes: the body is {"trash": ["<batch>/<path>"]} with
// tokens from a delete report. Tokens are confined to this project's trash and
// targets to the project root; nothing is overwritten.
func (s *Server) handleRestore(w http.ResponseWriter, r *http.Request) {
	_, trash := s.fsPair(w)
	if trash == nil {
		return
	}
	var req struct {
		Trash []string `json:"trash"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxDeleteBody)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	if len(req.Trash) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing trash tokens"})
		return
	}
	if len(req.Trash) > maxDeletePaths {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "too many paths"})
		return
	}
	report := restoreReport{Restored: []restoredEntry{}, Failed: []restoreFailure{}}
	for _, token := range undoTokens(req.Trash) {
		path, err := trash.Restore(token)
		if err != nil {
			report.Failed = append(report.Failed, restoreFailure{Trash: token, Error: err.Error()})
		} else {
			report.Restored = append(report.Restored, restoredEntry{Path: path, Trash: token})
		}
	}
	writeJSON(w, http.StatusOK, report)
}

// orderedPaths dedupes paths and puts the deepest first, so deleting a child
// before its parent keeps both requests honest when the caller listed both.
func orderedPaths(values []string) []string {
	paths := unique(values)
	sort.SliceStable(paths, func(i, j int) bool {
		return strings.Count(paths[i], "/") > strings.Count(paths[j], "/")
	})
	return paths
}

// originalPath is the project path inside a trash token ("<batch>/<path>").
func originalPath(token string) string {
	_, rel, _ := strings.Cut(token, "/")
	return rel
}

// undoTokens dedupes trash tokens and puts the shallowest first: a parent
// directory must be back before its children can go into it.
func undoTokens(values []string) []string {
	tokens := unique(values)
	sort.SliceStable(tokens, func(i, j int) bool {
		return strings.Count(originalPath(tokens[i]), "/") < strings.Count(originalPath(tokens[j]), "/")
	})
	return tokens
}

// unique drops duplicate strings, keeping the first occurrence.
func unique(values []string) []string {
	seen := make(map[string]bool, len(values))
	out := values[:0]
	for _, v := range values {
		if seen[v] {
			continue
		}
		seen[v] = true
		out = append(out, v)
	}
	return out
}

// handleSearch streams matches as newline-delimited JSON.
func (s *Server) handleSearch(w http.ResponseWriter, r *http.Request) {
	root := s.fsRoot(w)
	if root == nil {
		return
	}
	q := r.URL.Query().Get("q")
	if q == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing q"})
		return
	}
	w.Header().Set("Content-Type", "application/x-ndjson")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	fl, _ := w.(http.Flusher)
	enc := json.NewEncoder(w)
	err := root.Search(r.Context(), r.URL.Query().Get("path"), q, maxSearchResults, func(m fsops.Match) error {
		if err := enc.Encode(m); err != nil {
			return err
		}
		if fl != nil {
			fl.Flush()
		}
		return nil
	})
	if err != nil {
		_ = enc.Encode(map[string]string{"error": err.Error()})
	}
}

func (s *Server) fsError(w http.ResponseWriter, err error) {
	status := http.StatusInternalServerError
	switch {
	case errors.Is(err, fsops.ErrEscape):
		status = http.StatusBadRequest
	case errors.Is(err, fsops.ErrTooLarge):
		status = http.StatusRequestEntityTooLarge
	case errors.Is(err, fsops.ErrBinary):
		status = http.StatusUnsupportedMediaType
	case errors.Is(err, fsops.ErrNotRegular):
		status = http.StatusBadRequest
	case errors.Is(err, fsops.ErrExists):
		status = http.StatusConflict
	case errors.Is(err, fsops.ErrMissingParent):
		status = http.StatusNotFound
	case errors.Is(err, fsops.ErrSelfMove), errors.Is(err, fsops.ErrRootMove), errors.Is(err, fsops.ErrRootDelete),
		errors.Is(err, fsops.ErrReserved):
		status = http.StatusBadRequest
	case errors.Is(err, os.ErrNotExist):
		status = http.StatusNotFound
	case errors.Is(err, os.ErrPermission):
		status = http.StatusForbidden
	}
	writeJSON(w, status, map[string]string{"error": err.Error()})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
