package fsops

import (
	"context"
	"os"
	"path/filepath"
	"sort"
	"testing"
)

func collectIndex(t *testing.T, r *Root, limit int) []FileEntry {
	t.Helper()
	var got []FileEntry
	if err := r.WalkFiles(context.Background(), limit, func(e FileEntry) error {
		got = append(got, e)
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	return got
}

func TestWalkFilesListsFilesAndDirs(t *testing.T) {
	r, dir := newTestRoot(t)
	write(t, dir, "a.txt", "x")
	write(t, dir, "sub/b.go", "package b")
	write(t, dir, "sub/deep/c.md", "# c")
	if err := os.MkdirAll(filepath.Join(dir, "empty"), 0o755); err != nil {
		t.Fatal(err)
	}

	got := collectIndex(t, r, 0)
	sort.Slice(got, func(i, j int) bool { return got[i].Path < got[j].Path })
	want := []FileEntry{
		{Path: "a.txt"},
		{Path: "empty", Dir: true},
		{Path: "sub", Dir: true},
		{Path: "sub/b.go"},
		{Path: "sub/deep", Dir: true},
		{Path: "sub/deep/c.md"},
	}
	if len(got) != len(want) {
		t.Fatalf("entries = %+v, want %+v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("entries[%d] = %+v, want %+v", i, got[i], want[i])
		}
	}
}

func TestWalkFilesSkipsIgnoredDirs(t *testing.T) {
	r, dir := newTestRoot(t)
	write(t, dir, "visible.ts", "x")
	write(t, dir, "node_modules/dep/index.js", "x")
	write(t, dir, ".git/config", "x")
	write(t, dir, "dist/bundle.js", "x")

	got := collectIndex(t, r, 0)
	if len(got) != 1 || got[0].Path != "visible.ts" {
		t.Fatalf("entries = %+v, want only visible.ts", got)
	}
}

func TestWalkFilesLimitAndCancel(t *testing.T) {
	r, dir := newTestRoot(t)
	for _, name := range []string{"a.txt", "b.txt", "c.txt"} {
		write(t, dir, name, "x")
	}

	if got := collectIndex(t, r, 2); len(got) != 2 {
		t.Fatalf("limited entries = %+v, want 2", got)
	}

	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := r.WalkFiles(ctx, 0, func(FileEntry) error { return nil }); err != nil {
		t.Fatalf("canceled walk = %v, want nil", err)
	}

	errEmit := os.ErrInvalid
	if err := r.WalkFiles(context.Background(), 0, func(FileEntry) error { return errEmit }); err != errEmit {
		t.Fatalf("emit error = %v, want %v", err, errEmit)
	}
}

func TestWalkFilesIncludesSymlinkedFile(t *testing.T) {
	r, dir := newTestRoot(t)
	write(t, dir, "real.txt", "x")
	if err := os.Symlink(filepath.Join(dir, "real.txt"), filepath.Join(dir, "link.txt")); err != nil {
		t.Skip("symlinks unavailable:", err)
	}

	got := collectIndex(t, r, 0)
	paths := map[string]bool{}
	for _, e := range got {
		paths[e.Path] = true
	}
	if !paths["link.txt"] || !paths["real.txt"] {
		t.Fatalf("entries = %+v, want both the file and its symlink", got)
	}
}
