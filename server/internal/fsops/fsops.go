// Package fsops provides a confined view of a project directory: every path is
// resolved against a root and can never escape it, reads are capped, and saves
// are atomic.
package fsops

import (
	"bytes"
	"errors"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

var (
	// ErrEscape is returned for any path that resolves outside the project root.
	ErrEscape = errors.New("path escapes project root")
	// ErrBinary is returned when a file looks binary (a NUL byte in the probe).
	ErrBinary = errors.New("binary file")
	// ErrTooLarge is returned when a file exceeds the editor cap.
	ErrTooLarge = errors.New("file too large")
	// ErrNotRegular is returned for directories, devices and other non-regular files.
	ErrNotRegular = errors.New("not a regular file")
	// ErrExists is returned when a move target already exists.
	ErrExists = errors.New("target already exists")
	// ErrMissingParent is returned when the target's parent directory is absent.
	ErrMissingParent = errors.New("target directory does not exist")
	// ErrSelfMove is returned when a directory would be moved inside itself.
	ErrSelfMove = errors.New("cannot move a directory into itself")
	// ErrRootMove is returned when the source is the project root itself.
	ErrRootMove = errors.New("cannot move the project root")
	// ErrRootDelete is returned when the target is the project root itself.
	ErrRootDelete = errors.New("cannot delete the project root")
)

const (
	// MaxEditorFile is the largest file the editor will load.
	MaxEditorFile = 5 << 20 // 5 MiB
	binaryProbe   = 8000
)

// Entry is one directory entry, with a slash-separated path relative to the root.
type Entry struct {
	Name    string `json:"name"`
	Path    string `json:"path"`
	Dir     bool   `json:"dir"`
	Size    int64  `json:"size,omitempty"`
	ModTime int64  `json:"mtime"` // unix milliseconds
}

// Root confines all operations to one project directory.
type Root struct {
	path string // absolute, symlink-resolved
}

// NewRoot opens dir as a project root.
func NewRoot(dir string) (*Root, error) {
	abs, err := filepath.Abs(dir)
	if err != nil {
		return nil, err
	}
	real, err := filepath.EvalSymlinks(abs)
	if err != nil {
		return nil, err
	}
	return &Root{path: real}, nil
}

// Path is the resolved root directory.
func (r *Root) Path() string { return r.path }

// Resolve maps a slash-separated path relative to the root (a leading slash is
// accepted and ignored) to an absolute path inside the root. It rejects NUL
// bytes, ".." escapes and symlinks that point outside the root.
func (r *Root) Resolve(rel string) (string, error) {
	if strings.ContainsRune(rel, 0) {
		return "", ErrEscape
	}
	rel = strings.TrimPrefix(filepath.FromSlash(rel), string(filepath.Separator))
	abs := filepath.Clean(filepath.Join(r.path, rel))
	if !r.inside(abs) {
		return "", ErrEscape
	}
	// The trash is the server's own bookkeeping: no API path may reach it.
	trash := filepath.Join(r.path, TrashDir)
	if abs == trash || strings.HasPrefix(abs, trash+string(filepath.Separator)) {
		return "", ErrReserved
	}
	if err := r.checkSymlinks(abs); err != nil {
		return "", err
	}
	return abs, nil
}

func (r *Root) inside(p string) bool {
	return p == r.path || strings.HasPrefix(p, r.path+string(filepath.Separator))
}

// checkSymlinks resolves the deepest existing ancestor of p and verifies it is
// still inside the root, so a symlinked file or directory cannot leak outside.
func (r *Root) checkSymlinks(p string) error {
	probe := p
	for {
		if _, err := os.Lstat(probe); err == nil {
			break
		}
		parent := filepath.Dir(probe)
		if parent == probe {
			return ErrEscape
		}
		probe = parent
	}
	real, err := filepath.EvalSymlinks(probe)
	if err != nil {
		return ErrEscape
	}
	if !r.inside(real) {
		return ErrEscape
	}
	return nil
}

// List returns one directory level, directories first, then case-insensitive
// by name.
func (r *Root) List(dir string) ([]Entry, error) {
	abs, err := r.Resolve(dir)
	if err != nil {
		return nil, err
	}
	des, err := os.ReadDir(abs)
	if err != nil {
		return nil, err
	}
	entries := make([]Entry, 0, len(des))
	for _, de := range des {
		if de.Name() == TrashDir {
			continue // deleted entries waiting for undo are not project files
		}
		e := Entry{Name: de.Name(), Dir: de.IsDir()}
		if info, err := de.Info(); err == nil {
			e.ModTime = info.ModTime().UnixMilli()
			if !e.Dir {
				e.Size = info.Size()
			}
		}
		e.Path = filepath.ToSlash(filepath.Join(dir, de.Name()))
		entries = append(entries, e)
	}
	sort.Slice(entries, func(i, j int) bool {
		a, b := entries[i], entries[j]
		if a.Dir != b.Dir {
			return a.Dir
		}
		return strings.ToLower(a.Name) < strings.ToLower(b.Name)
	})
	return entries, nil
}

// Read loads a text file into memory, refusing binaries and files over the cap.
func (r *Root) Read(rel string) ([]byte, error) {
	abs, err := r.Resolve(rel)
	if err != nil {
		return nil, err
	}
	f, err := os.Open(abs)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, ErrNotRegular
	}
	if info.Size() > MaxEditorFile {
		return nil, ErrTooLarge
	}
	data, err := io.ReadAll(io.LimitReader(f, MaxEditorFile+1))
	if err != nil {
		return nil, err
	}
	if len(data) > MaxEditorFile {
		return nil, ErrTooLarge
	}
	probe := data
	if len(probe) > binaryProbe {
		probe = probe[:binaryProbe]
	}
	if bytes.IndexByte(probe, 0) >= 0 {
		return nil, ErrBinary
	}
	return data, nil
}

