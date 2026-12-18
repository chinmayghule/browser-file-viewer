import { highlightCode } from '../../lib/highlight';
import { lspLanguageFor } from '../../lib/lsp/languages';
import { useViewerStore } from '../../state/store';
import { LspCodeEditor } from './LspCodeEditor';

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

/** Highlight.js view for every language without LSP support. */
function StaticCodeView({ code, language, fontSize, wordWrap }: CodeViewProps) {
  const lines = lineCount(code);
  const gutter = Array.from({ length: lines }, (_, index) => index + 1).join('\n');
  return (
    <div
      className={`code-view flex min-h-full items-start font-mono leading-relaxed${
        wordWrap ? ' code-view--wrap' : ''
      }`}
      style={{ fontSize }}
    >
      <div className="code-view-gutter sticky left-0 shrink-0 border-r bg-muted/50 px-3 py-4 text-right whitespace-pre text-muted-foreground select-none">
        {gutter}
      </div>
      <pre
        className={`min-w-0 flex-1 p-4 tab-2 ${
          wordWrap ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'whitespace-pre'
        }`}
      >
        <code
          className="hljs"
          // Highlight.js output is escaped; highlightCode falls back to escaped text.
          dangerouslySetInnerHTML={{ __html: highlightCode(code, language) }}
        />
      </pre>
    </div>
  );
}

export function CodeView(props: CodeViewProps) {
  const activePath = useViewerStore((state) => state.activePath);
  const lspEnabled = useViewerStore((state) => state.settings.lspEnabled);
  const lspLanguage = lspEnabled ? lspLanguageFor(props.language) : null;

  if (!lspLanguage) return <StaticCodeView {...props} />;

  return (
    <LspCodeEditor
      code={props.code}
      language={lspLanguage}
      path={activePath}
      fontSize={props.fontSize}
      wordWrap={props.wordWrap}
      fallback={<StaticCodeView {...props} />}
    />
  );
}
