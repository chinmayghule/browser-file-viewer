package lsp

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"sync"
	"time"
)

// LanguageServers maps a language id to its server command.
var LanguageServers = map[string][]string{
	"typescript": {"typescript-language-server", "--stdio"},
	"go":         {"gopls"},
	"python":     {"pyright-langserver", "--stdio"},
}

const (
	// IdleTimeout is how long a server may sit unused before it is shut down.
	IdleTimeout = 10 * time.Minute
	// killGrace is how long a server gets to exit after shutdown before SIGKILL.
	killGrace = 3 * time.Second
	// reapEvery is how often idle servers are checked.
	reapEvery = 30 * time.Second
)

// Proc is one running language server shared by all clients.
type Proc struct {
	cmd     *exec.Cmd
	stdin   io.WriteCloser
	stdout  io.ReadCloser
	writeMu sync.Mutex

	mu      sync.Mutex
	subs    map[int]func([]byte)
	nextID  int
	lastUse time.Time
	closed  bool
}

// Send frames and writes msg to the server's stdin.
func (p *Proc) Send(msg []byte) error {
	p.writeMu.Lock()
	defer p.writeMu.Unlock()
	p.mu.Lock()
	closed := p.closed
	if !closed {
		p.lastUse = time.Now()
	}
	p.mu.Unlock()
	if closed {
		return errors.New("lsp: process closed")
	}
	return WriteMessage(p.stdin, msg)
}

// Subscribe registers fn for every message from the server. The returned
// function unsubscribes.
func (p *Proc) Subscribe(fn func([]byte)) func() {
	p.mu.Lock()
	defer p.mu.Unlock()
	id := p.nextID
	p.nextID++
	p.subs[id] = fn
	return func() {
		p.mu.Lock()
		defer p.mu.Unlock()
		delete(p.subs, id)
	}
}

func (p *Proc) touch() {
	p.mu.Lock()
	p.lastUse = time.Now()
	p.mu.Unlock()
}

func (p *Proc) lastUseTime() time.Time {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.lastUse
}

func (p *Proc) dead() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.closed
}

func (p *Proc) readLoop() {
	r := bufio.NewReader(p.stdout)
	for {
		msg, err := ReadMessage(r)
		if err != nil {
			p.close()
			return
		}
		p.mu.Lock()
		subs := make([]func([]byte), 0, len(p.subs))
		for _, fn := range p.subs {
			subs = append(subs, fn)
		}
		p.mu.Unlock()
		for _, fn := range subs {
			fn(msg)
		}
	}
}

func (p *Proc) close() {
	p.mu.Lock()
	if p.closed {
		p.mu.Unlock()
		return
	}
	p.closed = true
	p.mu.Unlock()
	_ = p.stdin.Close()
	_ = p.cmd.Process.Kill()
	_ = p.cmd.Wait()
}

// stop asks the server to shut down politely, then kills it after a grace.
func (p *Proc) stop() {
	_ = p.Send([]byte(`{"jsonrpc":"2.0","id":0,"method":"shutdown"}`))
	_ = p.Send([]byte(`{"jsonrpc":"2.0","method":"exit"}`))
	go func() {
		time.Sleep(killGrace)
		p.close()
	}()
}

// Manager owns one server process per language for a project root.
type Manager struct {
	root   string
	mu     sync.Mutex
	procs  map[string]*Proc
	done   chan struct{}
	closed bool
}

// NewManager starts idle reaping for root.
func NewManager(root string) *Manager {
	m := &Manager{root: root, procs: map[string]*Proc{}, done: make(chan struct{})}
	go m.reap()
	return m
}

// Get returns the running server for lang, spawning it lazily if needed.
// A closed manager never spawns: the root it served is gone.
func (m *Manager) Get(lang string) (*Proc, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed {
		return nil, errors.New("lsp: manager closed")
	}
	if p := m.procs[lang]; p != nil && !p.dead() {
		p.touch()
		return p, nil
	}
	cmdline, ok := LanguageServers[lang]
	if !ok {
		return nil, fmt.Errorf("lsp: unsupported language %q", lang)
	}
	bin, err := exec.LookPath(cmdline[0])
	if err != nil {
		return nil, fmt.Errorf("lsp: %s is not installed", cmdline[0])
	}
	cmd := exec.Command(bin, cmdline[1:]...)
	cmd.Dir = m.root
	cmd.Stderr = os.Stderr // language server errors surface in the bfv log
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	p := &Proc{cmd: cmd, stdin: stdin, stdout: stdout, subs: map[int]func([]byte){}, lastUse: time.Now()}
	go p.readLoop()
	m.procs[lang] = p
	return p, nil
}

func (m *Manager) reap() {
	t := time.NewTicker(reapEvery)
	defer t.Stop()
	for {
		select {
		case <-t.C:
			m.mu.Lock()
			for lang, p := range m.procs {
				if p.dead() || time.Since(p.lastUseTime()) > IdleTimeout {
					p.stop()
					delete(m.procs, lang)
				}
			}
			m.mu.Unlock()
		case <-m.done:
			return
		}
	}
}

// Close shuts every server down and stops reaping. It is safe to call twice
// and safe to race with Get: a closed manager never spawns a new process.
func (m *Manager) Close() {
	m.mu.Lock()
	if m.closed {
		m.mu.Unlock()
		return
	}
	m.closed = true
	close(m.done)
	procs := m.procs
	m.procs = map[string]*Proc{}
	m.mu.Unlock()
	for _, p := range procs {
		p.stop()
	}
}
