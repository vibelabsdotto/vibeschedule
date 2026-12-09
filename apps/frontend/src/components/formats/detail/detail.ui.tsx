'use client';

import { ReactNode, useCallback, useState } from 'react';
import { CheckIcon, CopyIcon, ImageOffIcon, LayersIcon } from 'lucide-react';
import { isVideoUrl } from '@vibeschedule/helpers/posts/post.media';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import { useToaster } from '@vibeschedule/react/toaster/toaster';
import { cn } from '@vibeschedule/frontend/lib/utils';
import { Badge } from '@vibeschedule/frontend/components/ui/badge';
import { Button } from '@vibeschedule/frontend/components/ui/button';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@vibeschedule/frontend/components/ui/select';
import {
  formatCompact,
  formatFull,
} from '@vibeschedule/frontend/components/formats/formats.ui';
import {
  FormatLifecycle,
  lifecycleLabelKey,
} from '@vibeschedule/frontend/components/formats/detail/detail.data';

/** runs a write, shows `done` as a toast and a failure as a warning */
export const useAction = () => {
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (action: () => Promise<unknown>, done?: string) => {
      setBusy(true);
      try {
        await action();
        if (done) toaster.show(done, 'success');
        return true;
      } catch (e) {
        toaster.show((e as Error).message, 'warning');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [toaster]
  );
  return { busy, run };
};

/** a number, `—` when it is unknown */
export const compactOrDash = (value: number | null | undefined) =>
  value != null ? formatCompact(value) : '—';

const shortDateTime = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const shortDay = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
export const formatDateTime = (iso: string) =>
  shortDateTime.format(new Date(iso));
export const formatDay = (iso: string) => shortDay.format(new Date(iso));

const lifecycleClass: Record<FormatLifecycle, string> = {
  IDEA: 'border-dashed text-muted-foreground',
  TESTING: 'border-warning/50 text-warning-foreground dark:text-warning',
  ACTIVE: '',
  PAUSED: 'text-muted-foreground',
  RETIRED: 'text-muted-foreground line-through decoration-muted-foreground/50',
};

export const LifecycleBadge = ({
  lifecycle,
}: {
  lifecycle: FormatLifecycle;
}) => {
  const t = useT();
  return (
    <Badge
      variant={lifecycle === 'ACTIVE' ? 'secondary' : 'outline'}
      className={lifecycleClass[lifecycle]}
    >
      {lifecycle === 'ACTIVE' && (
        <span className="size-1.5 rounded-full bg-primary" />
      )}
      {t(lifecycleLabelKey[lifecycle])}
    </Badge>
  );
};

/** a KPI: big number, label, optional hint below */
export const Kpi = ({
  label,
  value,
  title,
  hint,
}: {
  label: string;
  value: ReactNode;
  title?: string;
  hint?: ReactNode;
}) => (
  <div className="flex min-w-0 flex-col gap-1 rounded-xl border bg-card px-3 py-2.5">
    <span className="truncate text-xs text-muted-foreground">{label}</span>
    <span
      className="truncate text-xl font-semibold tracking-tight tabular-nums"
      title={title}
    >
      {value}
    </span>
    {hint ? (
      <span className="truncate text-xs text-muted-foreground tabular-nums">
        {hint}
      </span>
    ) : null}
  </div>
);

/** a metric of a post: compact number over its label */
export const PostMetric = ({
  label,
  value,
}: {
  label: string;
  value: number | null;
}) => (
  <div className="flex min-w-0 flex-col">
    <span
      className="text-sm font-medium tabular-nums"
      title={value != null ? formatFull(value) : undefined}
    >
      {compactOrDash(value)}
    </span>
    <span className="truncate text-[11px] text-muted-foreground">{label}</span>
  </div>
);

/** a picture or the first frame of a video, a placeholder without one */
export const MediaThumb = ({
  url,
  count,
  className,
  onError,
}: {
  url: string | null;
  /** slides of the post: a badge from two on */
  count?: number;
  className?: string;
  /** the picture did not load */
  onError?: () => void;
}) => {
  const [failed, setFailed] = useState(false);
  return (
    <div className={cn('relative overflow-hidden bg-muted', className)}>
      {url && !failed ? (
        isVideoUrl(url) ? (
          <video
            src={url}
            muted
            playsInline
            preload="metadata"
            className="size-full object-cover"
          />
        ) : (
          <img
            src={url}
            alt=""
            loading="lazy"
            draggable={false}
            onError={() => {
              setFailed(true);
              onError?.();
            }}
            className="size-full object-cover"
          />
        )
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground">
          <ImageOffIcon className="size-5" />
        </div>
      )}
      {count !== undefined && count > 1 && (
        <span className="absolute start-1 top-1 inline-flex items-center gap-0.5 rounded-md bg-background/85 px-1 py-0.5 text-[10px] font-medium tabular-nums shadow-sm">
          <LayersIcon className="size-3" />
          {count}
        </span>
      )}
    </div>
  );
};

/** copies a text and confirms it with a check for a moment */
export const CopyButton = ({ value }: { value: string }) => {
  const t = useT();
  const toaster = useToaster();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toaster.show(t('format_detail_copy_failed'), 'warning');
    }
  };
  const label = t('format_detail_copy');
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      onClick={copy}
      aria-label={label}
      title={label}
    >
      {copied ? <CheckIcon className="text-primary" /> : <CopyIcon />}
    </Button>
  );
};

export interface Choice {
  value: string;
  label: string;
}

/** a shadcn Select over a short list of choices */
export const ChoiceSelect = ({
  id,
  value,
  items,
  onChange,
  label,
  className,
}: {
  id?: string;
  value: string;
  items: Choice[];
  onChange: (value: string) => void;
  label?: string;
  className?: string;
}) => (
  <Select
    value={value}
    items={items}
    onValueChange={(v) => v != null && onChange(String(v))}
  >
    <SelectTrigger
      id={id}
      aria-label={label}
      className={cn('w-full data-[size=default]:h-10 md:data-[size=default]:h-8', className)}
    >
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectGroup>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectGroup>
    </SelectContent>
  </Select>
);
