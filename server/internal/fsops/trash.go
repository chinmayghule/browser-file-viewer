// Trash: deleted entries wait in a hidden per-project directory until they
// are restored (undo) or the project is gone. It lives at the root so a move
// into it is an atomic same-filesystem rename.

package fsops

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// TrashDir is the hidden directory at the project root holding deleted
// entries. It is never listed, watched or searched, and the API refuses to
// touch it.
const TrashDir = ".bfv-trash"

// ErrReserved is returned for the server's own bookkeeping paths (the trash).
var ErrReserved = errors.New("reserved path")

// Trash is the undo bin of one project root.
type Trash struct {
	root *Root
}

// NewTrash returns the trash for root. The directory is created on the first
// delete.
func NewTrash(root *Root) *Trash { return &Trash{root: root} }

func (t *Trash) dir() string { return filepath.Join(t.root.path, TrashDir) }

// Move takes rel out of the project by renaming it into the trash and returns
// the token that Restore accepts: "<batch>/<original path>".
func (t *Trash) Move(rel string) (string, error) {
	abs, err := t.root.Resolve(rel)
	if err != nil {
		return "", err
	}
	if abs == t.root.path {
		return "", ErrRootDelete
	}
	if _, err := os.Lstat(abs); err != nil {
		return "", err
	}
	clean, err := filepath.Rel(t.root.path, abs)
	if err != nil {
		return "", err
	}
	batch, err := newBatch()
	if err != nil {
		return "", err
	}
	token := filepath.ToSlash(filepath.Join(batch, clean))
	dst := filepath.Join(t.dir(), filepath.FromSlash(token))
	if err := os.MkdirAll(filepath.Dir(dst), 0o700); err != nil {
		return "", err
	}
	if err := os.Rename(abs, dst); err != nil {
		return "", err
	}
	return token, nil
}

// Restore puts one trashed entry back at its original path and returns that
// path. The token is confined to this project's trash and the target to the
// project root; an existing target is never overwritten.
func (t *Trash) Restore(token string) (string, error) {
	src, rel, err := t.resolve(token)
	if err != nil {
		return "", err
	}
	if _, err := os.Lstat(src); err != nil {
		return "", err
	}
	dst, err := t.root.Resolve(rel)
	if err != nil {
		return "", err
	}
	if _, err := os.Lstat(dst); err == nil {
		return "", ErrExists
	} else if !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	// The entry's parent may itself have been deleted since: restore the path.
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return "", err
	}
	if err := os.Rename(src, dst); err != nil {
		return "", err
	}
	t.cleanup(token)
	return rel, nil
}

// resolve validates a token and maps it to the absolute trash source and the
// original root-relative path.
func (t *Trash) resolve(token string) (src, rel string, err error) {
	if token == "" || strings.ContainsRune(token, 0) {
		return "", "", ErrReserved
	}
	cleaned := filepath.Clean(filepath.FromSlash(token))
	if filepath.IsAbs(cleaned) || cleaned == "." || cleaned == ".." ||
		strings.HasPrefix(cleaned, ".."+string(filepath.Separator)) {
		return "", "", ErrReserved
	}
	trash := t.dir()
	src = filepath.Join(trash, cleaned)
	if src == trash || !strings.HasPrefix(src, trash+string(filepath.Separator)) {
		return "", "", ErrReserved
	}
	parts := strings.SplitN(filepath.ToSlash(cleaned), "/", 2)
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return "", "", ErrReserved
	}
	rel = parts[1]
	// The original path must still be a legal project path (not the trash).
	if _, err := t.root.Resolve(rel); err != nil {
		return "", "", err
	}
	return src, rel, nil
}

// cleanup removes the now-empty batch directory, best effort.
func (t *Trash) cleanup(token string) {
	dir := filepath.Dir(filepath.Join(t.dir(), filepath.FromSlash(token)))
	for dir != t.dir() && strings.HasPrefix(dir, t.dir()+string(filepath.Separator)) {
		if err := os.Remove(dir); err != nil {
			return // not empty or already gone
		}
		dir = filepath.Dir(dir)
	}
}

// newBatch names one delete batch uniquely: a timestamp for order and random
// bytes so two deletes in the same nanosecond never share a directory.
func newBatch() (string, error) {
	var b [4]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	return fmt.Sprintf("%d-%s", time.Now().UnixNano(), hex.EncodeToString(b[:])), nil
}
