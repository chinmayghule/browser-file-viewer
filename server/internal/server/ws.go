package server

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/coder/websocket"
)

// maxWSMessage caps what a client can send us.
const maxWSMessage = 1 << 20 // 1 MiB

// writeTimeout bounds one Broadcast write per client.
const writeTimeout = 5 * time.Second

// Hub fans messages out to the connected WebSocket clients.
type Hub struct {
	mu    sync.Mutex
	conns map[*websocket.Conn]struct{}
}

// NewHub returns an empty hub.
func NewHub() *Hub {
	return &Hub{conns: make(map[*websocket.Conn]struct{})}
}

func (h *Hub) add(c *websocket.Conn) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.conns[c] = struct{}{}
}

func (h *Hub) remove(c *websocket.Conn) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.conns, c)
}

// Broadcast sends data to every connected client, dropping slow ones.
func (h *Hub) Broadcast(ctx context.Context, data []byte) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for c := range h.conns {
		wctx, cancel := context.WithTimeout(ctx, writeTimeout)
		err := c.Write(wctx, websocket.MessageText, data)
		cancel()
		if err != nil {
			c.CloseNow()
			delete(h.conns, c)
		}
	}
}

// Clients reports the number of connected clients.
func (h *Hub) Clients() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.conns)
}

// handleLSPWS bridges a language server (shared per language) to one client:
// WebSocket JSON-RPC in, framed JSON-RPC to the server's stdin, and back.
func (s *Server) handleLSPWS(w http.ResponseWriter, r *http.Request) {
	c, err := websocket.Accept(w, r, nil)
	if err != nil {
		return // Accept has written the response
	}
	defer c.CloseNow()
	c.SetReadLimit(maxWSMessage)
	ctx := r.Context()

	mgr := s.lspManager()
	if mgr == nil {
		wctx, cancel := context.WithTimeout(ctx, writeTimeout)
		_ = c.Write(wctx, websocket.MessageText, []byte(`{"error":"no project root open"}`))
		cancel()
		_ = c.Close(websocket.StatusUnsupportedData, errNoRoot.Error())
		return
	}
	proc, err := mgr.Get(r.URL.Query().Get("lang"))
	if err != nil {
		wctx, cancel := context.WithTimeout(ctx, writeTimeout)
		_ = c.Write(wctx, websocket.MessageText, []byte(fmt.Sprintf(`{"error":%q}`, err.Error())))
		cancel()
		_ = c.Close(websocket.StatusUnsupportedData, err.Error())
		return
	}

	unsub := proc.Subscribe(func(msg []byte) {
		wctx, cancel := context.WithTimeout(ctx, writeTimeout)
		defer cancel()
		_ = c.Write(wctx, websocket.MessageText, msg)
	})
	defer unsub()

	for {
		_, data, err := c.Read(ctx)
		if err != nil {
			return
		}
		if err := proc.Send(data); err != nil {
			return
		}
	}
}

// handleWS upgrades to a WebSocket. The token and loopback host were already
// checked by the middleware; Accept additionally rejects cross-origin upgrades.
func (s *Server) handleWS(w http.ResponseWriter, r *http.Request) {
	c, err := websocket.Accept(w, r, nil)
	if err != nil {
		return // Accept has written the response
	}
	defer c.CloseNow()
	c.SetReadLimit(maxWSMessage)

	s.hub.add(c)
	defer s.hub.remove(c)

	ctx := r.Context()
	for {
		if _, _, err := c.Read(ctx); err != nil {
			return // closed by the client or the server
		}
	}
}