// Open resolves rel and opens it for streaming. It returns the open file and
// its stat info; the caller owns the file and must close it. Directories,
// devices and other non-regular files are rejected. Unlike Read, no size cap
// and no binary check apply: this is the raw escape hatch.
func (r *Root) Open(rel string) (*os.File, os.FileInfo, error) {
	abs, err := r.Resolve(rel)
	if err != nil {
		return nil, nil, err
	}
	f, err := os.Open(abs)
	if err != nil {
		return nil, nil, err
	}
	info, err := f.Stat()
	if err != nil {
		f.Close()
		return nil, nil, err
	}
	if !info.Mode().IsRegular() {
		f.Close()
		return nil, nil, ErrNotRegular
	}
	return f, info, nil
}

// Move renames or relocates one entry inside the root: from and to are
// slash-separated paths relative to it. Both are confined like every other
// path; the target's parent must already exist and the target itself must not,
// so nothing is ever overwritten. One os.Rename makes it atomic on a single
// filesystem. A rename is just a move whose target shares the parent.
func (r *Root) Move(from, to string) error {
	src, err := r.Resolve(from)
	if err != nil {
		return err
	}
	dst, err := r.Resolve(to)
	if err != nil {
		return err
	}
	if src == r.path {
		return ErrRootMove
	}
	if src == dst {
		return nil
	}
	srcInfo, err := os.Lstat(src)
	if err != nil {
		return err
	}
	if dstInfo, err := os.Lstat(dst); err == nil {
		// Same inode: a case-only rename on a case-insensitive filesystem.
		if !os.SameFile(srcInfo, dstInfo) {
			return ErrExists
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	parent := filepath.Dir(dst)
	if info, err := os.Stat(parent); err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return ErrMissingParent
		}
		return err
	} else if !info.IsDir() {
		return ErrMissingParent
	}
	if strings.HasPrefix(dst, src+string(filepath.Separator)) {
		return ErrSelfMove
	}
	return os.Rename(src, dst)
}

// Delete removes one entry: a file, a symlink or a whole directory tree. The
// path is confined like every other path and the project root itself cannot be
// deleted; a missing path reports os.ErrNotExist. os.RemoveAll never follows
// symlinks, so a link inside a deleted directory cannot reach outside.
func (r *Root) Delete(rel string) error {
	abs, err := r.Resolve(rel)
	if err != nil {
		return err
	}
	if abs == r.path {
		return ErrRootDelete
	}
	info, err := os.Lstat(abs)
	if err != nil {
		return err
	}
	if info.IsDir() {
		return os.RemoveAll(abs)
	}
	return os.Remove(abs)
}

// Save writes content atomically: a temp file in the same directory, fsync,
// rename over the target, then a best-effort directory fsync. The original file
// mode is preserved; on any error the original file is untouched.
func (r *Root) Save(rel string, content []byte) error {
	abs, err := r.Resolve(rel)
	if err != nil {
		return err
	}
	mode := os.FileMode(0o644)
	if info, err := os.Stat(abs); err == nil {
		if !info.Mode().IsRegular() {
			return ErrNotRegular
		}
		mode = info.Mode().Perm()
	}
	dir := filepath.Dir(abs)
	tmp, err := os.CreateTemp(dir, ".bfv-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer func() {
		if tmpName != "" {
			os.Remove(tmpName)
		}
	}()
	if _, err := tmp.Write(content); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Chmod(mode); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Rename(tmpName, abs); err != nil {
		return err
	}
	tmpName = ""
	if d, err := os.Open(dir); err == nil {
		_ = d.Sync() // not supported everywhere; best effort
		d.Close()
	}
	return nil
}
