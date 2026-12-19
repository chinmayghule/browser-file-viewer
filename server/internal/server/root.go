package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/chinmayghule/browser-file-viewer/server/internal/fsops"
	"github.com/chinmayghule/browser-file-viewer/server/internal/lsp"
	"github.com/chinmayghule/browser-file-viewer/server/internal/watch"
)

var (
	// errNoRoot is returned by filesystem endpoints before a project is open.
	errNoRoot = errors.New("no project root open")
	// errAbsPath is returned when a root or browse path is not absolute.
	errAbsPath = errors.New("path must be absolute")
	// errNotDir is returned when a root or browse path is not a directory.
	errNotDir = errors.New("not a directory")
	// errBadPath is returned for paths that cannot be used at all.
	errBadPath = errors.New("invalid path")
)

// maxRootBody caps the JSON body of a root switch.
const maxRootBody = 1 << 16 // 64 KiB

// installRoot wires root, its watcher and its LSP manager into a fresh Server.
func (s *Server) installRoot(root *fsops.Root) error {
	w, err := watch.New(root.Path(), s.broadcastFS)
	if err != nil {
		return err
	}
	s.root = root
	s.trash = fsops.NewTrash(root)
	s.watcher = w
	s.lsp = lsp.NewManager(root.Path())
	return nil
}

// SetRoot switches the active project root: the old watcher and language
// servers are closed, a new confined root and watcher are opened, and every
// connected client is told over the WebSocket. It returns the resolved root.
func (s *Server) SetRoot(dir string) (string, error) {
	s.switchMu.Lock()
	defer s.switchMu.Unlock()
	if s.closed {
		return "", errors.New("server closed")
	}

	if strings.ContainsRune(dir, 0) {
		return "", errBadPath
	}
	if !filepath.IsAbs(dir) {
		return "", errAbsPath
	}
	info, err := os.Stat(dir)
	if err != nil {
		return "", err
	}
	if !info.IsDir() {
		return "", errNotDir
	}
	root, err := fsops.NewRoot(dir)
	if err != nil {
		return "", err
	}
	w, err := watch.New(root.Path(), s.broadcastFS)
	if err != nil {
		return "", err
	}
	mgr := lsp.NewManager(root.Path())

	s.mu.Lock()
	oldWatcher, oldLSP := s.watcher, s.lsp
	s.root, s.trash, s.watcher, s.lsp = root, fsops.NewTrash(root), w, mgr
	s.mu.Unlock()

	if oldWatcher != nil {
		_ = oldWatcher.Close()
	}
	if oldLSP != nil {
		oldLSP.Close()
	}

	s.broadcastRoot(root.Path())
	return root.Path(), nil
}

// CloseRoot releases the active project root: its watcher, language servers
// and the confined root itself. Clients are told and show the home screen until
// another folder is opened.
func (s *Server) CloseRoot() {
	s.switchMu.Lock()
	defer s.switchMu.Unlock()
	if s.closed {
		return
	}
	s.mu.Lock()
	w, mgr := s.watcher, s.lsp
	s.root, s.trash, s.watcher, s.lsp = nil, nil, nil, nil
	s.mu.Unlock()
	if w != nil {
		_ = w.Close()
	}
	if mgr != nil {
		mgr.Close()
	}
	s.broadcastRoot("")
}

// lspManager returns the manager for the current root, or nil when none is open.
func (s *Server) lspManager() *lsp.Manager {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.lsp
}

// Close stops the watcher and language servers owned by the server. A root
// switch racing with it either completes first (and is closed here) or is
// refused.
func (s *Server) Close() {
	s.switchMu.Lock()
	s.closed = true
	s.mu.Lock()
	w, mgr := s.watcher, s.lsp
	s.watcher, s.lsp = nil, nil
	s.mu.Unlock()
	s.switchMu.Unlock()
	if w != nil {
		_ = w.Close()
	}
	if mgr != nil {
		mgr.Close()
	}
}

