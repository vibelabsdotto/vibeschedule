'use client';

import { Fragment, ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BookOpenIcon,
  ChartLineIcon,
  ChevronsUpDownIcon,
  EllipsisIcon,
  ImageIcon,
  LayersIcon,
  LightbulbIcon,
  MergeIcon,
  NotebookPenIcon,
  PencilIcon,
  PlusIcon,
  TriangleAlertIcon,
  UsersRoundIcon,
} from 'lucide-react';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import { cn } from '@vibeschedule/frontend/lib/utils';
import { useUser } from '@vibeschedule/frontend/components/layout/user.context';
import {
  ChannelResponsible,
  useResponsibleSheet,
} from '@vibeschedule/frontend/components/team/responsible';
import { Badge } from '@vibeschedule/frontend/components/ui/badge';
import {
  Button,
  buttonVariants,
} from '@vibeschedule/frontend/components/ui/button';
import { Skeleton } from '@vibeschedule/frontend/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@vibeschedule/frontend/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@vibeschedule/frontend/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@vibeschedule/frontend/components/ui/tooltip';
import { ChannelAvatar } from '@vibeschedule/frontend/components/launches/channel.avatar';
import {
  Format,
  FormatLifecycle,
  FormatStatus,
  FORMAT_STATUSES,
  OverviewChannel,
} from '@vibeschedule/frontend/components/formats/formats.data';
import {
  analyticsHref,
  compactOrDash,
  formatCompact,
  formatFull,
  formatLongDate,
  formatShortDate,
  kindLabelKey,
  lifecycleLabelKey,
  percentOrDash,
  statusLabelKey,
} from '@vibeschedule/frontend/components/formats/formats.ui';
import {
  FormatTableRow,
  Sort,
  SortKey,
} from '@vibeschedule/frontend/components/formats/formats.rows';

/* ----------------------------------------------------------------- pills */

const pill = 'h-[1.125rem] rounded-sm px-1.5 text-[11px] font-medium';

const lifecycleTone: Record<FormatLifecycle, string> = {
  ACTIVE: 'bg-primary/10 text-foreground',
  TESTING: 'bg-warning/15 text-warning-foreground',
  IDEA: 'border-dashed border-border text-muted-foreground',
  PAUSED: 'bg-muted text-muted-foreground',
  RETIRED: 'bg-destructive/10 text-destructive',
};

const dotTone: Record<FormatLifecycle | FormatStatus, string> = {
  ACTIVE: 'bg-primary',
  TESTING: 'bg-warning',
  IDEA: 'bg-muted-foreground/50',
  PAUSED: 'bg-muted-foreground/40',
  RETIRED: 'bg-destructive/70',
};

const Dot = ({ tone }: { tone: FormatLifecycle | FormatStatus }) => (
  <span className={cn('size-1.5 shrink-0 rounded-full', dotTone[tone])} />
);

const LifecyclePill = ({ lifecycle }: { lifecycle: FormatLifecycle }) => {
  const t = useT();
  return (
    <Badge variant="outline" className={cn(pill, lifecycleTone[lifecycle])}>
      <Dot tone={lifecycle} />
      {t(lifecycleLabelKey[lifecycle])}
    </Badge>
  );
};

