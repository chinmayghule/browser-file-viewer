import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  TransformComponent,
  TransformWrapper,
  type ReactZoomPanPinchContentRef,
} from 'react-zoom-pan-pinch';
import { Button } from '@/components/ui/button';

const MIN_SCALE = 0.25;
const MAX_SCALE = 8;
const ZOOM_STEP = 0.5;
const WHEEL_STEP = 0.15;
const PAN_STEP = 48;

const TOOLBAR_LABEL = 'Zoom and pan';

interface ZoomButtonProps {
  label: string;
  onClick: () => void;
  children: ReactNode;
}

function ZoomButton({ label, onClick, children }: ZoomButtonProps) {
  return (
    <Button type="button" variant="outline" size="icon-xs" aria-label={label} onClick={onClick}>
      {children}
    </Button>
  );
}

interface ZoomableProps {
  label: string;
  children: ReactNode;
}

/**
 * Zoom/pan surface for the fullscreen overlay. Buttons and the library's
 * keyboard handling cover keyboard users; wheel and pinch work by default.
 */
export function Zoomable({ label, children }: ZoomableProps) {
  const controls = useRef<ReactZoomPanPinchContentRef>(null);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const instance = controls.current;
    if (!instance) return;
    switch (event.key) {
      case 'ArrowLeft':
        instance.panBy(PAN_STEP, 0);
        break;
      case 'ArrowRight':
        instance.panBy(-PAN_STEP, 0);
        break;
      case 'ArrowUp':
        instance.panBy(0, PAN_STEP);
        break;
      case 'ArrowDown':
        instance.panBy(0, -PAN_STEP);
        break;
      case '+':
      case '=':
        instance.zoomIn();
        break;
      case '-':
      case '_':
        instance.zoomOut();
        break;
      case '0':
        instance.resetTransform();
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div
        role="toolbar"
        aria-label={`${label} ${TOOLBAR_LABEL}`}
        className="flex flex-wrap items-center gap-1"
      >
        <ZoomButton label="Zoom in" onClick={() => controls.current?.zoomIn(ZOOM_STEP)}>
          <Plus aria-hidden="true" />
        </ZoomButton>
        <ZoomButton label="Zoom out" onClick={() => controls.current?.zoomOut(ZOOM_STEP)}>
          <Minus aria-hidden="true" />
        </ZoomButton>
        <ZoomButton label="Reset zoom and pan" onClick={() => controls.current?.resetTransform()}>
          <RotateCcw aria-hidden="true" />
        </ZoomButton>
        <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
        <ZoomButton label="Pan left" onClick={() => controls.current?.panBy(PAN_STEP, 0)}>
          <ArrowLeft aria-hidden="true" />
        </ZoomButton>
        <ZoomButton label="Pan right" onClick={() => controls.current?.panBy(-PAN_STEP, 0)}>
          <ArrowRight aria-hidden="true" />
        </ZoomButton>
        <ZoomButton label="Pan up" onClick={() => controls.current?.panBy(0, PAN_STEP)}>
          <ArrowUp aria-hidden="true" />
        </ZoomButton>
        <ZoomButton label="Pan down" onClick={() => controls.current?.panBy(0, -PAN_STEP)}>
          <ArrowDown aria-hidden="true" />
        </ZoomButton>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded-md border bg-background">
        <TransformWrapper
          ref={controls}
          minScale={MIN_SCALE}
          maxScale={MAX_SCALE}
          wheel={{ step: WHEEL_STEP }}
        >
          <TransformComponent
            wrapperStyle={{ width: '100%', height: '100%' }}
            contentStyle={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            wrapperProps={{
              tabIndex: 0,
              role: 'group',
              'aria-label': `${label} zoom and pan canvas`,
              onKeyDown: handleKeyDown,
            }}
          >
            {children}
          </TransformComponent>
        </TransformWrapper>
      </div>
    </div>
  );
}
