import { useMemo, type ReactNode } from 'react';
import { parseMarkdownBlocks, type MarkdownBlock } from '../../lib/markdown';
import { CodeBlock } from './blocks/CodeBlock';
import { HtmlBlock } from './blocks/HtmlBlock';
import { ImageBlock } from './blocks/ImageBlock';
import { MermaidBlock } from './blocks/MermaidBlock';
import { SvgBlock } from './blocks/SvgBlock';
import { TableBlock } from './blocks/TableBlock';

interface MarkdownPreviewProps {
  source: string;
  fontSize: number;
}

function renderBlock(block: MarkdownBlock): ReactNode {
  switch (block.kind) {
    case 'html':
      return <HtmlBlock key={block.id} html={block.html} />;
    case 'code':
      return <CodeBlock key={block.id} code={block.code} language={block.language} />;
    case 'mermaid':
      return <MermaidBlock key={block.id} code={block.code} />;
    case 'table':
      return <TableBlock key={block.id} header={block.header} rows={block.rows} />;
    case 'svg':
      return <SvgBlock key={block.id} svg={block.svg} />;
    case 'image':
      return <ImageBlock key={block.id} src={block.src} alt={block.alt} title={block.title} />;
    case 'plain':
      return (
        <pre
          key={block.id}
          className="my-4 overflow-auto rounded-md border bg-muted/30 p-4 font-mono text-xs"
        >
          {block.text}
        </pre>
      );
  }
}

export function MarkdownPreview({ source, fontSize }: MarkdownPreviewProps) {
  const blocks = useMemo(() => parseMarkdownBlocks(source), [source]);

  return (
    <article
      className="prose prose-neutral dark:prose-invert mx-auto max-w-3xl px-6 py-8"
      style={{ fontSize, fontFamily: 'var(--font-reading, inherit)' }}
    >
      {blocks.map(renderBlock)}
    </article>
  );
}
