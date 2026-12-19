package fsops

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTrashMoveAndRestore(t *testing.T) {
	r, dir := newTestRoot(t)
	write(t, dir, "a.txt", "alpha")
	write(t, dir, "sub/b.txt", "beta")
	tr := NewTrash(r)

	token, err := tr.Move("sub/b.txt")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasSuffix(token, "/sub/b.txt") {
		t.Fatalf("token = %q, want it to end with the original path", token)
	}
	if _, err := os.Stat(filepath.Join(dir, "sub", "b.txt")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("entry still in the project: %v", err)
	}

	// The trash is hidden from listings and unreachable through the API.
	entries, err := r.List("")
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		if e.Name == TrashDir {
			t.Fatal("trash listed as a project entry")
		}
	}
	if _, err := r.Resolve(TrashDir + "/" + token); !errors.Is(err, ErrReserved) {
		t.Fatalf("Resolve(trash) = %v, want ErrReserved", err)
	}
	if _, err := r.Read(TrashDir + "/" + token); !errors.Is(err, ErrReserved) {
		t.Fatalf("Read(trash) = %v, want ErrReserved", err)
	}

	path, err := tr.Restore(token)
	if err != nil {
		t.Fatal(err)
	}
	if path != "sub/b.txt" {
		t.Fatalf("restored path = %q, want sub/b.txt", path)
	}
	if data, err := os.ReadFile(filepath.Join(dir, "sub", "b.txt")); err != nil || string(data) != "beta" {
		t.Fatalf("restored = %q, %v", data, err)
	}

	// A token is spent once it is restored.
	if _, err := tr.Restore(token); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("restore twice = %v, want ErrNotExist", err)
	}
}

func TestTrashRestoresWholeDirectories(t *testing.T) {
	r, dir := newTestRoot(t)
	write(t, dir, "sub/deep/inner.txt", "inner")
	write(t, dir, "sub/other.txt", "other")
	tr := NewTrash(r)

	token, err := tr.Move("sub")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dir, "sub")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("directory still there: %v", err)
	}

	// The parent was deleted too: restore recreates it.
	if _, err := tr.Restore(token); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]string{"sub/deep/inner.txt": "inner", "sub/other.txt": "other"} {
		if data, err := os.ReadFile(filepath.Join(dir, name)); err != nil || string(data) != want {
			t.Fatalf("%s = %q, %v", name, data, err)
		}
	}
}

func TestTrashRestoreNeverOverwrites(t *testing.T) {
	r, dir := newTestRoot(t)
	write(t, dir, "a.txt", "old")
	tr := NewTrash(r)
	token, err := tr.Move("a.txt")
	if err != nil {
		t.Fatal(err)
	}
	write(t, dir, "a.txt", "new")

	if _, err := tr.Restore(token); !errors.Is(err, ErrExists) {
		t.Fatalf("restore over an existing file = %v, want ErrExists", err)
	}
	if data, _ := os.ReadFile(filepath.Join(dir, "a.txt")); string(data) != "new" {
		t.Fatalf("existing file was overwritten: %q", data)
	}
}

func TestTrashRejectsBadTokens(t *testing.T) {
	r, _ := newTestRoot(t)
	tr := NewTrash(r)

	for _, token := range []string{
		"",
		".",
		"..",
		"../outside.txt",
		"/etc/passwd",
		"batch-only",
		"batch/..",
		"batch/../../outside.txt",
		"batch/a\x00b",
	} {
		if _, err := tr.Restore(token); err == nil {
			t.Errorf("Restore(%q) succeeded, want an error", token)
		}
	}
}

func TestDeleteOfTrashPathIsRefused(t *testing.T) {
	r, dir := newTestRoot(t)
	write(t, dir, "a.txt", "a")
	tr := NewTrash(r)
	token, err := tr.Move("a.txt")
	if err != nil {
		t.Fatal(err)
	}

	if err := r.Delete(TrashDir); !errors.Is(err, ErrReserved) {
		t.Fatalf("Delete(trash) = %v, want ErrReserved", err)
	}
	if err := r.Delete(TrashDir + "/" + token); !errors.Is(err, ErrReserved) {
		t.Fatalf("Delete(trashed entry) = %v, want ErrReserved", err)
	}
	if _, err := tr.Restore(token); err != nil {
		t.Fatalf("trashed entry did not survive: %v", err)
	}
}
