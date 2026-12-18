/** Inline images are capped by viewport height. */
const INLINE_MAX_HEIGHT = '60dvh';

interface ImageBlockProps {
  /** Sanitized URL from the markdown parser. */
  src: string;
  alt: string;
  title?: string;
}

/** Block-level markdown image, rendered plain so prose styles apply. */
export function ImageBlock({ src, alt, title }: ImageBlockProps) {
  return (
    <img
      src={src}
      alt={alt}
      title={title}
      loading="lazy"
      className="mx-auto max-w-full object-contain"
      style={{ maxHeight: INLINE_MAX_HEIGHT }}
    />
  );
}
