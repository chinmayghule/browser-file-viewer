import { describe, expect, it } from 'vitest'
import { groupMatches, splitHighlight } from './search'

const match = (path: string, line: number, text = 'hit') => ({ path, line, text })

describe('groupMatches', () => {
  it('groups by file in first-seen order and keeps the flat index', () => {
    const groups = groupMatches([match('b.ts', 2), match('a.ts', 1), match('b.ts', 9)])
    expect(groups.map((g) => g.path)).toEqual(['b.ts', 'a.ts'])
    expect(groups[0].matches.map((m) => [m.match.line, m.index])).toEqual([
      [2, 0],
      [9, 2],
    ])
    expect(groups[1].matches[0].index).toBe(1)
  })

  it('returns nothing for no matches', () => {
    expect(groupMatches([])).toEqual([])
  })
})

describe('splitHighlight', () => {
  it('marks every occurrence, case-insensitively', () => {
    expect(splitHighlight('Needle and needle', 'needle')).toEqual([
      { text: 'Needle', hit: true },
      { text: ' and ', hit: false },
      { text: 'needle', hit: true },
    ])
  })

  it('falls back to literal matching for an invalid regex', () => {
    expect(splitHighlight('a (b) c', 'a (b')).toEqual([
      { text: 'a (b', hit: true },
      { text: ') c', hit: false },
    ])
  })

  it('uses the regex rule when the query compiles', () => {
    expect(splitHighlight('one 1 two 22', '\\d+')).toEqual([
      { text: 'one ', hit: false },
      { text: '1', hit: true },
      { text: ' two ', hit: false },
      { text: '22', hit: true },
    ])
  })

  it('returns the whole text for an empty query or no match', () => {
    expect(splitHighlight('plain', '')).toEqual([{ text: 'plain', hit: false }])
    expect(splitHighlight('plain', 'zzz')).toEqual([{ text: 'plain', hit: false }])
  })

  it('does not loop on a zero-length regex', () => {
    expect(splitHighlight('abc', 'x*')).toEqual([{ text: 'abc', hit: false }])
  })
})
