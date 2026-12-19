import { describe, expect, it } from 'vitest'
import { fileIconKindForPath, isBinaryPath, isMarkdownPath, languageForPath } from './fileKinds'

describe('languageForPath', () => {
  it('maps extensions and special filenames', () => {
    expect(languageForPath('src/app.ts')).toBe('typescript')
    expect(languageForPath('src/app.tsx')).toBe('typescript')
    expect(languageForPath('main.go')).toBe('go')
    expect(languageForPath('Makefile')).toBe('bash')
    expect(languageForPath('Dockerfile')).toBe('bash')
    expect(languageForPath('LICENSE')).toBeUndefined()
  })
})

describe('path categories', () => {
  it('detects markdown and binary paths', () => {
    expect(isMarkdownPath('docs/readme.md')).toBe(true)
    expect(isMarkdownPath('notes.mdx')).toBe(true)
    expect(isMarkdownPath('main.go')).toBe(false)
    expect(isBinaryPath('logo.png')).toBe(true)
    expect(isBinaryPath('app.ts')).toBe(false)
    expect(isBinaryPath('.gitignore')).toBe(false)
  })

  it('picks the icon kind', () => {
    expect(fileIconKindForPath('README.md')).toBe('markdown')
    expect(fileIconKindForPath('main.go')).toBe('code')
    expect(fileIconKindForPath('package.json')).toBe('data')
    expect(fileIconKindForPath('logo.png')).toBe('media')
    expect(fileIconKindForPath('LICENSE')).toBe('text')
  })
})
