package fsops

import (
	"context"
	"testing"
)

func TestSearchFindsMatches(t *testing.T) {
	r, dir := newTestRoot(t)
	write(t, dir, "a.txt", "first\nhas Needle here\n")
	write(t, dir, "sub/b.go", "package b\n// needle too\n")
	write(t, dir, "node_modules/dep.js", "needle in vendor dir\n")
	write(t, dir, ".git/config", "needle in git\n")
	write(t, dir, "bin.dat", "needle\x00binary")

	var got []Match
	err := r.Search(context.Background(), "", "needle", 0, func(m Match) error {
		got = append(got, m)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 {
		t.Fatalf("matches = %+v, want 2", got)
	}
	if got[0].Path != "a.txt" || got[0].Line != 2 {
		t.Fatalf("first = %+v", got[0])
	}
}

func TestSearchRegexFallbackAndLimit(t *testing.T) {
	r, dir := newTestRoot(t)
	write(t, dir, "a.txt", "abc 1\nabc 2\nabc 3\n")

	var got []Match
	err := r.Search(context.Background(), "", "abc \\d", 2, func(m Match) error {
		got = append(got, m)
		return nil
	})
	if err != nil || len(got) != 2 {
		t.Fatalf("regex search = %v, %v; want 2 matches", got, err)
	}

	got = nil
	// An invalid regex is matched literally.
	if err := r.Search(context.Background(), "", "abc (", 0, func(m Match) error {
		got = append(got, m)
		return nil
	}); err != nil || len(got) != 0 {
		t.Fatalf("literal fallback = %v, %v; want none", got, err)
	}
}

func TestSearchCancel(t *testing.T) {
	r, dir := newTestRoot(t)
	write(t, dir, "a.txt", "x\n")
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := r.Search(ctx, "", "x", 0, func(Match) error { return nil }); err != nil {
		t.Fatalf("canceled search = %v, want nil", err)
	}
}
