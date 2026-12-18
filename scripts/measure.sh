#!/bin/sh
# Measure bfv's idle footprint (RSS + CPU) from /proc.
# POSIX sh; no dependencies beyond /proc, awk/sed-class coreutils.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
BIN=${1:-"$ROOT/bfv"}

if [ ! -x "$BIN" ]; then
	echo "measure: no executable binary at: $BIN" >&2
	echo "usage: $0 [path-to-bfv]" >&2
	exit 1
fi
BIN=$(CDPATH= cd -- "$(dirname -- "$BIN")" && pwd)/$(basename -- "$BIN")

HZ=$(getconf CLK_TCK 2>/dev/null || true)
case ${HZ:-} in
'' | *[!0-9]*) HZ=100 ;;
esac

WORK=$(mktemp -d) || {
	echo "measure: mktemp -d failed" >&2
	exit 1
}
SERVED="$WORK/served"
LOG="$WORK/server.log"
mkdir "$SERVED"
PID=

cleanup() {
	if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; then
		kill "$PID" 2>/dev/null || true
		wait "$PID" 2>/dev/null || true
	fi
	rm -rf "$WORK"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Serve a throwaway directory on a random loopback port.
# -open=false keeps the browser out of the measurement.
"$BIN" -addr 127.0.0.1:0 -open=false "$SERVED" >"$LOG" 2>&1 &
PID=$!

sleep 2
if ! kill -0 "$PID" 2>/dev/null; then
	echo "measure: bfv exited during startup:" >&2
	cat "$LOG" >&2 || true
	exit 1
fi

read_rss_kb() {
	awk '/^VmRSS:/ { print $2; found = 1 } END { exit found ? 0 : 1 }' "/proc/$PID/status"
}
read_ticks() {
	# Field 14+15 (utime+stime) after dropping "pid (comm) ".
	awk '{ sub(/^.*\) /, ""); print $12 + $13 }' "/proc/$PID/stat"
}
now() {
	awk '{ print $1 }' /proc/uptime
}

RSS1=$(read_rss_kb) || {
	echo "measure: cannot read RSS from /proc/$PID/status" >&2
	exit 1
}
T1=$(read_ticks)
U1=$(now)

sleep 5
if ! kill -0 "$PID" 2>/dev/null; then
	echo "measure: bfv exited while idling:" >&2
	cat "$LOG" >&2 || true
	exit 1
fi

RSS2=$(read_rss_kb) || {
	echo "measure: cannot read RSS from /proc/$PID/status" >&2
	exit 1
}
T2=$(read_ticks)
U2=$(now)

awk -v rss1="$RSS1" -v rss2="$RSS2" -v t1="$T1" -v t2="$T2" \
	-v u1="$U1" -v u2="$U2" -v hz="$HZ" -v bin="$BIN" -v served="$SERVED" '
BEGIN {
	ticks = t2 - t1
	elapsed = u2 - u1
	cpu = (elapsed > 0) ? (ticks / hz) / elapsed * 100 : 0
	print "bfv idle footprint"
	printf "  binary:   %s\n", bin
	printf "  serves:   %s\n", served
	printf "  RSS:      %.1f MB after 2s, %.1f MB after 5s idle\n", rss1 / 1024, rss2 / 1024
	printf "  idle CPU: %.1f%% (%.0f ticks over %.2fs)\n", cpu, ticks, elapsed
}'
