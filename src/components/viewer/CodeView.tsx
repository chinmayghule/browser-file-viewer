import { highlightCode } from '../../lib/highlight';

interface CodeViewProps {
  code: string;
  language?: string;
  fontSize: number;
  wordWrap: boolean;
}

function lineCount(code: string): number {
  if (code.length === 0) return 1;
  let count = 1;
  for (let index = 0; index < code.length; index += 1) {
    if (code.charCodeAt(index) === 10) count += 1;
  }
  return code.endsWith('\n') ? count - 1 : count;
}

export function CodeView({ code, language, fontSize, wordWrap }: CodeViewProps) {
  const lines = lineCount(code);
  const gutter = Array.from({ length: lines }, (_, index) => index + 1).join('\n');
  return (
    <div
      className={`code-view${wordWrap ? ' code-view--wrap' : ''}`}
      style={{ fontSize }}
    >
      <div className="code-view-gutter" aria-hidden="true">
        {gutter}
      </div>
      <pre className="code-view-pre">
        <code
          className="hljs"
          // Highlight.js output is escaped; highlightCode falls back to escaped text.
          dangerouslySetInnerHTML={{ __html: highlightCode(code, language) }}
        />
      </pre>
    </div>
  );
}
