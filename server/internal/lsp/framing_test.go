package lsp

import (
	"bufio"
	"bytes"
	"errors"
	"os"
	"strings"
	"testing"
)

func TestFramingRoundTrip(t *testing.T) {
	var buf bytes.Buffer
	msg := []byte(`{"jsonrpc":"2.0","id":1,"result":{"ok":true}}`)
	if err := WriteMessage(&buf, msg); err != nil {
		t.Fatal(err)
	}
	got, err := ReadMessage(bufio.NewReader(&buf))
	if err != nil || !bytes.Equal(got, msg) {
		t.Fatalf("roundtrip = %q, %v", got, err)
	}
}

func TestFramingErrors(t *testing.T) {
	if _, err := ReadMessage(bufio.NewReader(strings.NewReader("\r\n{}"))); !errors.Is(err, ErrNoLength) {
		t.Fatalf("missing length = %v, want ErrNoLength", err)
	}
	if _, err := ReadMessage(bufio.NewReader(strings.NewReader("Content-Length: nope\r\n\r\n"))); err == nil {
		t.Fatal("bad length accepted")
	}
	if _, err := ReadMessage(bufio.NewReader(strings.NewReader("Content-Length: 10\r\n\r\nshort"))); err == nil {
		t.Fatal("truncated body accepted")
	}
}

// TestHelperProcess is re-executed as a fake language server: it echoes
// framed messages from stdin to stdout. It does nothing under a normal run.
func TestHelperProcess(t *testing.T) {
	if os.Getenv("GO_WANT_LSP_HELPER") != "1" {
		return
	}
	r := bufio.NewReader(os.Stdin)
	for {
		msg, err := ReadMessage(r)
		if err != nil {
			os.Exit(0)
		}
		_ = WriteMessage(os.Stdout, msg)
	}
}
