import { Block } from './Block';

const LABEL_IMAGE = 'Image';
/** Inline images are capped by viewport height; fullscreen shows natural size. */
const INLINE_MAX_HEIGHT = '60dvh';

interface ImageBlockProps {
  /** Sanitized URL from the markdown parser. */
  src: string;
  alt: string;
  title?: string;
}

/** Block-level markdown image with the shared chrome. */
export function ImageBlock({ src, alt, title }: ImageBlockProps) {
  return (
    <Block
      label={LABEL_IMAGE}
      contentClassName="w-full"
      fullscreenContent={<img src={src} alt={alt} title={title} className="max-w-none" />}
    >
      <img
        src={src}
        alt={alt}
        title={title}
        loading="lazy"
        className="mx-auto max-w-full object-contain"
        style={{ maxHeight: INLINE_MAX_HEIGHT }}
      />
    </Block>
  );
}
