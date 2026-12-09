'use client';

import Link from 'next/link';
import {
  ArrowUpRightIcon,
  BookOpenIcon,
  ChartLineIcon,
  EllipsisVerticalIcon,
  LightbulbIcon,
  MergeIcon,
  NotebookPenIcon,
  PencilIcon,
  PlusIcon,
} from 'lucide-react';
import type { FormatSummaryStats } from '@vibeschedule/helpers/formats/format.metrics';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import { Badge } from '@vibeschedule/frontend/components/ui/badge';
import {
  Button,
  buttonVariants,
} from '@vibeschedule/frontend/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@vibeschedule/frontend/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@vibeschedule/frontend/components/ui/dropdown-menu';
import {
  Format,
  OverviewChannel,
  OverviewFormat,
} from '@vibeschedule/frontend/components/formats/formats.data';
import { ChannelAvatar } from '@vibeschedule/frontend/components/launches/channel.avatar';
import {
  compactOrDash,
  formatCompact,
  formatFull,
  KindBadge,
  Kpi,
  LanguageBadge,
  LifecycleBadge,
  Metric,
  percentOrDash,
  StatusBadge,
} from '@vibeschedule/frontend/components/formats/formats.ui';
import { analyticsHref } from '@vibeschedule/frontend/components/formats/account.card';

