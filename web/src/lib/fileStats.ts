/** Cheap document statistics for the status bar. Pure text, no editor state. */

export type FileStats = {
  /** Number of lines (a trailing newline opens one more line). */
  lines: number
  /** Whitespace-separated words; blank text counts as zero. */
  words: number
  /** UTF-16 code units, the same number the browser reports for length. */
  chars: number
}

/** Line, word and character counts for a text file. Empty text counts as zero. */
export function getFileStats(text: string): FileStats {
  if (text.length === 0) {
    return { lines: 0, words: 0, chars: 0 }
  }
  const trimmed = text.trim()
  return {
    lines: text.split('\n').length,
    words: trimmed === '' ? 0 : trimmed.split(/\s+/).length,
    chars: text.length,
  }
}
