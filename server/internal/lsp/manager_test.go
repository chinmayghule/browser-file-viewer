package lsp

import (
	"os"
	"testing"
	"time"
)

func TestManagerSpawnsAndBridges(t *testing.T) {
	t.Setenv("GO_WANT_LSP_HELPER", "1")
	LanguageServers["fake"] = []string{os.Args[0], "-test.run=TestHelperProcess"}
	t.Cleanup(func() { delete(LanguageServers, "fake") })

	m := NewManager(t.TempDir())
	t.Cleanup(m.Close)

	p, err := m.Get("fake")
	if err != nil {
		t.Fatal(err)
	}
	ch := make(chan []byte, 1)
	unsub := p.Subscribe(func(msg []byte) { ch <- msg })
	defer unsub()

	want := `{"jsonrpc":"2.0","id":1,"method":"initialize"}`
	if err := p.Send([]byte(want)); err != nil {
		t.Fatal(err)
	}
	select {
	case got := <-ch:
		if string(got) != want {
			t.Fatalf("echo = %q, want %q", got, want)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("no echo from fake server")
	}

	if p2, err := m.Get("fake"); err != nil || p2 != p {
		t.Fatalf("Get again = %v, %v; want the same process reused", p2, err)
	}
}

func TestManagerErrors(t *testing.T) {
	m := NewManager(t.TempDir())
	defer m.Close()

	if _, err := m.Get("nope"); err == nil {
		t.Fatal("unsupported language accepted")
	}

	LanguageServers["missing"] = []string{"definitely-not-installed-xyz"}
	defer delete(LanguageServers, "missing")
	if _, err := m.Get("missing"); err == nil {
		t.Fatal("missing binary accepted")
	}
}
