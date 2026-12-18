import { describe, expect, it } from 'vitest';
import { isTypeScriptWorkerLabel, lspLanguageFor } from './languages';

describe('lspLanguageFor', () => {
  it('maps the TS/JS family to Monaco languages', () => {
    expect(lspLanguageFor('typescript')?.monacoLanguageId).toBe('typescript');
    expect(lspLanguageFor('javascript')?.monacoLanguageId).toBe('javascript');
    expect(lspLanguageFor('tsx')).toEqual({
      monacoLanguageId: 'typescript',
      fallbackFileName: 'untitled.tsx',
    });
    expect(lspLanguageFor('jsx')?.monacoLanguageId).toBe('javascript');
  });

  it('leaves other languages to the static highlighter', () => {
    expect(lspLanguageFor('python')).toBeUndefined();
    expect(lspLanguageFor('markdown')).toBeUndefined();
    expect(lspLanguageFor(undefined)).toBeUndefined();
  });
});

describe('isTypeScriptWorkerLabel', () => {
  it('matches only the TS and JS worker labels', () => {
    expect(isTypeScriptWorkerLabel('typescript')).toBe(true);
    expect(isTypeScriptWorkerLabel('javascript')).toBe(true);
    expect(isTypeScriptWorkerLabel('editorWorkerService')).toBe(false);
  });
});
