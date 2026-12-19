package server

import (
	"encoding/json"
	"net/http"
	"sort"
	"strings"
)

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
