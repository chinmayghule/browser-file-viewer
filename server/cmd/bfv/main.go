// Command bfv serves a local code editor; the project root is optional and can
// be switched at runtime from the UI.
package main

import (
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os/exec"
	"runtime"

	"github.com/chinmayghule/browser-file-viewer/server/internal/fsops"
	"github.com/chinmayghule/browser-file-viewer/server/internal/server"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:0", "listen address (loopback only)")
	open := flag.Bool("open", true, "open the browser after starting")
	flag.Parse()

	// No positional directory: start rootless and let the UI pick a folder.
	var root *fsops.Root
	if flag.NArg() > 0 {
		var err error
		root, err = fsops.NewRoot(flag.Arg(0))
		if err != nil {
			log.Fatal(err)
		}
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
	if root != nil {
		fmt.Println("bfv serving", root.Path())
	} else {
		fmt.Println("bfv serving (no project root; pick one in the UI)")
	}
	fmt.Println("open", url)
	if *open {
		openBrowser(url)
	}

	srv, err := server.New(root, token)
	if err != nil {
		log.Fatal(err)
	}

	httpSrv := &http.Server{Handler: srv.Handler()}
	err = httpSrv.Serve(ln)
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
