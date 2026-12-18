package watch

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func start(t *testing.T, root string) <-chan []Event {
	t.Helper()
	ch := make(chan []Event, 16)
	w, err := New(root, func(b []Event) {
		select {
		case ch <- b:
		default:
		}
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { w.Close() })
	return ch
}

func waitEvent(t *testing.T, ch <-chan []Event, path string) {
	t.Helper()
	deadline := time.After(3 * time.Second)
	for {
		select {
		case batch := <-ch:
			for _, e := range batch {
				if e.Path == path {
					return
				}
			}
		case <-deadline:
			t.Fatalf("no event for %q within 3s", path)
		}
	}
}

func TestReportsDebouncedEvents(t *testing.T) {
	root := t.TempDir()
	ch := start(t, root)
	p := filepath.Join(root, "a.txt")
	if err := os.WriteFile(p, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	waitEvent(t, ch, "a.txt")
}

func TestCreatesWatchForNewDirectories(t *testing.T) {
	root := t.TempDir()
	ch := start(t, root)
	if err := os.Mkdir(filepath.Join(root, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	time.Sleep(50 * time.Millisecond) // let the create event register the watch
	if err := os.WriteFile(filepath.Join(root, "sub", "b.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	waitEvent(t, ch, "sub/b.txt")
}

func TestIgnoresNoisyDirectories(t *testing.T) {
	root := t.TempDir()
	for _, d := range []string{".git", "node_modules"} {
		if err := os.MkdirAll(filepath.Join(root, d), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	ch := start(t, root)
	if err := os.WriteFile(filepath.Join(root, ".git", "index"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "node_modules", "dep.js"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	select {
	case batch := <-ch:
		t.Fatalf("got events for ignored paths: %+v", batch)
	case <-time.After(400 * time.Millisecond):
	}
}