export const FormatCard = ({
  format,
  channels,
  days,
  showApp,
  summary,
  onEdit,
  onMerge,
  onEditAssignment,
  onAssign,
}: {
  format: Format;
  /** the format over all accounts of the filter, missing without posts */
  summary?: FormatSummaryStats;
  /** the accounts in the current filter */
  channels: OverviewChannel[];
  days: number;
  showApp: boolean;
  onEdit: () => void;
  onMerge: () => void;
  onEditAssignment: (channel: OverviewChannel) => void;
  onAssign: (channel: OverviewChannel) => void;
}) => {
  const t = useT();
  const rows = channels
    .map((channel) => ({
      channel,
      entry: channel.formats.find((f) => f.formatId === format.id),
    }))
    .filter((row): row is { channel: OverviewChannel; entry: OverviewFormat } =>
      Boolean(row.entry)
    );
  const others = channels.filter(
    (channel) => !rows.some((row) => row.channel.id === channel.id)
  );
  const published = rows.reduce((sum, r) => sum + r.entry.stats.published, 0);
  const views = rows.some((r) => r.entry.stats.views != null)
    ? rows.reduce((sum, r) => sum + (r.entry.stats.views || 0), 0)
    : null;
  const href = `/formats/${format.id}`;
  const kpis = summary && (summary.published > 0 || summary.scheduled > 0);
  const { logs, inspiration } = format._count;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="truncate">
          <Link
            href={href}
            className="underline-offset-4 outline-none hover:underline focus-visible:underline"
          >
            {format.name}
          </Link>
        </CardTitle>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {format.lifecycle !== 'ACTIVE' ? (
            <LifecycleBadge lifecycle={format.lifecycle} />
          ) : null}
          <KindBadge kind={format.kind} />
          <LanguageBadge language={format.language} />
          {showApp && format.app ? (
            <Badge variant="outline">{format.app.name}</Badge>
          ) : null}
        </div>
        <CardDescription className="line-clamp-2">
          {format.description || t('formats_no_description')}
        </CardDescription>
        <CardAction className="flex items-center gap-0.5">
          <Link
            href={href}
            className={buttonVariants({
              variant: 'ghost',
              size: 'icon-sm',
              className: 'size-9 md:size-7',
            })}
            aria-label={t('formats_ssot_open_details')}
            title={t('formats_ssot_open_details')}
          >
            <ArrowUpRightIcon />
          </Link>
          <Button
            variant="ghost"
            size="icon-sm"
            className="size-9 md:size-7"
            onClick={onEdit}
            aria-label={t('formats_edit_title')}
            title={t('formats_edit_title')}
          >
            <PencilIcon />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="size-9 md:size-7"
                  aria-label={t('formats_ssot_more_actions')}
                />
              }
            >
              <EllipsisVerticalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem render={<Link href={href} />}>
                <BookOpenIcon />
                {t('formats_ssot_open_details')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onMerge}>
                <MergeIcon />
                {t('formats_ssot_merge')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </CardAction>
      </CardHeader>
      {kpis ? (
        <div className="mx-4 grid grid-cols-3 gap-x-4 gap-y-2 rounded-lg border bg-muted/30 px-3 py-2 sm:grid-cols-5">
          <Kpi
            value={formatFull(summary.published)}
            label={
              summary.scheduled
                ? t('formats_metric_posts_planned', {
                    count: summary.scheduled,
                  })
                : t('formats_metric_posts', { count: summary.published })
            }
          />
          <Kpi
            value={compactOrDash(summary.medianViews)}
            label={t('formats_ssot_kpi_median')}
            title={t('formats_ssot_kpi_median_title')}
          />
          <Kpi
            value={percentOrDash(summary.hitRate)}
            label={t('formats_ssot_kpi_hit_rate')}
            title={t('formats_ssot_kpi_hit_rate_title', {
              count: summary.hitCount,
              threshold: formatFull(summary.hitThreshold),
            })}
          />
          <Kpi
            value={compactOrDash(summary.totalViews)}
            label={t('formats_metric_views')}
            className="max-sm:hidden"
          />
          <Kpi
            value={compactOrDash(summary.totalShares)}
            label={t('formats_ssot_kpi_shares')}
            className="max-sm:hidden"
          />
        </div>
      ) : null}
      <CardContent className="flex flex-1 flex-col px-2">
        {rows.length ? (
          <ul className="flex flex-col">
            {rows.map(({ channel, entry }) => (
              <li key={channel.id} className="flex items-center gap-1 ps-2">
                <ChannelAvatar
                  name={channel.name}
                  picture={channel.picture}
                  identifier={channel.identifier}
                  handle={channel.handle}
                  size="md"
                />
                <button
                  type="button"
                  onClick={() => onEditAssignment(channel)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium">
                        {channel.name}
                      </span>
                      <StatusBadge status={entry.status} />
                      {showApp && channel.app ? (
                        <Badge variant="outline" className="max-sm:hidden">
                          {channel.app.name}
                        </Badge>
                      ) : null}
                    </div>
                    {entry.note ? (
                      <span className="truncate text-xs text-muted-foreground">
                        {entry.note}
                      </span>
                    ) : null}
                  </div>
                  <Metric
                    value={entry.stats.published}
                    label={t('formats_metric_posts', {
                      count: entry.stats.published,
                    })}
                    className="max-sm:hidden"
                  />
                  <Metric
                    value={entry.stats.views}
                    label={t('formats_metric_views')}
                  />
                </button>
                <Link
                  href={analyticsHref(channel.id, days)}
                  className={buttonVariants({
                    variant: 'ghost',
                    size: 'icon-sm',
                    className: 'size-9 md:size-7',
                  })}
                  aria-label={t('formats_open_analytics')}
                  title={t('formats_open_analytics')}
                >
                  <ChartLineIcon />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-2 py-2 text-sm text-muted-foreground">
            {t('formats_format_runs_nowhere')}
          </p>
        )}
      </CardContent>
      <CardFooter className="justify-between gap-2 border-t bg-muted/30 py-2 text-xs text-muted-foreground">
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
          {kpis ? null : (
            <span>
              {t('formats_format_summary', { count: published })}
              {views != null
                ? ` · ${t('formats_channel_views', {
                    views: formatCompact(views),
                  })}`
                : ''}
            </span>
          )}
          {format.hasPlaybook ? (
            <span className="flex items-center gap-1">
              <BookOpenIcon className="size-3.5" />
              {t('formats_ssot_playbook')}
            </span>
          ) : null}
          {logs > 0 ? (
            <span className="flex items-center gap-1">
              <NotebookPenIcon className="size-3.5" />
              {t('formats_ssot_learnings', { count: logs })}
            </span>
          ) : null}
          {inspiration > 0 ? (
            <span className="flex items-center gap-1">
              <LightbulbIcon className="size-3.5" />
              {t('formats_ssot_inspiration', { count: inspiration })}
            </span>
          ) : null}
        </span>
        {others.length ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="ghost" size="sm" className="h-9 md:h-7" />
              }
            >
              <PlusIcon data-icon="inline-start" />
              {t('formats_add_account')}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {others.map((channel) => (
                <DropdownMenuItem
                  key={channel.id}
                  onClick={() => onAssign(channel)}
                >
                  <ChannelAvatar
                    name={channel.name}
                    picture={channel.picture}
                    identifier={channel.identifier}
                    link={false}
                    size="xs"
                  />
                  {channel.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </CardFooter>
    </Card>
  );
};