const StatusPill = ({ status }: { status: FormatStatus | null }) => {
  const t = useT();
  if (!status) {
    return (
      <Badge
        variant="outline"
        className={cn(pill, 'border-dashed text-muted-foreground')}
      >
        {t('formats_status_unassigned')}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className={cn(pill, lifecycleTone[status])}>
      <Dot tone={status} />
      {t(statusLabelKey[status])}
    </Badge>
  );
};

const KindCell = ({ format }: { format: Format | null }) => {
  const t = useT();
  if (!format?.kind && !format?.language) return <Dash />;
  return (
    <span className="flex items-center gap-1">
      {format.kind ? (
        <Badge
          variant="outline"
          className={cn(pill, 'bg-muted text-foreground')}
        >
          {t(kindLabelKey[format.kind])}
        </Badge>
      ) : null}
      {format.language ? (
        <Badge
          variant="outline"
          className={cn(pill, 'font-mono text-muted-foreground uppercase')}
          title={t('formats_ssot_language')}
        >
          {format.language}
        </Badge>
      ) : null}
    </span>
  );
};

const Dash = () => <span className="text-muted-foreground/60">–</span>;

/* ---------------------------------------------------------------- header */

const SortHead = ({
  sortKey,
  label,
  title,
  sort,
  onSort,
  numeric,
  className,
}: {
  sortKey: SortKey;
  label: string;
  title?: string;
  sort: Sort;
  onSort: (key: SortKey) => void;
  numeric?: boolean;
  className?: string;
}) => {
  const t = useT();
  const active = sort.key === sortKey;
  const Icon = !active
    ? ChevronsUpDownIcon
    : sort.dir === 'asc'
    ? ArrowUpIcon
    : ArrowDownIcon;
  return (
    <TableHead
      className={cn(head, numeric && 'text-right', className)}
      aria-sort={
        active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined
      }
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={title}
        aria-label={t('formats_table_sort_by', { column: label })}
        className={cn(
          'group/sort -mx-1 inline-flex items-center gap-1 rounded-sm px-1 py-0.5 outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50',
          numeric && 'flex-row-reverse',
          active && 'text-foreground'
        )}
      >
        {label}
        <Icon
          className={cn(
            'size-3 shrink-0',
            !active && 'opacity-0 group-hover/sort:opacity-60'
          )}
        />
      </button>
    </TableHead>
  );
};

// the header stays put while the table scrolls; a sticky cell loses its
// border in a collapsed table, so the line under it is a shadow
const head =
  'sticky top-0 z-20 h-8 bg-background px-2 text-xs font-normal text-muted-foreground shadow-[inset_0_-1px_0_var(--border)]';

/* ----------------------------------------------------------- accounts */

const AccountStack = ({ row }: { row: FormatTableRow }) => {
  const t = useT();
  const counts = FORMAT_STATUSES.map((status) => ({
    status,
    count: row.accounts.filter((a) => a.status === status).length,
  })).filter((c) => c.count);
  if (!row.accounts.length) {
    return (
      <span className="text-muted-foreground">
        {t('formats_table_no_accounts')}
      </span>
    );
  }
  const shown = row.accounts.slice(0, 3);
  return (
    <span className="flex items-center gap-2">
      <span className="flex -space-x-1.5">
        {shown.map(({ channel }) => (
          <ChannelAvatar
            key={channel.id}
            name={channel.name}
            picture={channel.picture}
            identifier={channel.identifier}
            link={false}
            badge={false}
            size="xs"
            disabled={channel.disabled}
            className="ring-2 ring-background"
          />
        ))}
      </span>
      {row.accounts.length > shown.length ? (
        <span className="text-xs text-muted-foreground tabular-nums">
          +{row.accounts.length - shown.length}
        </span>
      ) : null}
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
        {counts.map(({ status, count }) => (
          <span
            key={status}
            className="flex items-center gap-1"
            title={t(statusLabelKey[status])}
          >
            <Dot tone={status} />
            {count}
          </span>
        ))}
      </span>
    </span>
  );
};

const AddToAccountSub = ({
  others,
  onAdd,
}: {
  others: OverviewChannel[];
  onAdd: (channel: OverviewChannel) => void;
}) => {
  const t = useT();
  if (!others.length) return null;
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <PlusIcon />
        {t('formats_table_add_to_account')}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
        {others.map((channel) => (
          <DropdownMenuItem key={channel.id} onClick={() => onAdd(channel)}>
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
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
};

/* ------------------------------------------------------------- the table */

export interface TableGroup {
  key: string;
  /** a full-width row above the group */
  header?: ReactNode;
  rows: FormatTableRow[];
  /** shown instead of rows when there are none */
  empty?: ReactNode;
}

export interface FormatsTableActions {
  onEdit: (formatId: string) => void;
  onMerge: (format: Format) => void;
  /** status and note of the format on one account */
  onEditAssignment: (channel: OverviewChannel, formatId: string) => void;
  onAddToAccount: (channel: OverviewChannel, formatId: string) => void;
}

const cell = 'px-2 py-1.5';
// the actions stay at the right edge while the table scrolls sideways; the
// opaque mix keeps the row hover without the numbers shining through
const pinned =
  'sticky right-0 z-10 bg-background group-hover/row:bg-[color-mix(in_oklab,var(--muted)_40%,var(--background))] group-has-aria-expanded/row:bg-[color-mix(in_oklab,var(--muted)_40%,var(--background))]';
const num = cn(cell, 'text-right tabular-nums');
// above the link that covers the row, so menus and buttons stay clickable
const above = 'relative z-10';

const Row = ({
  row,
  showApp,
  channels,
  days,
  actions,
}: {
  row: FormatTableRow;
  showApp: boolean;
  channels: OverviewChannel[];
  days: number;
  actions: FormatsTableActions;
}) => {
  const t = useT();
  const { format, metrics: m } = row;
  const href = `/formats/${row.formatId}`;
  const others = row.perAccount
    ? []
    : channels.filter((c) => !row.accounts.some((a) => a.channel.id === c.id));
  const account = row.perAccount ? row.accounts[0] : null;
  const count = format?._count;

  return (
    <TableRow className="group/row relative text-[13px] hover:bg-muted/40 has-aria-expanded:bg-muted/40">
      <TableCell className={cn(cell, 'max-w-[18rem] min-w-[13rem]')}>
        <div className="flex min-w-0 flex-col">
          <Link
            href={href}
            className={cn(
              'truncate font-medium outline-none after:absolute after:inset-0 after:content-[""] focus-visible:underline',
              format?.lifecycle === 'RETIRED' && 'text-muted-foreground'
            )}
            aria-label={t('formats_ssot_open_details_of', { name: row.name })}
          >
            {row.name}
          </Link>
          {row.description ? (
            <span className="truncate text-xs text-muted-foreground">
              {row.description}
            </span>
          ) : null}
        </div>
      </TableCell>
      {showApp ? (
        <TableCell className={cn(cell, 'max-w-[9rem] truncate')}>
          {format?.app ? format.app.name : <Dash />}
        </TableCell>
      ) : null}
      <TableCell className={cell}>
        {format ? <LifecyclePill lifecycle={format.lifecycle} /> : <Dash />}
      </TableCell>
      <TableCell className={cell}>
        <KindCell format={format} />
      </TableCell>
      <TableCell className={cell}>
        {account ? (
          <button
            type="button"
            onClick={() =>
              actions.onEditAssignment(account.channel, row.formatId)
            }
            className={cn(
              above,
              'rounded-sm outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring/50'
            )}
            title={t('formats_table_edit_status')}
          >
            <StatusPill status={account.status} />
          </button>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                above,
                '-mx-1 flex rounded-sm px-1 py-0.5 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 aria-expanded:bg-muted'
              )}
              aria-label={t('formats_table_accounts_of', { name: row.name })}
            >
              <AccountStack row={row} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
              {row.accounts.length ? (
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    {t('formats_table_status_per_account')}
                  </DropdownMenuLabel>
                  {row.accounts.map(({ channel, status, note }) => (
                    <DropdownMenuItem
                      key={channel.id}
                      onClick={() =>
                        actions.onEditAssignment(channel, row.formatId)
                      }
                    >
                      <ChannelAvatar
                        name={channel.name}
                        picture={channel.picture}
                        identifier={channel.identifier}
                        link={false}
                        size="xs"
                        disabled={channel.disabled}
                      />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate">{channel.name}</span>
                        {note ? (
                          <span className="truncate text-xs text-muted-foreground">
                            {note}
                          </span>
                        ) : null}
                      </span>
                      <StatusPill status={status} />
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              ) : (
                <p className="px-2 py-1.5 text-xs text-muted-foreground">
                  {t('formats_format_runs_nowhere')}
                </p>
              )}
              {others.length ? <DropdownMenuSeparator /> : null}
              <AddToAccountSub
                others={others}
                onAdd={(channel) =>
                  actions.onAddToAccount(channel, row.formatId)
                }
              />
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </TableCell>
      <TableCell className={num}>
        {m.published || m.scheduled ? (
          <span className="inline-flex items-baseline gap-1">
            {formatFull(m.published)}
            {m.scheduled ? (
              <span
                className="text-xs text-muted-foreground"
                title={t('formats_table_scheduled', { count: m.scheduled })}
              >
                +{m.scheduled}
              </span>
            ) : null}
          </span>
        ) : (
          <Dash />
        )}
      </TableCell>
      <TableCell className={num}>
        {m.medianViews != null ? compactOrDash(m.medianViews) : <Dash />}
      </TableCell>
      <TableCell
        className={num}
        title={
          m.hitRate != null && m.hitThreshold != null
            ? t('formats_ssot_kpi_hit_rate_title', {
                count: m.hitCount,
                threshold: formatFull(m.hitThreshold),
              })
            : undefined
        }
      >
        {m.hitRate != null ? percentOrDash(m.hitRate) : <Dash />}
      </TableCell>
      <TableCell
        className={num}
        title={m.views != null ? formatFull(m.views) : undefined}
      >
        {m.views != null ? formatCompact(m.views) : <Dash />}
      </TableCell>
      <TableCell
        className={cn(cell, 'text-muted-foreground tabular-nums')}
        title={m.lastPostAt ? formatLongDate(m.lastPostAt) : undefined}
      >
        {m.lastPostAt ? formatShortDate(m.lastPostAt) : <Dash />}
      </TableCell>
      <TableCell className={cell}>
        {count &&
        (format?.hasPlaybook ||
          count.logs ||
          count.assets ||
          count.inspiration) ? (
          <span className="flex items-center gap-2.5 text-xs text-muted-foreground tabular-nums">
            {format?.hasPlaybook ? (
              <span
                className="flex items-center text-foreground"
                title={t('formats_ssot_playbook')}
              >
                <BookOpenIcon className="size-3.5" />
                <span className="sr-only">{t('formats_ssot_playbook')}</span>
              </span>
            ) : null}
            {count.logs ? (
              <span
                className="flex items-center gap-0.5"
                title={t('formats_ssot_learnings', { count: count.logs })}
              >
                <NotebookPenIcon className="size-3.5" />
                {count.logs}
              </span>
            ) : null}
            {count.assets ? (
              <span
                className="flex items-center gap-0.5"
                title={t('formats_table_assets', { count: count.assets })}
              >
                <ImageIcon className="size-3.5" />
                {count.assets}
              </span>
            ) : null}
            {count.inspiration ? (
              <span
                className="flex items-center gap-0.5"
                title={t('formats_ssot_inspiration', {
                  count: count.inspiration,
                })}
              >
                <LightbulbIcon className="size-3.5" />
                {count.inspiration}
              </span>
            ) : null}
          </span>
        ) : (
          <Dash />
        )}
      </TableCell>
      <TableCell
        className={cn(cell, 'text-muted-foreground tabular-nums')}
        title={format ? formatLongDate(format.updatedAt) : undefined}
      >
        {format ? formatShortDate(format.updatedAt) : <Dash />}
      </TableCell>
      <TableCell className={cn(cell, pinned, 'w-8 pe-2 text-right')}>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className={cn(above, 'size-8 text-muted-foreground md:size-6')}
                aria-label={t('formats_ssot_more_actions')}
              />
            }
          >
            <EllipsisIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem render={<Link href={href} />}>
              <BookOpenIcon />
              {t('formats_ssot_open_details')}
            </DropdownMenuItem>
            {format ? (
              <>
                <DropdownMenuItem onClick={() => actions.onEdit(format.id)}>
                  <PencilIcon />
                  {t('formats_edit_title')}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => actions.onMerge(format)}>
                  <MergeIcon />
                  {t('formats_ssot_merge')}
                </DropdownMenuItem>
              </>
            ) : null}
            {account ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() =>
                    actions.onEditAssignment(account.channel, row.formatId)
                  }
                >
                  <LayersIcon />
                  {t('formats_table_edit_status')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={
                    <Link href={analyticsHref(account.channel.id, days)} />
                  }
                >
                  <ChartLineIcon />
                  {t('formats_open_analytics')}
                </DropdownMenuItem>
              </>
            ) : others.length ? (
              <>
                <DropdownMenuSeparator />
                <AddToAccountSub
                  others={others}
                  onAdd={(channel) =>
                    actions.onAddToAccount(channel, row.formatId)
                  }
                />
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </TableRow>
  );
};

export const FormatsTable = ({
  groups,
  showApp,
  perAccount,
  sort,
  onSort,
  channels,
  days,
  actions,
}: {
  groups: TableGroup[];
  showApp: boolean;
  /** grouped by account: status and numbers are of that account */
  perAccount: boolean;
  sort: Sort;
  onSort: (key: SortKey) => void;
  /** the accounts of the filter, to add a format to */
  channels: OverviewChannel[];
  days: number;
  actions: FormatsTableActions;
}) => {
  const t = useT();
  const columns = showApp ? 13 : 12;
  const sortProps = { sort, onSort };
  return (
    <Table
      containerClassName="max-h-[calc(100svh-7rem)] overflow-auto rounded-lg border bg-background"
      className="border-separate border-spacing-0 [&_td]:border-b [&_tr:last-child>td]:border-b-0"
    >
      <TableHeader className="[&_tr]:border-b-0">
        <TableRow className="hover:bg-transparent">
          <SortHead
            sortKey="name"
            label={t('formats_format')}
            className="ps-3"
            {...sortProps}
          />
          {showApp ? (
            <SortHead
              sortKey="app"
              label={t('formats_ssot_app')}
              {...sortProps}
            />
          ) : null}
          <SortHead
            sortKey="lifecycle"
            label={t('formats_ssot_lifecycle')}
            {...sortProps}
          />
          <TableHead className={head}>{t('formats_ssot_kind')}</TableHead>
          <SortHead
            sortKey="accounts"
            label={
              perAccount
                ? t('formats_table_status_here')
                : t('formats_accounts')
            }
            {...sortProps}
          />
          <SortHead
            sortKey="posts"
            label={t('formats_metric_posts', { count: 2 })}
            numeric
            {...sortProps}
          />
          <SortHead
            sortKey="median"
            label={t('formats_ssot_kpi_median')}
            title={t('formats_ssot_kpi_median_title')}
            numeric
            {...sortProps}
          />
          <SortHead
            sortKey="hitRate"
            label={t('formats_ssot_kpi_hit_rate')}
            numeric
            {...sortProps}
          />
          <SortHead
            sortKey="views"
            label={t('formats_metric_views')}
            numeric
            {...sortProps}
          />
          <SortHead
            sortKey="lastPost"
            label={t('formats_metric_last_post')}
            {...sortProps}
          />
          <TableHead className={head}>{t('formats_table_content')}</TableHead>
          <SortHead
            sortKey="updated"
            label={t('formats_table_updated')}
            {...sortProps}
          />
          <TableHead className={cn(head, 'right-0 z-30 w-8')}>
            <span className="sr-only">{t('formats_ssot_more_actions')}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {groups.map((group) => (
          <Fragment key={group.key}>
            {group.header ? (
              <TableRow className="hover:bg-transparent">
                <TableCell
                  colSpan={columns}
                  className="bg-muted/40 px-0 py-0 whitespace-normal"
                >
                  {group.header}
                </TableCell>
              </TableRow>
            ) : null}
            {group.rows.length ? (
              group.rows.map((row) => (
                <Row
                  key={row.key}
                  row={row}
                  showApp={showApp}
                  channels={channels}
                  days={days}
                  actions={actions}
                />
              ))
            ) : group.empty ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columns} className="p-0">
                  {group.empty}
                </TableCell>
              </TableRow>
            ) : null}
          </Fragment>
        ))}
      </TableBody>
    </Table>
  );
};

/* ----------------------------------------------------------- group rows */

/** stays at the left edge while the table scrolls sideways */
const GroupBar = ({ children }: { children: ReactNode }) => (
  <div className="sticky left-0 flex w-max max-w-[calc(100vw-2rem)] min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 md:max-w-none">
    {children}
  </div>
);

export const AppGroupHeader = ({
  title,
  count,
}: {
  title: string;
  count: number;
}) => {
  const t = useT();
  return (
    <GroupBar>
      <span className="text-xs font-semibold">{title}</span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {t('formats_table_count', { count })}
      </span>
    </GroupBar>
  );
};

export const AccountGroupHeader = ({
  channel,
  days,
  showApp,
  onAssign,
  onManageApp,
}: {
  channel: OverviewChannel;
  days: number;
  showApp: boolean;
  onAssign: () => void;
  onManageApp: () => void;
}) => {
  const t = useT();
  const me = useUser();
  const setResponsible = useResponsibleSheet();
  const without = channel.feed?.withoutFormat;
  return (
    <GroupBar>
      <span className="flex min-w-0 items-center gap-2">
        <ChannelAvatar
          name={channel.name}
          picture={channel.picture}
          identifier={channel.identifier}
          handle={channel.handle}
          disabled={channel.disabled}
          size="xs"
        />
        <span className="truncate text-xs font-semibold">{channel.name}</span>
        {showApp && channel.app ? (
          <Badge variant="outline" className={pill}>
            {channel.app.name}
          </Badge>
        ) : null}
        {channel.disabled ? (
          <Badge
            variant="outline"
            className={cn(pill, 'text-muted-foreground')}
          >
            {t('formats_disabled')}
          </Badge>
        ) : null}
      </span>
      <span className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
        {channel.feed
          ? `${t('formats_channel_summary', {
              count: channel.feed.posts,
              days,
            })}${
              channel.feed.views != null
                ? ` · ${t('formats_channel_views', {
                    views: formatCompact(channel.feed.views),
                  })}`
                : ''
            }`
          : null}
        {channel.feedError ? (
          <Tooltip>
            <TooltipTrigger
              render={<span className="flex items-center gap-1" />}
            >
              <TriangleAlertIcon className="size-3.5 text-warning" />
              {t('formats_feed_failed')}
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              {channel.feedError}
            </TooltipContent>
          </Tooltip>
        ) : without?.posts ? (
          <span>· {t('formats_without_format', { count: without.posts })}</span>
        ) : null}
      </span>
      <span className="flex items-center gap-0.5">
        <ChannelResponsible channelId={channel.id} size="xs" />
        <Link
          href={analyticsHref(channel.id, days)}
          className={buttonVariants({
            variant: 'ghost',
            size: 'icon-sm',
            className: 'size-8 text-muted-foreground md:size-6',
          })}
          aria-label={t('formats_open_analytics')}
          title={t('formats_open_analytics')}
        >
          <ChartLineIcon />
        </Link>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 px-2 text-xs text-muted-foreground md:h-6"
          onClick={onAssign}
        >
          <PlusIcon data-icon="inline-start" />
          {t('formats_format')}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="size-8 text-muted-foreground md:size-6"
                aria-label={t('formats_account_actions')}
              />
            }
          >
            <EllipsisIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={onAssign}>
              <PlusIcon />
              {t('formats_assign_title')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onManageApp}>
              <LayersIcon />
              {t('formats_change_app')}
            </DropdownMenuItem>
            {me?.role === 'ADMIN' && (
              <DropdownMenuItem onClick={() => setResponsible(channel)}>
                <UsersRoundIcon />
                {t('responsible_set')}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </span>
    </GroupBar>
  );
};

/** the row of an account without any format */
export const AccountEmptyRow = ({ onAssign }: { onAssign: () => void }) => {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onAssign}
      className="sticky left-0 flex w-full max-w-[calc(100vw-2rem)] flex-col items-start px-3 py-2 text-left text-xs outline-none hover:bg-muted/40 focus-visible:bg-muted/40 md:max-w-none"
    >
      <span className="font-medium">{t('formats_account_empty_title')}</span>
      <span className="text-muted-foreground">
        {t('formats_account_empty_description')}
      </span>
    </button>
  );
};

export const TableSkeleton = () => (
  <div className="flex flex-col gap-px overflow-hidden rounded-lg border">
    {Array.from({ length: 8 }, (_, i) => (
      <Skeleton key={i} className="h-10 rounded-none" />
    ))}
  </div>
);
