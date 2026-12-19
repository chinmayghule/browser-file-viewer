package fsops

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
)

// FileEntry is one path in the recursive project index: a file or a
// directory, root-relative and slash-separated.
type FileEntry struct {
	Path string `json:"path"`
	Dir  bool   `json:"dir"`
}

// MaxIndexEntries caps one recursive index walk so a pathological tree can
// never exhaust memory or the client's patience. A 35k-file project needs a
// small fraction of it.
const MaxIndexEntries = 200_000

// WalkFiles walks the whole project once and emits every file and directory
// (root-relative, slash-separated, the root itself excluded), skipping the
// same directories as search and the watcher. It stops at limit entries
// (0 = no limit), when ctx is done, or when emit returns an error.
//
// This is the quick-open data source: one sequential walk beats thousands of
// one-level /api/tree round trips, and streaming the entries keeps both sides
// from ever holding more than the tree itself.
func (r *Root) WalkFiles(ctx context.Context, limit int, emit func(FileEntry) error) error {
	stop := errors.New("index done")
	count := 0
	walkErr := filepath.WalkDir(r.path, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil // unreadable entry: skip
		}
		if ctx.Err() != nil {
			return stop
		}
		if d.IsDir() && p != r.path && IgnoredDir(d.Name()) {
			return filepath.SkipDir
		}
		if p == r.path {
			return nil
		}
		entry := FileEntry{Dir: d.IsDir()}
		if !entry.Dir && !d.Type().IsRegular() {
			if d.Type()&fs.ModeSymlink == 0 {
				return nil // fifo, socket, device: not openable
			}
			// A symlink is listed when it resolves to a regular file; the
			// open endpoint still confines it to the root.
			info, statErr := os.Stat(p)
			if statErr != nil || !info.Mode().IsRegular() {
				return nil
			}
		}
		rel, relErr := filepath.Rel(r.path, p)
		if relErr != nil {
			return nil
		}
		entry.Path = filepath.ToSlash(rel)
		if emitErr := emit(entry); emitErr != nil {
			return emitErr
		}
		count++
		if limit > 0 && count >= limit {
			return stop
		}
		return nil
	})
	if walkErr == stop {
		return nil
	}
	return walkErr
}
