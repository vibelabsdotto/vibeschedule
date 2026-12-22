'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  LayersIcon,
  PencilIcon,
} from 'lucide-react';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import { PageBody } from '@vibeschedule/frontend/components/layout/page-header';
import { FeedStateLine } from '@vibeschedule/frontend/components/layout/feed-state';
import { cn } from '@vibeschedule/frontend/lib/utils';
import { Badge } from '@vibeschedule/frontend/components/ui/badge';
import { Button } from '@vibeschedule/frontend/components/ui/button';
import { Skeleton } from '@vibeschedule/frontend/components/ui/skeleton';
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from '@vibeschedule/frontend/components/ui/alert';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@vibeschedule/frontend/components/ui/empty';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@vibeschedule/frontend/components/ui/tabs';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@vibeschedule/frontend/components/ui/toggle-group';
import { formatFull } from '@vibeschedule/frontend/components/formats/formats.ui';
import {
  DETAIL_PERIODS,
  FormatDetail,
  kindLabelKey,
  useFormatDetail,
  useFormatDetailApi,
} from '@vibeschedule/frontend/components/formats/detail/detail.data';
import {
  compactOrDash,
  Kpi,
  LifecycleBadge,
} from '@vibeschedule/frontend/components/formats/detail/detail.ui';
import { MetadataSheet } from '@vibeschedule/frontend/components/formats/detail/metadata.sheet';
import { PlaybookSection } from '@vibeschedule/frontend/components/formats/detail/playbook.section';
import { PostsSection } from '@vibeschedule/frontend/components/formats/detail/posts.section';
import { InspirationSection } from '@vibeschedule/frontend/components/formats/detail/inspiration.section';
import { ChannelsSection } from '@vibeschedule/frontend/components/formats/detail/channels.section';
import { LogsSection } from '@vibeschedule/frontend/components/formats/detail/logs.section';

const TABS = ['playbook', 'posts', 'inspiration', 'channels', 'logs'] as const;
type Tab = (typeof TABS)[number];

const useDetailParams = () => {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const days = Number(params.get('days'));
  const tab = params.get('tab') as Tab | null;
  const set = useCallback(
    (values: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(values)) {
        if (value === null) next.delete(key);
        else next.set(key, value);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router]
  );
  return {
    days: DETAIL_PERIODS.includes(days) ? days : 30,
    tab: tab && TABS.includes(tab) ? tab : ('playbook' as Tab),
    setDays: (value: number) =>
      set({ days: value === 30 ? null : String(value) }),
    setTab: (value: Tab) => set({ tab: value === 'playbook' ? null : value }),
  };
};

const BackLink = () => {
  const t = useT();
  return (
    <Button
      variant="ghost"
      size="sm"
      nativeButton={false}
      className="-ms-2 h-9 w-fit text-muted-foreground md:h-7"
      render={<Link href="/formats" />}
    >
      <ArrowLeftIcon data-icon="inline-start" />
      {t('format_detail_back')}
    </Button>
  );
};

const KpiStrip = ({ format }: { format: FormatDetail }) => {
  const t = useT();
  const s = format.summary;
  const full = (value: number | null) =>
    value != null ? formatFull(value) : undefined;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
      <Kpi
        label={t('format_detail_kpi_posts')}
        value={formatFull(s.published)}
        hint={t('format_detail_kpi_planned', { count: s.scheduled })}
      />
      <Kpi
        label={t('format_detail_kpi_median')}
        value={compactOrDash(s.medianViews)}
        title={full(s.medianViews)}
        hint={
          s.avgViews != null
            ? t('format_detail_kpi_avg', { value: compactOrDash(s.avgViews) })
            : undefined
        }
      />
      <Kpi
        label={t('format_detail_kpi_hit_rate')}
        value={
          s.hitRate != null
            ? `${s.hitRate.toLocaleString('de-DE')} %`
            : '—'
        }
        hint={t('format_detail_kpi_hit_hint', {
          threshold: compactOrDash(s.hitThreshold),
          count: s.hitCount,
        })}
      />
      <Kpi
        label={t('format_detail_kpi_views')}
        value={compactOrDash(s.totalViews)}
        title={full(s.totalViews)}
        hint={t('format_detail_kpi_channels', { count: s.channelCount })}
      />
      <Kpi
        label={t('format_detail_metric_likes')}
        value={compactOrDash(s.totalLikes)}
        title={full(s.totalLikes)}
      />
      <Kpi
        label={t('format_detail_metric_comments')}
        value={compactOrDash(s.totalComments)}
        title={full(s.totalComments)}
      />
      <Kpi
        label={t('format_detail_metric_shares')}
        value={compactOrDash(s.totalShares)}
        title={full(s.totalShares)}
      />
      <Kpi
        label={t('format_detail_metric_saves')}
        value={compactOrDash(s.totalSaves)}
        title={full(s.totalSaves)}
      />
    </div>
  );
};

