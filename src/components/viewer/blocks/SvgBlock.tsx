import { Block } from './Block';

const LABEL_SVG = 'SVG';

interface SvgBlockProps {
  /** Already sanitized with the DOMPurify SVG profile. */
  svg: string;
}

/** Inline SVG block; the markup is sanitized in the markdown parser. */
export function SvgBlock({ svg }: SvgBlockProps) {
  const content = (
    <div
      className="flex items-center justify-center p-3 [&_svg]:h-auto [&_svg]:max-h-[60dvh]"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );

  return (
    <Block
      label={LABEL_SVG}
      zoomable
      fullscreenContent={
        <div
          className="flex items-center justify-center [&_svg]:max-w-none"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      }
    >
      {content}
    </Block>
  );
}
