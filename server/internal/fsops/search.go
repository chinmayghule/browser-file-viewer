package fsops

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
)

// Match is one search hit.
type Match struct {
	Path string `json:"path"`
	Line int    `json:"line"` // 1-based
	Text string `json:"text"`
}

const (
	// MaxSearchFile is the largest file content search reads.
	MaxSearchFile = 5 << 20
	// maxMatchLen truncates long lines in results.
	maxMatchLen = 400
	// scanBufSize is the scanner's initial buffer; maxScanLine is the longest
	// line it accepts before erroring.
	scanBufSize = 64 << 10
	maxScanLine = 1 << 20
)

// ignoredDirs are never watched, listed by search, or reported.
var ignoredDirs = map[string]bool{
	".git":         true,
	"node_modules": true,
	"dist":         true,
	"build":        true,
	"vendor":       true,
	".idea":        true,
	".vscode":      true,
	TrashDir:       true,
}

// IgnoredDir reports whether a directory name is excluded from watching and
// search.
func IgnoredDir(name string) bool { return ignoredDirs[name] }

// Search walks dir (root-relative) and emits matches of query: a
// case-insensitive regular expression, matched literally when it does not
// compile. It stops at limit matches (0 = no limit), when ctx is done, or when
// emit returns an error.
func (r *Root) Search(ctx context.Context, dir, query string, limit int, emit func(Match) error) error {
	base, err := r.Resolve(dir)
	if err != nil {
		return err
	}
	re, err := regexp.Compile("(?i)" + query)
	if err != nil {
		re = regexp.MustCompile("(?i)" + regexp.QuoteMeta(query))
	}

	stop := errors.New("search done")
	count := 0
	walkErr := filepath.WalkDir(base, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil // unreadable entry: skip
		}
		if ctx.Err() != nil {
			return stop
		}
		if d.IsDir() {
			if p != base && IgnoredDir(d.Name()) {
				return filepath.SkipDir
			}
			return nil
		}
		if !d.Type().IsRegular() {
			return nil
		}
		info, err := d.Info()
		if err != nil || info.Size() > MaxSearchFile {
			return nil
		}
		rel, err := filepath.Rel(r.path, p)
		if err != nil {
			return nil
		}
		rel = filepath.ToSlash(rel)

		f, err := os.Open(p)
		if err != nil {
			return nil
		}
		defer f.Close()
		head := make([]byte, binaryProbe)
		n, _ := io.ReadFull(f, head)
		if bytes.IndexByte(head[:n], 0) >= 0 {
			return nil // binary
		}
		scanner := bufio.NewScanner(io.MultiReader(bytes.NewReader(head[:n]), f))
		scanner.Buffer(make([]byte, scanBufSize), maxScanLine)
		for line := 1; scanner.Scan(); line++ {
			text := scanner.Text()
			if !re.MatchString(text) {
				continue
			}
			if len(text) > maxMatchLen {
				text = text[:maxMatchLen]
			}
			if err := emit(Match{Path: rel, Line: line, Text: text}); err != nil {
				return err
			}
			count++
			if limit > 0 && count >= limit {
				return stop
			}
		}
		return nil
	})
	if walkErr == stop {
		return nil
	}
	return walkErr
}
