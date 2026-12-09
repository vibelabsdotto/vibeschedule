'use client';

import { FormEvent, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ChartLineIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
  TriangleAlertIcon,
  UsersIcon,
} from 'lucide-react';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import { cn } from '@vibeschedule/frontend/lib/utils';
import { Badge } from '@vibeschedule/frontend/components/ui/badge';
import { Button } from '@vibeschedule/frontend/components/ui/button';
import { Input } from '@vibeschedule/frontend/components/ui/input';
import { Spinner } from '@vibeschedule/frontend/components/ui/spinner';
import { Card, CardContent } from '@vibeschedule/frontend/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@vibeschedule/frontend/components/ui/dialog';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@vibeschedule/frontend/components/ui/empty';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@vibeschedule/frontend/components/ui/toggle-group';
import { ChannelAvatar } from '@vibeschedule/frontend/components/launches/channel.avatar';
import {
  FORMAT_STATUSES,
  FormatStatus,
} from '@vibeschedule/frontend/components/formats/formats.data';
import {
  analyticsHref,
  StatusBadge,
  statusLabelKey,
} from '@vibeschedule/frontend/components/formats/formats.ui';
import { ConfirmDelete } from '@vibeschedule/frontend/components/formats/formats.sheets';
import {
  FormatDetail,
  FormatDetailApi,
  FormatDetailChannel,
  useDetailChannels,
} from '@vibeschedule/frontend/components/formats/detail/detail.data';
import {
  compactOrDash,
  useAction,
} from '@vibeschedule/frontend/components/formats/detail/detail.ui';

const ChannelStat = ({ label, value }: { label: string; value: string }) => (
  <div className="flex min-w-0 flex-col">
    <span className="text-sm font-medium tabular-nums">{value}</span>
    <span className="truncate text-[11px] text-muted-foreground">{label}</span>
  </div>
);

