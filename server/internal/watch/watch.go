// Package watch recursively watches a project directory with fsnotify and
// emits debounced, root-relative events.
package watch

import (
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"
)

// ignoredNames are directories never watched nor reported.
var ignoredNames = map[string]bool{
	".git":         true,
	"node_modules": true,
	"dist":         true,
	"build":        true,
	"vendor":       true,
	".idea":        true,
	".vscode":      true,
}

const (
	// debounce is the quiet window per path before an event is emitted.
	debounce = 150 * time.Millisecond
	// tick is how often pending events are checked for flushing.
	tick = 50 * time.Millisecond
)

// Event is one debounced change, with a root-relative slash path.
type Event struct {
	Path string `json:"path"`
	Op   string `json:"op"` // create | write | remove | rename | chmod | rescan
}

type pending struct {
	op fsnotify.Op
	at time.Time
}

// Watcher watches one root recursively.
type Watcher struct {
	fw   *fsnotify.Watcher
	root string
	out  func([]Event)

	mu      sync.Mutex
	pending map[string]pending
	done    chan struct{}
	once    sync.Once
}

// New starts watching root; out is called with debounced batches.
func New(root string, out func([]Event)) (*Watcher, error) {
	fw, err := fsnotify.NewWatcher()
	if err != nil {
		return nil, err
	}
	w := &Watcher{fw: fw, root: root, out: out, pending: map[string]pending{}, done: make(chan struct{})}
	if err := w.addTree(root); err != nil {
		fw.Close()
		return nil, err
	}
	go w.loop()
	return w, nil
}

// Close stops the watcher.
func (w *Watcher) Close() error {
	w.once.Do(func() { close(w.done) })
	return w.fw.Close()
}

func (w *Watcher) addTree(dir string) error {
	return filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil // unreadable subtree: skip it
		}
		if !d.IsDir() {
			return nil
		}
		if p != dir && ignoredNames[d.Name()] {
			return filepath.SkipDir
		}
		return w.fw.Add(p)
	})
}

func (w *Watcher) loop() {
	t := time.NewTicker(tick)
	defer t.Stop()
	for {
		select {
		case <-w.done:
			return
		case ev, ok := <-w.fw.Events:
			if !ok {
				return
			}
			w.queue(ev)
		case err, ok := <-w.fw.Errors:
			if !ok {
				return
			}
			if err == fsnotify.ErrEventOverflow {
				w.mu.Lock()
				w.pending["."] = pending{op: fsnotify.Create, at: time.Now().Add(-debounce)}
				w.mu.Unlock()
			}
		case now := <-t.C:
			w.flush(now)
		}
	}
}

func (w *Watcher) queue(ev fsnotify.Event) {
	p := filepath.Clean(ev.Name)
	if strings.HasPrefix(filepath.Base(p), ".bfv-") {
		return // our own atomic-save temp files
	}
	if ev.Op&fsnotify.Create != 0 {
		if info, err := os.Lstat(p); err == nil && info.IsDir() {
			if ignoredNames[info.Name()] {
				return
			}
			_ = w.addTree(p)
		}
	}
	rel, err := filepath.Rel(w.root, p)
	if err != nil || rel == "." || strings.HasPrefix(rel, "..") {
		return
	}
	rel = filepath.ToSlash(rel)
	for _, seg := range strings.Split(rel, "/") {
		if ignoredNames[seg] {
			return
		}
	}
	w.mu.Lock()
	pe := w.pending[rel]
	w.pending[rel] = pending{op: pe.op | ev.Op, at: time.Now()}
	w.mu.Unlock()
}

func (w *Watcher) flush(now time.Time) {
	var batch []Event
	w.mu.Lock()
	for p, pe := range w.pending {
		if now.Sub(pe.at) < debounce {
			continue
		}
		batch = append(batch, Event{Path: p, Op: opName(pe.op)})
		delete(w.pending, p)
	}
	w.mu.Unlock()
	if len(batch) == 0 {
		return
	}
	sort.Slice(batch, func(i, j int) bool { return batch[i].Path < batch[j].Path })
	w.out(batch)
}

// opName collapses a bitmask into one label, most significant first.
func opName(op fsnotify.Op) string {
	switch {
	case op&fsnotify.Remove != 0:
		return "remove"
	case op&fsnotify.Rename != 0:
		return "rename"
	case op&fsnotify.Create != 0:
		return "create"
	case op&fsnotify.Write != 0:
		return "write"
	default:
		return "chmod"
	}
}
