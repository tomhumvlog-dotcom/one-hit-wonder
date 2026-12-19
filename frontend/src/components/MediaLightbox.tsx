import { Camera, ChevronLeft, ChevronRight, EyeOff, Maximize2, Minimize2, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Media } from '../types';
import { AIImageBadge } from './AIImageBadge';

type Props = {
  items: Media[];
  index: number;
  authorName: string;
  revealedMedia: Record<string, boolean>;
  onReveal: (mediaId: string) => void;
  onIndexChange: (nextIndex: number) => void;
  onClose: () => void;
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.5;

export function MediaLightbox({
  items,
  index,
  authorName,
  revealedMedia,
  onReveal,
  onIndexChange,
  onClose,
}: Props) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const dragStart = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const safeIndex = Math.max(0, Math.min(index, items.length - 1));
  const current = items[safeIndex];
  const hasMultiple = items.length > 1;
  const isVideo = current?.mime_type.startsWith('video/');
  const isSensitive = current?.safety_label === 'nsfw' || current?.safety_label === 'nsfl';
  const isHidden = Boolean(current && isSensitive && !revealedMedia[current.id]);

  const resetZoom = useCallback(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const step = useCallback(
    (direction: -1 | 1) => {
      if (!hasMultiple) return;
      resetZoom();
      onIndexChange((safeIndex + direction + items.length) % items.length);
    },
    [hasMultiple, items.length, onIndexChange, resetZoom, safeIndex],
  );

  const zoomIn = useCallback(() => {
    if (isVideo) return;
    setZoom((currentZoom) => Math.min(MAX_ZOOM, +(currentZoom + ZOOM_STEP).toFixed(2)));
  }, [isVideo]);

  const zoomOut = useCallback(() => {
    if (isVideo) return;
    setZoom((currentZoom) => {
      const next = Math.max(MIN_ZOOM, +(currentZoom - ZOOM_STEP).toFixed(2));
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  }, [isVideo]);

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be unavailable in some embedded/browser contexts.
    }
  }, []);

  useEffect(() => {
    resetZoom();
  }, [safeIndex, resetZoom]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        step(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        step(1);
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        zoomIn();
      } else if (event.key === '-') {
        event.preventDefault();
        zoomOut();
      } else if (event.key === '0') {
        event.preventDefault();
        resetZoom();
      }
    };

    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [onClose, resetZoom, step, zoomIn, zoomOut]);

  if (!current) return null;

  return createPortal(
    <div
      ref={containerRef}
      className="media-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`Xem tệp ${safeIndex + 1} trên ${items.length}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="lightbox-topbar">
        <div className="lightbox-topbar-group">
          <button
            type="button"
            className="lightbox-tool-btn"
            onClick={onClose}
            aria-label="Đóng trình xem ảnh"
            title="Đóng (Esc)"
          >
            <X size={21} />
          </button>
          <span className="lightbox-brand" aria-hidden="true">
            <Camera size={18} />
          </span>
          {hasMultiple && (
            <span className="lightbox-counter">
              {safeIndex + 1} / {items.length}
            </span>
          )}
        </div>

        <div className="lightbox-topbar-group">
          {!isVideo && (
            <>
              <button
                type="button"
                className="lightbox-tool-btn"
                onClick={zoomIn}
                disabled={zoom >= MAX_ZOOM}
                aria-label="Phóng to"
                title="Phóng to (+)"
              >
                <ZoomIn size={19} />
              </button>
              <button
                type="button"
                className="lightbox-tool-btn"
                onClick={zoomOut}
                disabled={zoom <= MIN_ZOOM}
                aria-label="Thu nhỏ"
                title="Thu nhỏ (-)"
              >
                <ZoomOut size={19} />
              </button>
              {zoom > 1 && (
                <button
                  type="button"
                  className="lightbox-tool-btn lightbox-zoom-pill"
                  onClick={resetZoom}
                  aria-label="Đặt lại kích thước"
                  title="Đặt lại (0)"
                >
                  <RotateCcw size={14} />
                  <span>{Math.round(zoom * 100)}%</span>
                </button>
              )}
            </>
          )}
          <button
            type="button"
            className="lightbox-tool-btn"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
            title={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
          >
            {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
        </div>
      </div>

      {hasMultiple && (
        <button
          type="button"
          className="viewer-arrow previous"
          onClick={() => step(-1)}
          aria-label="Ảnh trước"
          title="Ảnh trước (←)"
        >
          <ChevronLeft size={30} />
        </button>
      )}

      <div
        className={`lightbox-stage ${zoom > 1 ? 'is-zoomed' : ''} ${dragging ? 'is-dragging' : ''}`}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            onClose();
            return;
          }
          if (zoom > 1 && !isVideo) {
            event.preventDefault();
            setDragging(true);
            dragStart.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
          }
        }}
        onMouseMove={(event) => {
          if (!dragging || !dragStart.current) return;
          setOffset({
            x: dragStart.current.ox + (event.clientX - dragStart.current.x),
            y: dragStart.current.oy + (event.clientY - dragStart.current.y),
          });
        }}
        onMouseUp={() => {
          setDragging(false);
          dragStart.current = null;
        }}
        onMouseLeave={() => {
          setDragging(false);
          dragStart.current = null;
        }}
        onWheel={(event) => {
          if (isVideo) return;
          if (event.deltaY < 0) zoomIn();
          else zoomOut();
        }}
      >
        {isVideo ? (
          <video className="media-lightbox-content" src={current.url} controls autoPlay />
        ) : (
          <div className="lightbox-image-wrap">
            <img
              className={`media-lightbox-content ${isHidden ? 'is-blurred' : ''}`}
              src={current.url}
              alt={`Ảnh ${authorName}, ${safeIndex + 1}`}
              draggable={false}
              style={{
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom})`,
              }}
              onDoubleClick={() => {
                if (zoom > 1) resetZoom();
                else setZoom(2);
              }}
            />
            {isHidden && (
              <button
                type="button"
                className="media-sensitive-overlay"
                onClick={() => onReveal(current.id)}
              >
                <EyeOff size={24} />
                <b>{current.safety_label === 'nsfl' ? 'Nội dung có thể bạo lực' : 'Nội dung có thể nhạy cảm'}</b>
                <span>Nhấn để hiển thị ảnh</span>
              </button>
            )}
          </div>
        )}
        {current.is_ai_generated === true && (
          <div className="lightbox-ai-badge">
            <AIImageBadge result />
          </div>
        )}
      </div>

      {hasMultiple && (
        <button
          type="button"
          className="viewer-arrow next"
          onClick={() => step(1)}
          aria-label="Ảnh tiếp theo"
          title="Ảnh tiếp theo (→)"
        >
          <ChevronRight size={30} />
        </button>
      )}

      {hasMultiple && (
        <div className="lightbox-thumbs" role="tablist" aria-label="Danh sách ảnh trong bài viết">
          {items.map((item, thumbIndex) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={thumbIndex === safeIndex}
              className={`lightbox-thumb ${thumbIndex === safeIndex ? 'active' : ''}`}
              onClick={() => {
                resetZoom();
                onIndexChange(thumbIndex);
              }}
              aria-label={`Chọn tệp ${thumbIndex + 1}`}
            >
              {item.mime_type.startsWith('video/') ? (
                <video src={item.url} muted playsInline preload="metadata" />
              ) : (
                <img src={item.url} alt="" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