const StatusToggle = ({
  value,
  onChange,
}: {
  value: FormatStatus;
  onChange: (status: FormatStatus) => void;
}) => {
  const t = useT();
  return (
    <ToggleGroup
      value={[value]}
      onValueChange={(v) => v.length && onChange(v[0] as FormatStatus)}
      variant="outline"
      spacing={0}
      className="w-full sm:w-fit"
      aria-label={t('format_detail_channel_status')}
    >
      {FORMAT_STATUSES.map((status) => (
        <ToggleGroupItem
          key={status}
          value={status}
          className="h-9 flex-1 px-3 text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground md:h-8"
        >
          {t(statusLabelKey[status])}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
};

const ChannelCard = ({
  channel,
  days,
  api,
}: {
  channel: FormatDetailChannel;
  days: number;
  api: FormatDetailApi;
}) => {
  const t = useT();
  const { busy, run } = useAction();
  const [edit, setEdit] = useState<{
    status: FormatStatus;
    note: string;
  } | null>(null);
  const s = channel.stats;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    const ok = await run(
      () =>
        api.assign(channel.integrationId, {
          status: edit.status,
          note: edit.note.trim() || null,
        }),
      channel.assigned
        ? t('format_detail_saved')
        : t('format_detail_channel_assigned')
    );
    if (ok) setEdit(null);
  };

  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <ChannelAvatar
            size="md"
            name={channel.name}
            picture={channel.picture}
            identifier={channel.identifier}
            handle={channel.handle}
            disabled={channel.disabled}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="truncate text-sm font-medium">{channel.name}</span>
            <div className="flex flex-wrap items-center gap-1">
              <StatusBadge status={channel.status} />
              {channel.app ? (
                <Badge variant="outline" className="text-muted-foreground">
                  {channel.app.name}
                </Badge>
              ) : null}
              {channel.disabled ? (
                <Badge variant="outline" className="text-muted-foreground">
                  {t('format_detail_channel_disabled')}
                </Badge>
              ) : null}
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            nativeButton={false}
            aria-label={t('format_detail_channel_analytics')}
            title={t('format_detail_channel_analytics')}
            render={<Link href={analyticsHref(channel.integrationId, days)} />}
          >
            <ChartLineIcon />
          </Button>
        </div>

        <div className="grid grid-cols-4 gap-2 rounded-lg bg-muted/50 px-3 py-2">
          <ChannelStat
            label={t('format_detail_channel_published')}
            value={String(s.published)}
          />
          <ChannelStat
            label={t('format_detail_kpi_median')}
            value={compactOrDash(s.medianViews)}
          />
          <ChannelStat
            label={t('format_detail_kpi_hit_rate')}
            value={
              s.hitRate != null ? `${s.hitRate.toLocaleString('de-DE')} %` : '—'
            }
          />
          <ChannelStat
            label={t('format_detail_kpi_views')}
            value={compactOrDash(s.totalViews)}
          />
        </div>

        {channel.feedError ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <TriangleAlertIcon className="size-3.5 text-warning" />
            {t('format_detail_channel_feed_failed')}
          </p>
        ) : null}

        {edit ? (
          <form onSubmit={save} className="flex flex-col gap-2">
            <StatusToggle
              value={edit.status}
              onChange={(status) => setEdit({ ...edit, status })}
            />
            <Input
              value={edit.note}
              onChange={(e) => setEdit({ ...edit, note: e.target.value })}
              placeholder={t('format_detail_channel_note_placeholder')}
              aria-label={t('format_detail_channel_note')}
              maxLength={500}
              className="h-10 md:h-8"
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                className="h-9 md:h-7"
                size="sm"
                onClick={() => setEdit(null)}
              >
                {t('cancel')}
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 md:h-7"
                disabled={busy}
              >
                {busy ? <Spinner data-icon="inline-start" /> : null}
                {t('save')}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex items-center gap-1">
            <p
              className={cn(
                'min-w-0 flex-1 truncate text-sm',
                !channel.note && 'text-muted-foreground'
              )}
              title={channel.note || undefined}
            >
              {channel.note ||
                (channel.assigned
                  ? t('format_detail_channel_no_note')
                  : t('format_detail_channel_not_assigned'))}
            </p>
            {channel.assigned ? (
              <>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('format_detail_channel_edit')}
                  title={t('format_detail_channel_edit')}
                  onClick={() =>
                    setEdit({
                      status: channel.status || 'ACTIVE',
                      note: channel.note || '',
                    })
                  }
                >
                  <PencilIcon />
                </Button>
                <ConfirmDelete
                  trigger={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={busy}
                      className="text-muted-foreground hover:text-destructive"
                      aria-label={t('format_detail_channel_unassign')}
                      title={t('format_detail_channel_unassign')}
                    >
                      <Trash2Icon />
                    </Button>
                  }
                  title={t('format_detail_channel_unassign_title')}
                  description={t('format_detail_channel_unassign_description')}
                  confirm={t('format_detail_channel_unassign')}
                  onConfirm={() =>
                    run(
                      () => api.unassign(channel.integrationId),
                      t('format_detail_channel_unassigned')
                    )
                  }
                />
              </>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="h-9 md:h-7"
                onClick={() => setEdit({ status: 'ACTIVE', note: '' })}
              >
                <PlusIcon data-icon="inline-start" />
                {t('format_detail_channel_assign')}
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

const AssignDialog = ({
  format,
  api,
  open,
  onClose,
}: {
  format: FormatDetail;
  api: FormatDetailApi;
  open: boolean;
  onClose: () => void;
}) => {
  const t = useT();
  const { data: channels } = useDetailChannels();
  const { busy, run } = useAction();
  const [search, setSearch] = useState('');
  const assigned = useMemo(
    () =>
      new Set(
        format.integrations
          .filter((c) => c.assigned)
          .map((c) => c.integrationId)
      ),
    [format.integrations]
  );
  const options = (channels || [])
    .filter((c) => !assigned.has(c.id))
    .filter((c) =>
      `${c.name} ${c.handle || ''} ${c.app?.name || ''}`
        .toLowerCase()
        .includes(search.trim().toLowerCase())
    )
    // the format's app first
    .sort(
      (a, b) =>
        Number(b.app?.id === format.app?.id) -
          Number(a.app?.id === format.app?.id) || a.name.localeCompare(b.name)
    );

  const pick = async (id: string) => {
    if (
      await run(
        () => api.assign(id, { status: 'ACTIVE' }),
        t('format_detail_channel_assigned')
      )
    ) {
      setSearch('');
      onClose();
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('format_detail_channel_assign_title')}</DialogTitle>
          <DialogDescription>
            {t('format_detail_channel_assign_description')}
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('format_detail_channel_search')}
            aria-label={t('format_detail_channel_search')}
            className="h-10 ps-8 md:h-8"
          />
        </div>
        <ul className="-mx-1 flex max-h-80 flex-col overflow-y-auto">
          {options.length ? (
            options.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => pick(c.id)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-start outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
                >
                  <ChannelAvatar
                    link={false}
                    name={c.name}
                    picture={c.picture}
                    identifier={c.identifier}
                    disabled={c.disabled}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {c.name}
                  </span>
                  {c.app ? (
                    <Badge variant="outline" className="text-muted-foreground">
                      {c.app.name}
                    </Badge>
                  ) : null}
                </button>
              </li>
            ))
          ) : (
            <li className="px-2 py-4 text-center text-sm text-muted-foreground">
              {t('format_detail_channel_none_left')}
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
};

/** Tab "Kanäle": where the format runs and how it does there */
export const ChannelsSection = ({
  format,
  api,
}: {
  format: FormatDetail;
  api: FormatDetailApi;
}) => {
  const t = useT();
  const [assigning, setAssigning] = useState(false);
  const channels = [...format.integrations].sort(
    (a, b) =>
      Number(b.assigned) - Number(a.assigned) ||
      (a.position ?? 0) - (b.position ?? 0) ||
      a.name.localeCompare(b.name)
  );
  const assignButton = (
    <Button
      variant="outline"
      className="h-9 md:h-8"
      onClick={() => setAssigning(true)}
    >
      <PlusIcon data-icon="inline-start" />
      {t('format_detail_channel_assign_button')}
    </Button>
  );

  return (
    <div className="flex flex-col gap-3">
      {channels.length ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {t('format_detail_channels_description', { days: format.days })}
            </p>
            {assignButton}
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {channels.map((channel) => (
              <ChannelCard
                key={channel.integrationId}
                channel={channel}
                days={format.days}
                api={api}
              />
            ))}
          </div>
        </>
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersIcon />
            </EmptyMedia>
            <EmptyTitle>{t('format_detail_channels_empty_title')}</EmptyTitle>
            <EmptyDescription>
              {t('format_detail_channels_empty_description')}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{assignButton}</EmptyContent>
        </Empty>
      )}
      <AssignDialog
        format={format}
        api={api}
        open={assigning}
        onClose={() => setAssigning(false)}
      />
    </div>
  );
};
