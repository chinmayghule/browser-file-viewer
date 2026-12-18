// Package lsp manages native language server processes and bridges their
// JSON-RPC stdio framing to WebSocket clients.
package lsp

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
)

// maxMessage caps one JSON-RPC message from a language server.
const maxMessage = 32 << 20 // 32 MiB

// ErrNoLength is returned when a message has no Content-Length header.
var ErrNoLength = errors.New("lsp: missing Content-Length")

// ReadMessage reads one Content-Length framed JSON-RPC message.
func ReadMessage(r *bufio.Reader) ([]byte, error) {
	length := -1
	for {
		line, err := r.ReadString('\n')
		if err != nil {
			return nil, err
		}
		line = strings.TrimRight(line, "\r\n")
		if line == "" {
			break
		}
		key, value, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		if strings.EqualFold(strings.TrimSpace(key), "content-length") {
			n, err := strconv.Atoi(strings.TrimSpace(value))
			if err != nil || n < 0 {
				return nil, fmt.Errorf("lsp: bad Content-Length %q", value)
			}
			length = n
		}
	}
	if length < 0 {
		return nil, ErrNoLength
	}
	if length > maxMessage {
		return nil, fmt.Errorf("lsp: message of %d bytes exceeds cap", length)
	}
	msg := make([]byte, length)
	if _, err := io.ReadFull(r, msg); err != nil {
		return nil, err
	}
	return msg, nil
}

// WriteMessage writes one Content-Length framed JSON-RPC message.
func WriteMessage(w io.Writer, msg []byte) error {
	_, err := fmt.Fprintf(w, "Content-Length: %d\r\n\r\n%s", len(msg), msg)
	return err
}
