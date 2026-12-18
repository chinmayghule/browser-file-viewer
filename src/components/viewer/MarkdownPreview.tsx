import { renderMarkdown } from '../../lib/markdown';

interface MarkdownPreviewProps {
  source: string;
  fontSize: number;
}

export function MarkdownPreview({ source, fontSize }: MarkdownPreviewProps) {
  return (
    <article
      className="prose prose-neutral dark:prose-invert mx-auto max-w-3xl px-6 py-8"
      style={{ fontSize, fontFamily: 'var(--font-reading, inherit)' }}
      dangerouslySetInnerHTML={{ __html: renderMarkdown(source) }}
    />
  );
}
