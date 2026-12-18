import type { ViewerProps } from '../../lib/types';
import { isBinaryPath, isMarkdownPath, languageForPath } from '../../lib/highlight';
import { CodeView } from './CodeView';
import { MarkdownPreview } from './MarkdownPreview';
import './viewer.css';

export function Viewer({
  path,
  content,
  mode,
  fontSize,
  wordWrap,
  onToggleMode,
  onFontSizeDelta,
}: ViewerProps) {
  const markdown = isMarkdownPath(path);
  const binary = isBinaryPath(path);
  const showPreview = markdown && mode === 'preview';

  return (
    <div className="viewer">
      <header className="viewer-toolbar">
        <span className="viewer-path" title={path}>
          {path}
        </span>
        {markdown && (
          <button
            type="button"
            className="viewer-mode-toggle"
            aria-pressed={mode === 'preview'}
            onClick={onToggleMode}
          >
            Preview
          </button>
        )}
        {onFontSizeDelta && (
          <div className="viewer-font-controls">
            <button
              type="button"
              className="viewer-font-button"
              aria-label="Decrease font size"
              onClick={() => onFontSizeDelta(-1)}
            >
              A-
            </button>
            <button
              type="button"
              className="viewer-font-button"
              aria-label="Increase font size"
              onClick={() => onFontSizeDelta(1)}
            >
              A+
            </button>
          </div>
        )}
      </header>
      <div className="viewer-content">
        {binary ? (
          <div className="viewer-binary" role="note">
            Binary file - preview not available.
          </div>
        ) : showPreview ? (
          <MarkdownPreview source={content} fontSize={fontSize} />
        ) : (
          <CodeView
            code={content}
            language={languageForPath(path)}
            fontSize={fontSize}
            wordWrap={wordWrap}
          />
        )}
      </div>
    </div>
  );
}
