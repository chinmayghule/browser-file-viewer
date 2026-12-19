// Inline SVG icons from Lucide (https://lucide.dev), ISC License, Copyright (c) Lucide Icons and Contributors.
import { fileIconKindForPath, type FileIconKind } from '../lib/fileKinds'

const TONE: Record<FileIconKind, string> = {
  markdown: 'text-[var(--icon-markdown)]',
  code: 'text-[var(--icon-code)]',
  data: 'text-[var(--icon-data)]',
  media: 'text-[var(--icon-media)]',
  text: 'text-[var(--icon-file)]',
}

type Props = {
  path: string
  class?: string
}

/** File glyph tinted by type. Decorative: the file name is always shown nearby. */
export function FileIcon(props: Props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class={`shrink-0 ${TONE[fileIconKindForPath(props.path)]}${props.class ? ` ${props.class}` : ''}`}
      aria-hidden="true"
    >
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="M10 9H8" />
      <path d="M16 13H8" />
      <path d="M16 17H8" />
    </svg>
  )
}

/** Folder glyph, shared by the tree and the quick-open palette. */
export function FolderIcon(props: { class?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class={`shrink-0 text-[var(--dir)] ${props.class ?? 'size-3.5'}`}
      aria-hidden="true"
    >
      <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
    </svg>
  )
}
