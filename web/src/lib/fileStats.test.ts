import { describe, expect, it } from 'vitest'
import { getFileStats } from './fileStats'

describe('getFileStats', () => {
  it('counts nothing in empty text', () => {
    expect(getFileStats('')).toEqual({ lines: 0, words: 0, chars: 0 })
  })

  it('counts lines, words and characters', () => {
    expect(getFileStats('one two\nthree')).toEqual({ lines: 2, words: 3, chars: 13 })
  })

  it('treats whitespace-only text as no words', () => {
    expect(getFileStats('  \n\t ')).toEqual({ lines: 2, words: 0, chars: 5 })
  })

  it('counts a trailing newline as an extra line', () => {
    expect(getFileStats('a\n')).toEqual({ lines: 2, words: 1, chars: 2 })
  })

  it('splits on any whitespace run', () => {
    expect(getFileStats('a\t b  c').words).toBe(3)
  })
})
