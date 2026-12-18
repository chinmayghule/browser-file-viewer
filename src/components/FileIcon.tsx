import { FileText } from 'lucide-react';
import { fileIconKindForPath, type FileIconKind } from '../lib/highlight';

const FILE_ICON_TONE: Record<FileIconKind, string> = {
  markdown: 'text-icon-markdown',
  code: 'text-icon-code',
  data: 'text-icon-data',
  media: 'text-icon-media',
  text: 'text-icon-file',
};

export interface FileIconProps {
  path: string;
  className?: string;
}

/** File glyph tinted by file type. Decorative: name the file in text nearby. */
export function FileIcon({ path, className }: FileIconProps) {
  const kind = fileIconKindForPath(path);
  return (
    <FileText
      className={`shrink-0 ${FILE_ICON_TONE[kind]}${className ? ` ${className}` : ''}`}
      aria-hidden="true"
    />
  );
}
