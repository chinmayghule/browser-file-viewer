# Build the web app, embed it into the Go binary, and build bfv.
.PHONY: web server run

web:
	cd web && pnpm install && pnpm build

server: web
	rm -rf server/internal/assets/dist
	mkdir -p server/internal/assets/dist
	cp -r web/dist/. server/internal/assets/dist/
	cd server && go build -o ../bfv ./cmd/bfv

run: server
	./bfv .
