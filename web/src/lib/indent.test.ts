import { describe, expect, it } from 'vitest'
import { DEFAULT_INDENT, detectIndent, effectiveIndent, indentLabel } from './indent'

describe('detectIndent', () => {
  it('detects two-space indentation', () => {
    expect(detectIndent('function a() {\n  return 1\n}\n')).toEqual({ style: 'spaces', size: 2 })
  })

  it('detects four-space indentation from nested lines', () => {
    expect(detectIndent('if (a) {\n    b()\n    if (c) {\n        d()\n    }\n}\n')).toEqual({ style: 'spaces', size: 4 })
  })

  it('uses the gcd when indents are multiples of the width', () => {
    expect(detectIndent('a\n    b\n        c\n')).toEqual({ style: 'spaces', size: 4 })
    expect(detectIndent('a\n  b\n      c\n')).toEqual({ style: 'spaces', size: 2 })
  })

  it('detects tab indentation', () => {
    expect(detectIndent('func a() {\n\treturn 1\n}\n')).toEqual({ style: 'tabs', size: 4 })
  })

  it('prefers spaces when most lines use them', () => {
    expect(detectIndent('a\n  b\n  c\n\td\n')).toEqual({ style: 'spaces', size: 2 })
  })

  it('falls back when there is no indentation or the width is odd', () => {
    expect(detectIndent('one\ntwo\n')).toEqual(DEFAULT_INDENT)
    expect(detectIndent('a\n b\n   c\n')).toEqual({ style: 'spaces', size: 2 })
  })

  it('ignores blank lines and trailing whitespace', () => {
    expect(detectIndent('a\n    \n    b\n')).toEqual({ style: 'spaces', size: 4 })
  })
})

describe('effectiveIndent', () => {
  const auto = { indentStyle: 'auto', indentSize: 'auto' } as const
  const doc = 'a\n    b\n'

  it('uses the detected values while both settings are auto', () => {
    expect(effectiveIndent(doc, auto)).toEqual({ style: 'spaces', size: 4 })
  })

  it('lets each explicit setting override detection', () => {
    expect(effectiveIndent(doc, { indentStyle: 'tabs', indentSize: 'auto' })).toEqual({ style: 'tabs', size: 4 })
    expect(effectiveIndent(doc, { indentStyle: 'auto', indentSize: 8 })).toEqual({ style: 'spaces', size: 8 })
    expect(effectiveIndent(doc, { indentStyle: 'tabs', indentSize: 2 })).toEqual({ style: 'tabs', size: 2 })
  })
})

describe('indentLabel', () => {
  it('names the style and width', () => {
    expect(indentLabel({ style: 'spaces', size: 2 })).toBe('Spaces: 2')
    expect(indentLabel({ style: 'tabs', size: 4 })).toBe('Tabs: 4')
  })
})
