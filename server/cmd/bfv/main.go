// Command bfv serves a local code editor for one project directory.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os/exec"
	"runtime"

	"github.com/chinmayghule/browser-file-viewer/server/internal/fsops"
	"github.com/chinmayghule/browser-file-viewer/server/internal/server"
	"github.com/chinmayghule/browser-file-viewer/server/internal/watch"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:0", "listen address (loopback only)")
	open := flag.Bool("open", true, "open the browser after starting")
	flag.Parse()

	dir := "."
	if flag.NArg() > 0 {
		dir = flag.Arg(0)
	}
	root, err := fsops.NewRoot(dir)
	if err != nil {
		log.Fatal(err)
	}

	host, _, err := net.SplitHostPort(*addr)
	if err != nil || !server.IsLoopbackHost(host) {
		log.Fatalf("refusing non-loopback address %q", *addr)
	}
	ln, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatal(err)
	}

	token := server.NewToken()
	url := fmt.Sprintf("http://%s/?token=%s", ln.Addr(), token)
	fmt.Println("bfv serving", root.Path())
	fmt.Println("open", url)
	if *open {
		openBrowser(url)
	}

	srv := server.New(root, token)
	watcher, err := watch.New(root.Path(), func(events []watch.Event) {
		data, err := json.Marshal(map[string]any{"type": "fs", "events": events})
		if err != nil {
			return
		}
		srv.Hub().Broadcast(context.Background(), data)
	})
	if err != nil {
		log.Fatal(err)
	}

	httpSrv := &http.Server{Handler: srv.Handler()}
	err = httpSrv.Serve(ln)
	watcher.Close()
	srv.Close()
	log.Fatal(err)
}

func openBrowser(url string) {
	var name string
	var args []string
	switch runtime.GOOS {
	case "darwin":
		name, args = "open", []string{url}
	case "windows":
		name, args = "rundll32", []string{"url.dll,FileProtocolHandler", url}
	default:
		name, args = "xdg-open", []string{url}
	}
	if cmd := exec.Command(name, args...); cmd.Start() == nil {
		_ = cmd.Process.Release()
	}
}
