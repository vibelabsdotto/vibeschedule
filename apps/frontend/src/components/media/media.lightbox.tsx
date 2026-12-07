'use client';

import {
  FC,
  KeyboardEvent,
  ReactNode,
  TouchEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  ImageOffIcon,
  Maximize2Icon,
  XIcon,
} from 'lucide-react';
import { isVideoUrl } from '@vibeschedule/helpers/posts/post.media';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '@vibeschedule/frontend/components/ui/dialog';
import { Button } from '@vibeschedule/frontend/components/ui/button';
import { Spinner } from '@vibeschedule/frontend/components/ui/spinner';
import { cn } from '@vibeschedule/frontend/lib/utils';

export interface LightboxMedia {
  url: string;
  /** read from the file name when missing */
  type?: 'image' | 'video';
}

const isVideo = (media: LightboxMedia) =>
  media.type ? media.type === 'video' : isVideoUrl(media.url);

/** the URLs of a post's media (Post.image) as the lightbox takes them */
export const lightboxMedia = (
  media: { path: string }[] | null | undefined
): LightboxMedia[] => (media || []).map((m) => ({ url: m.path }));

// a horizontal swipe of at least this many pixels moves a slide
const SWIPE = 50;

/**
 * Every slide of a post large, one at a time: arrows, the ← → keys, a swipe
 * or the strip below move between them, Esc closes. Videos play. Opens on
 * slide `index`, null keeps it closed.
 */
export const MediaLightbox: FC<{
  media: LightboxMedia[];
  index: number | null;
  onClose: () => void;
  /** the media are still being fetched */
  loading?: boolean;
}> = ({ media, index, onClose, loading }) => {
  const t = useT();
  const [current, setCurrent] = useState(0);
  const touchX = useRef<number | null>(null);
  const strip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (index !== null) {
      setCurrent(index);
    }
  }, [index]);

  const count = media.length;
  const at = Math.min(current, Math.max(count - 1, 0));
  const item = media[at];
  const go = (step: number) =>
    setCurrent((c) => Math.min(Math.max(c + step, 0), count - 1));

  useEffect(() => {
    strip.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [at]);

  const onKeyDown = (e: KeyboardEvent) => {
    // a focused video seeks with the arrows itself
    if (e.target instanceof HTMLVideoElement) {
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(1);
    }
  };

  const onTouchEnd = (e: TouchEvent) => {
    const start = touchX.current;
    touchX.current = null;
    const end = e.changedTouches[0]?.clientX;
    if (start === null || end === undefined || Math.abs(end - start) < SWIPE) {
      return;
    }
    go(end < start ? 1 : -1);
  };

  return (
    <Dialog open={index !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        onKeyDown={onKeyDown}
        className="top-0 left-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-background/95 p-0 ring-0 supports-backdrop-filter:backdrop-blur-sm sm:max-w-none"
      >
        <div className="flex items-center gap-1 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
          <DialogTitle className="flex-1 text-sm tabular-nums">
            {count > 1
              ? t('lightbox_counter', { current: at + 1, count })
              : t('lightbox_title')}
          </DialogTitle>
          {!!item && (
            <Button
              variant="ghost"
              size="icon-lg"
              nativeButton={false}
              aria-label={t('lightbox_open_file')}
              title={t('lightbox_open_file')}
              render={<a href={item.url} target="_blank" rel="noreferrer" />}
            >
              <ExternalLinkIcon />
            </Button>
          )}
          <DialogClose
            render={
              <Button
                variant="ghost"
                size="icon-lg"
                aria-label={t('close')}
                title={t('close')}
              />
            }
          >
            <XIcon />
          </DialogClose>
        </div>

        <div
          className="relative flex min-h-0 flex-1 items-center justify-center px-2 sm:px-16"
          onTouchStart={(e) => {
            touchX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={onTouchEnd}
        >
          {loading ? (
            <Spinner className="size-8 text-muted-foreground" />
          ) : !item ? (
            <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
              <ImageOffIcon className="size-8" />
              {t('lightbox_empty')}
            </div>
          ) : isVideo(item) ? (
            <video
              key={item.url}
              src={item.url}
              controls
              autoPlay
              playsInline
              className="size-full rounded-lg object-contain"
            />
          ) : (
            <img
              key={item.url}
              src={item.url}
              alt={t('lightbox_slide', { number: at + 1 })}
              draggable={false}
              className="size-full object-contain select-none"
            />
          )}
          {count > 1 && (
            <>
              <Button
                variant="secondary"
                size="icon-lg"
                className="absolute start-2 top-1/2 -translate-y-1/2 rounded-full shadow-sm"
                disabled={at === 0}
                onClick={() => go(-1)}
                aria-label={t('lightbox_previous')}
              >
                <ChevronLeftIcon />
              </Button>
              <Button
                variant="secondary"
                size="icon-lg"
                className="absolute end-2 top-1/2 -translate-y-1/2 rounded-full shadow-sm"
                disabled={at === count - 1}
                onClick={() => go(1)}
                aria-label={t('lightbox_next')}
              >
                <ChevronRightIcon />
              </Button>
            </>
          )}
        </div>

        {count > 1 && (
          <div
            ref={strip}
            className="overflow-x-auto px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            <div className="mx-auto flex w-max gap-1.5">
              {media.map((m, i) => (
                <button
                  key={`${i}-${m.url}`}
                  type="button"
                  onClick={() => setCurrent(i)}
                  aria-label={t('lightbox_slide', { number: i + 1 })}
                  aria-current={i === at}
                  className={cn(
                    'h-16 w-12 shrink-0 overflow-hidden rounded-md bg-muted opacity-50 ring-2 ring-transparent transition-opacity outline-none hover:opacity-100 focus-visible:ring-ring/50',
                    i === at && 'opacity-100 ring-primary'
                  )}
                >
                  {isVideo(m) ? (
                    <video
                      src={m.url}
                      muted
                      playsInline
                      preload="metadata"
                      className="size-full object-cover"
                    />
                  ) : (
                    <img
                      src={m.url}
                      alt=""
                      loading="lazy"
                      draggable={false}
                      className="size-full object-cover"
                    />
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

/**
 * A thumbnail that opens the lightbox: it scales a little on hover and shows
 * the expand icon, so it reads as "look at it large".
 */
export const MediaZoomButton: FC<{
  onClick: () => void;
  label: string;
  className?: string;
  children: ReactNode;
}> = ({ onClick, label, className, children }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    title={label}
    className={cn(
      'group/zoom relative block cursor-zoom-in overflow-hidden outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
      className
    )}
  >
    {children}
    <span className="pointer-events-none absolute end-1 bottom-1 flex size-6 items-center justify-center rounded-md bg-background/80 text-foreground opacity-0 shadow-sm transition-opacity group-hover/zoom:opacity-100 group-focus-visible/zoom:opacity-100">
      <Maximize2Icon className="size-3.5" />
    </span>
  </button>
);
