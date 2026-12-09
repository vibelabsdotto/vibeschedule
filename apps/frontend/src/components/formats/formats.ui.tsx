'use client';

import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import { cn } from '@vibeschedule/frontend/lib/utils';
import { Badge } from '@vibeschedule/frontend/components/ui/badge';
import {
  FormatKind,
  FormatLifecycle,
  FormatStatus,
} from '@vibeschedule/frontend/components/formats/formats.data';

export const analyticsHref = (channelId: string, days: number) =>
  `/analytics?account=${encodeURIComponent(channelId)}&days=${days}`;

export const statusLabelKey: Record<FormatStatus, string> = {
  ACTIVE: 'formats_status_active',
  TESTING: 'formats_status_testing',
  PAUSED: 'formats_status_paused',
};

const statusDot: Record<FormatStatus, string> = {
  ACTIVE: 'bg-primary',
  TESTING: 'bg-warning',
  PAUSED: 'bg-muted-foreground/40',
};

export const StatusBadge = ({
  status,
  className,
}: {
  status: FormatStatus | null;
  className?: string;
}) => {
  const t = useT();
  if (!status) {
    return (
      <Badge
        variant="outline"
        className={cn('border-dashed text-muted-foreground', className)}
      >
        {t('formats_status_unassigned')}
      </Badge>
    );
  }
  return (
    <Badge
      variant={status === 'ACTIVE' ? 'secondary' : 'outline'}
      className={cn(status === 'PAUSED' && 'text-muted-foreground', className)}
    >
      <span className={cn('size-1.5 rounded-full', statusDot[status])} />
      {t(statusLabelKey[status])}
    </Badge>
  );
};

const oneDecimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const full = new Intl.NumberFormat('de-DE');
const shortDate = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
});
const longDate = new Intl.DateTimeFormat('de-DE', { dateStyle: 'full' });

// German compact notation leaves thousands unabbreviated, so do it by hand
export const formatCompact = (value: number) =>
  value >= 1_000_000
    ? `${oneDecimal.format(value / 1_000_000)} Mio.`
    : value >= 10_000
    ? `${oneDecimal.format(
        value >= 100_000 ? Math.round(value / 1000) : value / 1000
      )} Tsd.`
    : full.format(value);
export const formatFull = (value: number) => full.format(value);
export const formatShortDate = (iso: string) => shortDate.format(new Date(iso));
export const formatLongDate = (iso: string) => longDate.format(new Date(iso));

/** A number with its label, `–` when the platform has no such metric */
export const Metric = ({
  value,
  label,
  className,
}: {
  value: number | null | undefined;
  label: string;
  className?: string;
}) => (
  <div className={cn('flex flex-col items-end', className)}>
    <span
      className="text-sm font-medium tabular-nums"
      title={value != null ? formatFull(value) : undefined}
    >
      {value != null ? formatCompact(value) : '–'}
    </span>
    <span className="text-xs text-muted-foreground">{label}</span>
  </div>
);

/* -------------------------------------------------------- format metadata */

export const kindLabelKey: Record<FormatKind, string> = {
  PHOTO: 'formats_ssot_kind_photo',
  VIDEO: 'formats_ssot_kind_video',
  UGC: 'formats_ssot_kind_ugc',
};

export const lifecycleLabelKey: Record<FormatLifecycle, string> = {
  IDEA: 'formats_ssot_lifecycle_idea',
  TESTING: 'formats_ssot_lifecycle_testing',
  ACTIVE: 'formats_ssot_lifecycle_active',
  PAUSED: 'formats_ssot_lifecycle_paused',
  RETIRED: 'formats_ssot_lifecycle_retired',
};

const lifecycleDot: Record<FormatLifecycle, string> = {
  IDEA: 'bg-muted-foreground/40',
  TESTING: 'bg-warning',
  ACTIVE: 'bg-primary',
  PAUSED: 'bg-muted-foreground/40',
  RETIRED: 'bg-destructive/70',
};

export const KindBadge = ({
  kind,
  className,
}: {
  kind: FormatKind | null;
  className?: string;
}) => {
  const t = useT();
  if (!kind) return null;
  return (
    <Badge variant="outline" className={cn('text-muted-foreground', className)}>
      {t(kindLabelKey[kind])}
    </Badge>
  );
};

export const LanguageBadge = ({
  language,
  className,
}: {
  language: string | null;
  className?: string;
}) => {
  const t = useT();
  if (!language) return null;
  return (
    <Badge
      variant="outline"
      className={cn('font-mono text-muted-foreground uppercase', className)}
      title={t('formats_ssot_language')}
    >
      {language}
    </Badge>
  );
};

export const LifecycleBadge = ({
  lifecycle,
  className,
}: {
  lifecycle: FormatLifecycle;
  className?: string;
}) => {
  const t = useT();
  return (
    <Badge
      variant={lifecycle === 'ACTIVE' ? 'secondary' : 'outline'}
      className={cn(
        lifecycle === 'IDEA' && 'border-dashed',
        (lifecycle === 'PAUSED' ||
          lifecycle === 'RETIRED' ||
          lifecycle === 'IDEA') &&
          'text-muted-foreground',
        className
      )}
    >
      <span className={cn('size-1.5 rounded-full', lifecycleDot[lifecycle])} />
      {t(lifecycleLabelKey[lifecycle])}
    </Badge>
  );
};

/** one figure of a KPI bar, left aligned with its label below */
export const Kpi = ({
  value,
  label,
  title,
  className,
}: {
  value: string;
  label: string;
  title?: string;
  className?: string;
}) => (
  <div className={cn('flex min-w-0 flex-col', className)} title={title}>
    <span className="truncate text-sm font-semibold tabular-nums">{value}</span>
    <span className="truncate text-xs text-muted-foreground">{label}</span>
  </div>
);

/** `–` for a missing number, else compact and whole (a median can be x.5) */
export const compactOrDash = (value: number | null | undefined) =>
  value != null ? formatCompact(Math.round(value)) : '–';

/** `–` for a missing percentage, else German with one decimal */
export const percentOrDash = (value: number | null | undefined) =>
  value != null ? `${oneDecimal.format(value)} %` : '–';
