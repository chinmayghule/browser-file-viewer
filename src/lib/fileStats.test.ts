import { describe, expect, it } from 'vitest';
import { getFileStats } from './fileStats';

describe('getFileStats', () => {
  it('returns zeros for empty text', () => {
    expect(getFileStats('')).toEqual({ lines: 0, words: 0, chars: 0 });
  });

  it('counts a single line', () => {
    expect(getFileStats('hello world')).toEqual({ lines: 1, words: 2, chars: 11 });
  });

  it('counts lines by newline', () => {
    expect(getFileStats('a\nb\nc')).toEqual({ lines: 3, words: 3, chars: 5 });
  });

  it('counts a trailing newline as another line', () => {
    expect(getFileStats('a\n').lines).toBe(2);
  });

  it('treats whitespace-only text as zero words', () => {
    expect(getFileStats('   \n\t ')).toEqual({ lines: 2, words: 0, chars: 6 });
  });

  it('splits words on any whitespace', () => {
    expect(getFileStats('one\ttwo   three').words).toBe(3);
  });

  it('counts unicode by code unit for chars', () => {
    const text = 'héllo 😀';
    expect(getFileStats(text)).toEqual({ lines: 1, words: 2, chars: 8 });
  });
});
