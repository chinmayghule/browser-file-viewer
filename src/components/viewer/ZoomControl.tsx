import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FILE_ZOOM_MAX, FILE_ZOOM_MIN } from '../../state/store';

export interface ZoomControlProps {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomChange: (zoom: number) => void;
}

/** Per-file zoom: [+ ] [ 75% ] [-], percentage editable in place. */
export function ZoomControl({
  zoom,
  onZoomIn,
  onZoomOut,
  onZoomChange,
}: ZoomControlProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const percent = Math.round(zoom * 100);

  const commit = () => {
    const value = Number.parseInt(draft, 10);
    if (Number.isFinite(value)) onZoomChange(value / 100);
    setEditing(false);
  };

  return (
    <div
      className="flex items-center rounded-md border bg-muted/40"
      role="group"
      aria-label="File zoom"
    >
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="Zoom in"
        title="Zoom in"
        disabled={zoom >= FILE_ZOOM_MAX}
        onClick={onZoomIn}
      >
        <Plus />
      </Button>
      {editing ? (
        <input
          className="h-5 w-11 rounded-sm border bg-background px-1 text-center font-mono text-2xs tabular-nums outline-none focus-visible:border-ring"
          aria-label="Zoom percentage"
          inputMode="numeric"
          value={draft}
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === 'Enter') commit();
            else if (event.key === 'Escape') setEditing(false);
          }}
        />
      ) : (
        <button
          type="button"
          className="h-5 w-11 rounded-sm text-center font-mono text-2xs tabular-nums hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          aria-label={`Zoom ${percent}%, click to edit`}
          title={`Zoom ${percent}% (click to edit, ${Math.round(FILE_ZOOM_MIN * 100)}-${Math.round(FILE_ZOOM_MAX * 100)}%)`}
          onClick={() => {
            setDraft(String(percent));
            setEditing(true);
          }}
        >
          {percent}%
        </button>
      )}
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="Zoom out"
        title="Zoom out"
        disabled={zoom <= FILE_ZOOM_MIN}
        onClick={onZoomOut}
      >
        <Minus />
      </Button>
    </div>
  );
}