const Loading = () => (
  <>
    <Skeleton className="h-16 w-full max-w-xl rounded-xl" />
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-20 rounded-xl" />
      ))}
    </div>
    <Skeleton className="h-8 w-full max-w-lg rounded-lg" />
    <Skeleton className="h-80 rounded-xl" />
  </>
);

export const FormatDetailPage = ({ id }: { id: string }) => {
  const t = useT();
  const { days, tab, setDays, setTab } = useDetailParams();
  const { data: format, error, isLoading, mutate } =
    useFormatDetail(id, days);
  const api = useFormatDetailApi(id);
  const [editing, setEditing] = useState(false);

  if (!format) {
    return (
      <PageBody>
        <BackLink />
        {isLoading || !error ? (
          <Loading />
        ) : (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LayersIcon />
              </EmptyMedia>
              <EmptyTitle>{t('format_detail_load_failed')}</EmptyTitle>
              <EmptyDescription>{error.message}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row justify-center">
              <Button variant="outline" onClick={() => mutate()}>
                {t('format_detail_retry')}
              </Button>
              <Button nativeButton={false} render={<Link href="/formats" />}>
                {t('format_detail_back')}
              </Button>
            </EmptyContent>
          </Empty>
        )}
      </PageBody>
    );
  }

  const tabs: { value: Tab; label: string; count?: number }[] = [
    { value: 'playbook', label: t('format_detail_tab_playbook') },
    {
      value: 'posts',
      label: t('format_detail_tab_posts'),
      count: format.posts.length + format.upcoming.length,
    },
    {
      value: 'inspiration',
      label: t('format_detail_tab_inspiration'),
      count: format.inspiration.length,
    },
    {
      value: 'channels',
      label: t('format_detail_tab_channels'),
      count: format.integrations.length,
    },
    {
      value: 'logs',
      label: t('format_detail_tab_logs'),
      count: format.logs.length,
    },
  ];

  return (
    <PageBody>
      <BackLink />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="font-heading text-xl font-semibold tracking-tight break-words">
            {format.name}
          </h1>
          {format.description ? (
            <p className="max-w-3xl text-sm text-muted-foreground">
              {format.description}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-1.5">
            <LifecycleBadge lifecycle={format.lifecycle} />
            {format.app ? (
              <Badge variant="outline">{format.app.name}</Badge>
            ) : null}
            {format.kind ? (
              <Badge variant="outline">{t(kindLabelKey[format.kind])}</Badge>
            ) : null}
            {format.language ? (
              <Badge variant="outline" className="uppercase">
                {format.language}
              </Badge>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            value={[String(days)]}
            onValueChange={(v) => v.length && setDays(Number(v[0]))}
            variant="outline"
            spacing={0}
            aria-label={t('format_detail_period')}
          >
            {DETAIL_PERIODS.map((d) => (
              <ToggleGroupItem
                key={d}
                value={String(d)}
                className="h-9 px-3 text-muted-foreground tabular-nums aria-pressed:bg-muted aria-pressed:text-foreground md:h-8"
              >
                {t('format_detail_days', { days: d })}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button
            variant="outline"
            className="h-9 md:h-8"
            onClick={() => setEditing(true)}
          >
            <PencilIcon data-icon="inline-start" />
            {t('format_detail_edit_meta')}
          </Button>
        </div>
      </div>

      {format.lifecycle === 'RETIRED' ? (
        <Alert>
          <AlertTriangleIcon className="text-warning" />
          <AlertTitle>{t('format_detail_retired_title')}</AlertTitle>
          <AlertDescription>
            {format.retiredReason || t('format_detail_retired_no_reason')}
          </AlertDescription>
          <AlertAction>
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              {t('format_detail_change')}
            </Button>
          </AlertAction>
        </Alert>
      ) : null}

      <div
        className={cn(
          'flex flex-col gap-2 transition-opacity',
          isLoading && 'opacity-70'
        )}
        aria-busy={isLoading}
      >
        <FeedStateLine state={format} />
        <KpiStrip format={format} />
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
        <div className="-mx-3 -my-1 overflow-x-auto overflow-y-hidden px-3 py-1 sm:mx-0 sm:px-0">
          <TabsList className="h-9">
            {tabs.map((item) => (
              <TabsTrigger
                key={item.value}
                value={item.value}
                className="px-2.5 sm:px-3"
              >
                {item.label}
                {item.count ? (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {item.count}
                  </span>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="playbook" className="pt-2">
          <PlaybookSection format={format} api={api} />
        </TabsContent>
        <TabsContent value="posts" className="pt-2">
          <PostsSection format={format} api={api} />
        </TabsContent>
        <TabsContent value="inspiration" className="pt-2">
          <InspirationSection format={format} />
        </TabsContent>
        <TabsContent value="channels" className="pt-2">
          <ChannelsSection format={format} api={api} />
        </TabsContent>
        <TabsContent value="logs" className="pt-2">
          <LogsSection format={format} api={api} />
        </TabsContent>
      </Tabs>

      <MetadataSheet
        format={format}
        api={api}
        open={editing}
        onClose={() => setEditing(false)}
      />
    </PageBody>
  );
};
