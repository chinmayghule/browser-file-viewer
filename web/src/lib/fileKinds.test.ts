import { describe, expect, it } from 'vitest'
import {
  fileIconKindForPath,
  isBinaryPath,
  isImagePath,
  isMarkdownPath,
  isRasterImagePath,
  isSvgPath,
  languageForPath,
} from './fileKinds'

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

  it('detects image paths and splits the text (SVG) from the raster ones', () => {
    for (const path of ['icon.svg', 'a/b/photo.png', 'x.JPG', 'x.jpeg', 'x.gif', 'x.webp', 'x.avif', 'x.ico']) {
      expect(isImagePath(path)).toBe(true)
    }
    expect(isImagePath('README.md')).toBe(false)
    expect(isImagePath('main.go')).toBe(false)
    expect(isImagePath('svg')).toBe(false)
    expect(isSvgPath('icon.svg')).toBe(true)
    expect(isSvgPath('icon.png')).toBe(false)
    expect(isRasterImagePath('icon.png')).toBe(true)
    expect(isRasterImagePath('icon.svg')).toBe(false)
    expect(isRasterImagePath('main.go')).toBe(false)
  })

  it('picks the icon kind', () => {
    expect(fileIconKindForPath('README.md')).toBe('markdown')
    expect(fileIconKindForPath('main.go')).toBe('code')
    expect(fileIconKindForPath('package.json')).toBe('data')
    expect(fileIconKindForPath('logo.png')).toBe('media')
    expect(fileIconKindForPath('LICENSE')).toBe('text')
  })
})
