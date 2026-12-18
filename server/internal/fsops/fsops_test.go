package fsops

import (
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func newTestRoot(t *testing.T) (*Root, string) {
	t.Helper()
	dir := t.TempDir()
	r, err := NewRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	return r, dir
}

func write(t *testing.T, dir, name, content string) string {
	t.Helper()
	p := filepath.Join(dir, name)
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestResolveRejectsEscapes(t *testing.T) {
	r, dir := newTestRoot(t)
	write(t, dir, "a.txt", "hi")

	for _, bad := range []string{"../outside", "a/../../outside", "a\x00b"} {
		if _, err := r.Resolve(bad); !errors.Is(err, ErrEscape) {
			t.Errorf("Resolve(%q) = %v, want ErrEscape", bad, err)
		}
	}

	for _, good := range []string{"", ".", "a.txt", "/a.txt", "sub/new.txt"} {
		if _, err := r.Resolve(good); err != nil {
			t.Errorf("Resolve(%q) = %v, want nil", good, err)
		}
	}
}

func TestResolveBlocksSymlinkEscape(t *testing.T) {
	r, dir := newTestRoot(t)
	outside := t.TempDir()
	write(t, outside, "secret.txt", "secret")
	if err := os.Symlink(outside, filepath.Join(dir, "link")); err != nil {
		t.Skip("symlinks unavailable:", err)
	}
	if _, err := r.Resolve("link/secret.txt"); !errors.Is(err, ErrEscape) {
		t.Fatalf("Resolve through escaping symlink = %v, want ErrEscape", err)
	}
	if _, err := r.Resolve("link/new-file.txt"); !errors.Is(err, ErrEscape) {
		t.Fatalf("Resolve new file under escaping symlink = %v, want ErrEscape", err)
	}
}

func TestListSortsDirsFirstThenCaseInsensitive(t *testing.T) {
	r, dir := newTestRoot(t)
	write(t, dir, "zeta.txt", "")
	write(t, dir, "Alpha.txt", "")
	write(t, dir, "beta/inner.txt", "")

	entries, err := r.List("")
	if err != nil {
		t.Fatal(err)
	}
	got := make([]string, len(entries))
	for i, e := range entries {
		got[i] = e.Name
	}
	want := []string{"beta", "Alpha.txt", "zeta.txt"}
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("List order = %v, want %v", got, want)
	}
	if entries[0].Path != "beta" || !entries[0].Dir {
		t.Fatalf("entry = %+v, want dir beta with relative path", entries[0])
	}
}

func TestReadCapsAndRejectsBinary(t *testing.T) {
	r, dir := newTestRoot(t)
	write(t, dir, "ok.txt", "hello")
	if data, err := r.Read("ok.txt"); err != nil || string(data) != "hello" {
		t.Fatalf("Read = %q, %v", data, err)
	}

	write(t, dir, "bin.dat", "text\x00more")
	if _, err := r.Read("bin.dat"); !errors.Is(err, ErrBinary) {
		t.Fatalf("Read binary = %v, want ErrBinary", err)
	}

	big := filepath.Join(dir, "big.txt")
	f, err := os.Create(big)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.Truncate(MaxEditorFile + 1); err != nil {
		t.Fatal(err)
	}
	f.Close()
	if _, err := r.Read("big.txt"); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("Read oversized = %v, want ErrTooLarge", err)
	}

	if _, err := r.Read(""); !errors.Is(err, ErrNotRegular) {
		t.Fatalf("Read dir = %v, want ErrNotRegular", err)
	}
}

func TestOpenStreamsRegularFilesOnly(t *testing.T) {
	r, dir := newTestRoot(t)
	write(t, dir, "a.txt", "hello")

	f, info, err := r.Open("a.txt")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if info.Name() != "a.txt" || info.Size() != 5 {
		t.Fatalf("info = %v, want a.txt of size 5", info)
	}
	data, err := io.ReadAll(f)
	if err != nil || string(data) != "hello" {
		t.Fatalf("streamed = %q, %v", data, err)
	}

	if _, _, err := r.Open(""); !errors.Is(err, ErrNotRegular) {
		t.Fatalf("Open(dir) = %v, want ErrNotRegular", err)
	}
	if _, _, err := r.Open("nope.txt"); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("Open(missing) = %v, want ErrNotExist", err)
	}
	if _, _, err := r.Open("../outside.txt"); !errors.Is(err, ErrEscape) {
		t.Fatalf("Open(escape) = %v, want ErrEscape", err)
	}
}

func TestSaveIsAtomicAndPreservesMode(t *testing.T) {
	r, dir := newTestRoot(t)
	path := write(t, dir, "run.sh", "old")
	if err := os.Chmod(path, 0o755); err != nil {
		t.Fatal(err)
	}

	if err := r.Save("run.sh", []byte("new content")); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(path)
	if err != nil || string(data) != "new content" {
		t.Fatalf("after save = %q, %v", data, err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0o755 {
		t.Fatalf("mode = %v, want 0755 preserved", info.Mode().Perm())
	}

	// No temp files left behind.
	des, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, de := range des {
		if strings.HasPrefix(de.Name(), ".bfv-") {
			t.Fatalf("leftover temp file %q", de.Name())
		}
	}
}

func TestSaveCreatesNewFileAndRejectsEscape(t *testing.T) {
	r, dir := newTestRoot(t)
	// The parent directory must exist: creating folders is a separate action.
	if err := r.Save("sub/new.txt", []byte("x")); err == nil {
		t.Fatal("Save into a missing directory succeeded, want error")
	}
	if err := os.MkdirAll(filepath.Join(dir, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := r.Save("sub/new.txt", []byte("x")); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dir, "sub", "new.txt")); err != nil {
		t.Fatal(err)
	}
	if err := r.Save("../evil.txt", []byte("x")); !errors.Is(err, ErrEscape) {
		t.Fatalf("Save escape = %v, want ErrEscape", err)
	}
}
