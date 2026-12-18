import { Block } from './Block';

const LABEL_HTML = 'HTML';

interface HtmlBlockProps {
  /** Sanitized HTML from the markdown parser. */
  html: string;
}

/** Raw HTML block from markdown, already sanitized. */
export function HtmlBlock({ html }: HtmlBlockProps) {
  return (
    <Block label={LABEL_HTML} contentClassName="w-full">
      <div className="p-3 text-sm" dangerouslySetInnerHTML={{ __html: html }} />
    </Block>
  );
}
