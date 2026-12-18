import { renderMarkdown } from '../../lib/markdown';

interface MarkdownPreviewProps {
  source: string;
  fontSize: number;
}

export function MarkdownPreview({ source, fontSize }: MarkdownPreviewProps) {
  return (
    <article
      className="markdown-body"
      style={{ fontSize }}
      dangerouslySetInnerHTML={{ __html: renderMarkdown(source) }}
    />
  );
}
