import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { highlightCode } from '../../../lib/highlight';
import { Block } from './Block';

const LABEL_CODE = 'Code';
const LABEL_WRAP = 'Wrap lines';

interface CodeBlockProps {
  code: string;
  language?: string;
}

/** Fenced or indented code with highlighting, a wrap toggle, and fullscreen. */
export function CodeBlock({ code, language }: CodeBlockProps) {
  const [wrap, setWrap] = useState(false);
  const highlighted = useMemo(() => highlightCode(code, language), [code, language]);
  const languageClass = language ? ` language-${language}` : '';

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
        <Button
          variant="ghost"
          size="xs"
          aria-pressed={wrap}
          onClick={() => setWrap((value) => !value)}
        >
          {LABEL_WRAP}
        </Button>
      }
      fullscreenContent={content}
    >
      {content}
    </Block>
  );
}
