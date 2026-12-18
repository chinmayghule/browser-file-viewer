interface HtmlBlockProps {
  /** Sanitized HTML from the markdown parser. */
  html: string;
}

/**
 * Ordinary markdown content (paragraphs, lists, headings). No chrome: the
 * surrounding prose styles handle spacing and typography.
 */
export function HtmlBlock({ html }: HtmlBlockProps) {
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
