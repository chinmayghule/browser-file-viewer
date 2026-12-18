package server

import (
	"context"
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