// broadcastFS pushes a debounced filesystem batch to every WebSocket client.
func (s *Server) broadcastFS(events []watch.Event) {
	data, err := json.Marshal(map[string]any{"type": "fs", "events": events})
	if err != nil {
		return
	}
	s.hub.Broadcast(context.Background(), data)
}

// broadcastRoot tells clients which project root is now active.
func (s *Server) broadcastRoot(root string) {
	data, err := json.Marshal(map[string]string{"type": "root", "root": root})
	if err != nil {
		return
	}
	s.hub.Broadcast(context.Background(), data)
}

// handleRoot switches the project root. The body is {"path": "/abs/dir"}.
func (s *Server) handleRoot(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Path string `json:"path"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxRootBody)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	if req.Path == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing path"})
		return
	}
	root, err := s.SetRoot(req.Path)
	if err != nil {
		s.rootError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"root": root})
}

// handleCloseRoot releases the active project root (the UI goes home).
func (s *Server) handleCloseRoot(w http.ResponseWriter, _ *http.Request) {
	s.CloseRoot()
	w.WriteHeader(http.StatusNoContent)
}

// browseEntry is one subdirectory in a browse listing.
type browseEntry struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

// browseListing is one directory level for the folder picker.
type browseListing struct {
	Path   string        `json:"path"`
	Parent string        `json:"parent"`
	Dirs   []browseEntry `json:"dirs"`
}

// handleBrowse lists the subdirectories of an absolute path for the folder
// picker; path defaults to the user's home. It returns directories only,
// name-sorted, plus the path and its parent. Unlike every other filesystem
// endpoint this is deliberately NOT confined to the project root: the owner is
// choosing a new root anywhere on their own disk, the server is loopback-only
// and every request carries the session token. Nothing is skipped - not
// dotfiles and not the watcher/search ignore list - because it is the owner's
// disk.
func (s *Server) handleBrowse(w http.ResponseWriter, r *http.Request) {
	dir := r.URL.Query().Get("path")
	if dir == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		dir = home
	}
	if strings.ContainsRune(dir, 0) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": errBadPath.Error()})
		return
	}
	if !filepath.IsAbs(dir) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": errAbsPath.Error()})
		return
	}
	dir = filepath.Clean(dir)
	info, err := os.Stat(dir)
	if err != nil {
		s.fsError(w, err)
		return
	}
	if !info.IsDir() {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": errNotDir.Error()})
		return
	}
	des, err := os.ReadDir(dir)
	if err != nil {
		s.fsError(w, err)
		return
	}
	dirs := make([]browseEntry, 0, len(des))
	for _, de := range des {
		p := filepath.Join(dir, de.Name())
		// Follow symlinks so a linked directory is reachable from the picker.
		if info, err := os.Stat(p); err != nil || !info.IsDir() {
			continue
		}
		dirs = append(dirs, browseEntry{Name: de.Name(), Path: p})
	}
	sort.Slice(dirs, func(i, j int) bool {
		a, b := strings.ToLower(dirs[i].Name), strings.ToLower(dirs[j].Name)
		if a == b {
			return dirs[i].Name < dirs[j].Name
		}
		return a < b
	})
	writeJSON(w, http.StatusOK, browseListing{Path: dir, Parent: filepath.Dir(dir), Dirs: dirs})
}

// rootError maps a root switch failure to a JSON HTTP error.
func (s *Server) rootError(w http.ResponseWriter, err error) {
	status := http.StatusInternalServerError
	switch {
	case errors.Is(err, errAbsPath), errors.Is(err, errNotDir), errors.Is(err, errBadPath):
		status = http.StatusBadRequest
	case errors.Is(err, os.ErrNotExist):
		status = http.StatusNotFound
	case errors.Is(err, os.ErrPermission):
		status = http.StatusForbidden
	}
	writeJSON(w, status, map[string]string{"error": err.Error()})
}
