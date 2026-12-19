import { describe, expect, it } from 'vitest'
import { fuzzyMatch, highlightSegments, matchPositions, rankEntries, splitPathPositions } from './fuzzy'

const paths = (entries: { entry: { path: string } }[]) => entries.map((e) => e.entry.path)

describe('fuzzyMatch', () => {
  it('matches a subsequence, case-insensitively', () => {
    expect(fuzzyMatch('appmod', 'backend/src/app.module.ts')).not.toBeNull()
    expect(fuzzyMatch('APPMOD', 'backend/src/app.module.ts')).not.toBeNull()
    expect(fuzzyMatch('zzz', 'backend/src/app.module.ts')).toBeNull()
  })

  it('rejects characters out of order', () => {
    expect(fuzzyMatch('ts.eludom', 'app.module.ts')).toBeNull()
  })

  it('returns positions that point at the matched characters', () => {
    const path = 'backend/src/app.module.ts'
    const result = fuzzyMatch('appmodule', path)
    expect(result).not.toBeNull()
    const hit = result!.positions.map((i) => path[i]).join('')
    expect(hit).toBe('appmodule')
    expect(result!.positions).toEqual([...result!.positions].sort((a, b) => a - b))
  })

  it('prefers a tight match over a scattered one', () => {
    const tight = fuzzyMatch('module', 'src/app.module.ts')!
    const scattered = fuzzyMatch('module', 'm/o/d/u/l/e.ts')!
    expect(tight.score).toBeGreaterThan(scattered.score)
  })
})

describe('matchPositions', () => {
  it('is empty when the query does not match', () => {
    expect(matchPositions('nope', 'a.ts')).toEqual([])
  })
})

describe('rankEntries', () => {
  const entries = [
    { path: 'apps/module.ts' },
    { path: 'backend/src/app.module.ts' },
    { path: 'docs/app.module.md' },
    { path: 'src/state/store.ts' },
    { path: 'src/send/to/other/reply.ts' },
    { path: 'src', dir: true },
  ]

  it('returns nothing for an empty query or no limit', () => {
    expect(rankEntries(entries, '', 10)).toEqual([])
    expect(rankEntries(entries, '   ', 10)).toEqual([])
    expect(rankEntries(entries, 'app', 0)).toEqual([])
  })

  it('ranks a file-name hit above a path-only hit', () => {
    const ranked = rankEntries([{ path: 'apps/module.ts' }, { path: 'backend/src/app.module.ts' }], 'appmod', 10)
    expect(ranked[0].entry.path).toBe('backend/src/app.module.ts')
  })

  it('ranks consecutive characters above scattered ones', () => {
    const ranked = paths(rankEntries(entries, 'store', 10))
    expect(ranked.indexOf('src/state/store.ts')).toBeLessThan(ranked.indexOf('src/send/to/other/reply.ts'))
  })

  it('matches folders too', () => {
    expect(paths(rankEntries(entries, 'src', 10))).toContain('src')
  })

  it('caps the result list', () => {
    expect(rankEntries(entries, 's', 3)).toHaveLength(3)
  })

  it('carries highlight positions per result', () => {
    const [first] = rankEntries(entries, 'app.module', 1)
    expect(first.positions.length).toBe('app.module'.length)
  })

  it('stays fast on a 35k-entry index', () => {
    const big = Array.from({ length: 35_000 }, (_, i) => ({
      path: `packages/pkg-${i % 400}/src/feature-${i}/app.module.${i % 7 === 0 ? 'ts' : 'js'}`,
    }))
    const start = performance.now()
    const ranked = rankEntries(big, 'appmod', 50)
    const elapsed = performance.now() - start
    expect(ranked).toHaveLength(50)
    expect(ranked[0].entry.path).toContain('app.module')
    // Generous bound: the point is that a keystroke is not a freeze.
    expect(elapsed).toBeLessThan(1000)
  })
})

describe('splitPathPositions', () => {
  it('splits absolute positions into name and directory indices', () => {
    // "src/app.ts": name starts at 4.
    expect(splitPathPositions([0, 2, 4, 5], 4)).toEqual({ dir: [0, 2], name: [0, 1] })
  })

  it('keeps every position on one side when the match is contained', () => {
    expect(splitPathPositions([], 4)).toEqual({ dir: [], name: [] })
    expect(splitPathPositions([5], 4)).toEqual({ dir: [], name: [1] })
  })
})

describe('highlightSegments', () => {
  it('splits text into matched and unmatched runs', () => {
    expect(highlightSegments('app.module.ts', [0, 1, 2])).toEqual([
      { text: 'app', hit: true },
      { text: '.module.ts', hit: false },
    ])
  })

  it('honors an offset into the full path', () => {
    expect(highlightSegments('src', [8], 6)).toEqual([
      { text: 'sr', hit: false },
      { text: 'c', hit: true },
    ])
  })

  it('returns the whole text when nothing matched', () => {
    expect(highlightSegments('plain.ts', [])).toEqual([{ text: 'plain.ts', hit: false }])
  })
})
