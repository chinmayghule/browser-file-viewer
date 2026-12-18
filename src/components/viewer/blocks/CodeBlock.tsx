import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { highlightCode } from '../../../lib/highlight';
import { Block } from './Block';

const LABEL_CODE = 'Code';
const LABEL_WRAP = 'Wrap lines';
const LABEL_COPY = 'Copy code';
const LABEL_COPIED = 'Copied';
/** How long the "Copied" confirmation stays before reverting. */
const COPIED_RESET_MS = 1500;

interface CodeBlockProps {
  code: string;
  language?: string;
}

/** Fenced or indented code with highlighting, copy, wrap toggle, and fullscreen. */
export function CodeBlock({ code, language }: CodeBlockProps) {
  const [wrap, setWrap] = useState(false);
  const [copied, setCopied] = useState(false);
  const highlighted = useMemo(() => highlightCode(code, language), [code, language]);
  const languageClass = language ? ` language-${language}` : '';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), COPIED_RESET_MS);
    } catch {
      // Clipboard access can be denied; the code stays selectable.
    }
  };

  const content = (
    <pre
      className={`m-0 p-3 font-mono text-xs leading-relaxed ${
        wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
      }`}
    >
      <code className={`hljs${languageClass}`} dangerouslySetInnerHTML={{ __html: highlighted }} />
    </pre>
  );

  return (
    <Block
      label={language ? `${LABEL_CODE} · ${language}` : LABEL_CODE}
      toolbar={
        <>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={copied ? LABEL_COPIED : LABEL_COPY}
            title={copied ? LABEL_COPIED : LABEL_COPY}
            onClick={() => void copy()}
          >
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          </Button>
          <Button
            variant="ghost"
            size="xs"
            aria-pressed={wrap}
            onClick={() => setWrap((value) => !value)}
          >
            {LABEL_WRAP}
          </Button>
        </>
      }
      fullscreenContent={content}
    >
      {content}
    </Block>
  );
}
