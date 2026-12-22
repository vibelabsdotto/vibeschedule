'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BoxesIcon,
  LayersIcon,
  PlusIcon,
  SearchIcon,
  UsersIcon,
  XIcon,
} from 'lucide-react';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import {
  PageBody,
  PageHeader,
} from '@vibeschedule/frontend/components/layout/page-header';
import { FeedStateLine } from '@vibeschedule/frontend/components/layout/feed-state';
import {
  Button,
  buttonVariants,
} from '@vibeschedule/frontend/components/ui/button';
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
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@vibeschedule/frontend/components/ui/input-group';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@vibeschedule/frontend/components/ui/select';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@vibeschedule/frontend/components/ui/toggle-group';
import { NO_APP } from '@vibeschedule/helpers/channels/channel.filter';
import { usePersistedFilters } from '@vibeschedule/frontend/lib/use-persisted-filters';
import { ResponsibleFilter } from '@vibeschedule/frontend/components/team/responsible';
import {
  Format,
  FORMAT_KINDS,
  FORMAT_LIFECYCLES,
  FormatKind,
  OverviewChannel,
  PERIODS,
  useApps,
  useFormats,
  useOverview,
} from '@vibeschedule/frontend/components/formats/formats.data';
import {
  kindLabelKey,
  lifecycleLabelKey,
} from '@vibeschedule/frontend/components/formats/formats.ui';
import {
  accountRows,
  formatMatches,
  formatRows,
  FormatTableRow,
  GroupBy,
  groupByApp,
  LifecycleFilter,
  nextSort,
  parseGroupBy,
  parseSort,
  scopeFormats,
  searchMatches,
  serializeSort,
  Sort,
  sortRows,
} from '@vibeschedule/frontend/components/formats/formats.rows';
import {
  AccountEmptyRow,
  AccountGroupHeader,
  AppGroupHeader,
  FormatsTable,
  FormatsTableActions,
  TableGroup,
  TableSkeleton,
} from '@vibeschedule/frontend/components/formats/formats.table';
import {
  AppsSheet,
  AssignSheet,
  AssignSheetState,
  FormatSheet,
  FormatSheetState,
  MergeFormatDialog,
} from '@vibeschedule/frontend/components/formats/formats.sheets';

const ALL = 'all';

const channelRef = (channel: OverviewChannel) => ({
  id: channel.id,
  name: channel.name,
  picture: channel.picture,
  handle: channel.handle,
  identifier: channel.identifier,
});

const FILTER_KEYS = [
  'app',
  'user',
  'clippers',
  'days',
  'group',
  'sort',
  'kind',
  'lang',
  'life',
];

const useQueryState = () => {
  const { ready, params, setParams } = usePersistedFilters(
    'formats',
    FILTER_KEYS
  );
  const days = Number(params.get('days'));
  const kind = params.get('kind');
  const life = params.get('life');
  return {
    ready,
    app: params.get('app'),
    user: params.get('user'),
    clippers: params.get('clippers'),
    days: PERIODS.includes(days) ? days : 30,
    group: parseGroupBy(params.get('group')),
    sort: parseSort(params.get('sort')),
    kind: FORMAT_KINDS.find((k) => k === kind) || null,
    lang: params.get('lang'),
    life: (life === 'all' || FORMAT_LIFECYCLES.some((l) => l === life)
      ? life
      : 'current') as LifecycleFilter,
    setApp: (app: string | null) => setParams({ app }),
    setUser: (user: string | null) => setParams({ user }),
    setClippers: (clippers: string | null) => setParams({ clippers }),
    setDays: (value: number) =>
      setParams({ days: value === 30 ? null : String(value) }),
    setGroup: (value: GroupBy) =>
      setParams({ group: value === 'none' ? null : value }),
    setSort: (value: Sort) => setParams({ sort: serializeSort(value) }),
    setKind: (value: FormatKind | null) => setParams({ kind: value }),
    setLang: (value: string | null) => setParams({ lang: value }),
    setLife: (value: LifecycleFilter) =>
      setParams({ life: value === 'current' ? null : value }),
    showAllFormats: () => setParams({ kind: null, lang: null, life: 'all' }),
  };
};

const FilterSelect = ({
  value,
  items,
  label,
  onChange,
}: {
  value: string;
  items: { value: string; label: string }[];
  label: string;
  onChange: (value: string) => void;
}) => (
  <Select
    value={value}
    items={items}
    onValueChange={(v) => v && onChange(String(v))}
  >
    <SelectTrigger
      className="data-[size=default]:h-10 max-md:min-w-0 max-md:flex-1 md:data-[size=default]:h-8"
      aria-label={label}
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

export const FormatsPage = () => {
  const t = useT();
  const {
    ready,
    app,
    user,
    clippers,
    days,
    group,
    sort,
    kind,
    lang,
    life,
    setApp,
    setUser,
    setClippers,
    setDays,
    setGroup,
    setSort,
    setKind,
    setLang,
    setLife,
    showAllFormats,
  } = useQueryState();
  const { data: apps } = useApps();
  const { data: formats } = useFormats();
  const overview = useOverview(app, user, clippers, days, ready);
  const channels = overview.data?.channels;
  const summaries = overview.data?.formatSummaries;

  const [query, setQuery] = useState('');
  const [formatSheet, setFormatSheet] = useState<FormatSheetState | null>(null);
  const [assignSheet, setAssignSheet] = useState<AssignSheetState | null>(null);
  const [appsOpen, setAppsOpen] = useState(false);
  const [mergeTarget, setMergeTarget] = useState<Format | null>(null);

  const appItems = useMemo(
    () => [
      { value: ALL, label: t('formats_all_apps') },
      ...(apps || []).map((a) => ({ value: a.id, label: a.name })),
      { value: NO_APP, label: t('formats_no_app') },
    ],
    [apps, t]
  );
  const periodItems = PERIODS.map((d) => ({
    value: String(d),
    label: t('last_days', { days: d }),
  }));
  const kindItems = [
    { value: ALL, label: t('formats_ssot_kind_all') },
    ...FORMAT_KINDS.map((k) => ({ value: k, label: t(kindLabelKey[k]) })),
  ];
  const languages = useMemo(
    () =>
      [
        ...new Set(
          (formats || []).flatMap((f) => (f.language ? [f.language] : []))
        ),
      ].sort(),
    [formats]
  );
  const languageItems = [
    { value: ALL, label: t('formats_ssot_language_all') },
    ...languages.map((l) => ({ value: l, label: l.toUpperCase() })),
    // a saved filter for a language no format has any more stays selectable
    ...(lang && !languages.includes(lang)
      ? [{ value: lang, label: lang.toUpperCase() }]
      : []),
  ];
  const lifecycleItems = [
    { value: 'current', label: t('formats_ssot_lifecycle_current') },
    { value: 'all', label: t('formats_ssot_lifecycle_all') },
    ...FORMAT_LIFECYCLES.map((l) => ({
      value: l,
      label: t(lifecycleLabelKey[l]),
    })),
  ];
  const groupItems: { value: GroupBy; label: string }[] = [
    { value: 'none', label: t('formats_table_group_none') },
    { value: 'app', label: t('formats_table_group_app') },
    { value: 'account', label: t('formats_table_group_account') },
  ];

  const formatsById = useMemo(
    () => new Map((formats || []).map((f) => [f.id, f])),
    [formats]
  );

  // grouped by account: per app, accounts without an app last
  const orderedChannels = useMemo(() => {
    if (!channels) return [];
    if (app) return channels;
    const appIds = new Set((apps || []).map((a) => a.id));
    return [
      ...(apps || []).flatMap((a) =>
        channels.filter((c) => c.app?.id === a.id)
      ),
      ...channels.filter((c) => !c.app || !appIds.has(c.app.id)),
    ];
  }, [channels, apps, app]);

  // a new format is made for the app the page shows
  const createState: FormatSheetState = {
    mode: 'create',
    ...(app && app !== NO_APP ? { appId: app } : {}),
  };

  const openAssign = (channel: OverviewChannel, formatId?: string) =>
    setAssignSheet({ channel: channelRef(channel), formatId });

  const tableActions: FormatsTableActions = {
    onEdit: (formatId) => setFormatSheet({ mode: 'edit', formatId }),
    onMerge: setMergeTarget,
    onEditAssignment: (channel, formatId) => openAssign(channel, formatId),
    onAddToAccount: (channel, formatId) =>
      setAssignSheet({
        channel: channelRef(channel),
        presetFormatId: formatId,
      }),
  };

  const noApps = apps && !apps.length;
  const noFormats = formats && !formats.length;

  const filterBar = (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          value={[app || ALL]}
          onValueChange={(v) =>
            v.length && setApp(v[0] === ALL ? null : String(v[0]))
          }
          variant="outline"
          spacing={0}
          className="max-md:hidden"
          aria-label={t('formats_filter_app')}
        >
          {appItems.map((item) => (
            <ToggleGroupItem
              key={item.value}
              value={item.value}
              className="h-8 px-3 text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
            >
              {item.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Select
          value={app || ALL}
          items={appItems}
          onValueChange={(v) => setApp(!v || v === ALL ? null : String(v))}
        >
          <SelectTrigger
            className="min-w-0 flex-1 data-[size=default]:h-10 md:hidden"
            aria-label={t('formats_filter_app')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {appItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <ResponsibleFilter
          value={user}
          onChange={setUser}
          clippers={clippers}
          onClippersChange={setClippers}
          className="data-[size=default]:h-10 max-md:min-w-0 max-md:flex-1 md:data-[size=default]:h-8"
        />
        <Select
          value={String(days)}
          items={periodItems}
          onValueChange={(v) => v && setDays(Number(v))}
        >
          <SelectTrigger
            className="data-[size=default]:h-10 max-md:basis-full md:data-[size=default]:h-8"
            aria-label={t('formats_period')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {periodItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <InputGroup className="h-10 max-md:basis-full md:h-8 md:w-64">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
            placeholder={t('formats_table_search')}
            aria-label={t('formats_table_search')}
          />
          {query ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label={t('formats_table_search_clear')}
                onClick={() => setQuery('')}
              >
                <XIcon />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>
        <FilterSelect
          value={kind || ALL}
          items={kindItems}
          label={t('formats_ssot_filter_kind')}
          onChange={(v) => setKind(v === ALL ? null : (v as FormatKind))}
        />
        <FilterSelect
          value={lang || ALL}
          items={languageItems}
          label={t('formats_ssot_filter_language')}
          onChange={(v) => setLang(v === ALL ? null : v)}
        />
        <FilterSelect
          value={life}
          items={lifecycleItems}
          label={t('formats_ssot_filter_lifecycle')}
          onChange={(v) => setLife(v as LifecycleFilter)}
        />
        <div className="flex items-center gap-2 max-md:basis-full md:ml-auto">
          <span className="text-xs text-muted-foreground max-md:hidden">
            {t('formats_table_group')}
          </span>
          <FilterSelect
            value={group}
            items={groupItems}
            label={t('formats_table_group')}
            onChange={(v) => setGroup(v as GroupBy)}
          />
        </div>
      </div>
    </div>
  );

  const hint = noApps ? (
    <Alert>
      <BoxesIcon />
      <AlertTitle>{t('formats_hint_apps_title')}</AlertTitle>
      <AlertDescription>{t('formats_hint_apps_description')}</AlertDescription>
      <AlertAction>
        <Button size="sm" variant="outline" onClick={() => setAppsOpen(true)}>
          {t('formats_hint_apps_action')}
        </Button>
      </AlertAction>
    </Alert>
  ) : noFormats ? (
    <Alert>
      <LayersIcon />
      <AlertTitle>{t('formats_hint_formats_title')}</AlertTitle>
      <AlertDescription>
        {t('formats_hint_formats_description')}
      </AlertDescription>
      <AlertAction>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setFormatSheet(createState)}
        >
          {t('formats_new_title')}
        </Button>
      </AlertAction>
    </Alert>
  ) : null;

  const content = () => {
    if (overview.error) {
      return (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyTitle>{t('formats_load_failed')}</EmptyTitle>
            <EmptyDescription>{overview.error.message}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" onClick={() => overview.mutate()}>
              {t('formats_retry')}
            </Button>
          </EmptyContent>
        </Empty>
      );
    }
    if (!channels || !formats) return <TableSkeleton />;
    if (!channels.length) {
      return app || user ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersIcon />
            </EmptyMedia>
            <EmptyTitle>{t('formats_empty_filter_title')}</EmptyTitle>
            <EmptyDescription>
              {t('formats_empty_filter_description')}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" onClick={() => setAppsOpen(true)}>
              {t('formats_manage_apps')}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersIcon />
            </EmptyMedia>
            <EmptyTitle>{t('formats_empty_accounts_title')}</EmptyTitle>
            <EmptyDescription>
              {t('formats_empty_accounts_description')}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link href="/launches" className={buttonVariants()}>
              {t('formats_empty_accounts_action')}
            </Link>
          </EmptyContent>
        </Empty>
      );
    }
    if (!formats.length && group !== 'account') {
      return (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LayersIcon />
            </EmptyMedia>
            <EmptyTitle>{t('formats_hint_formats_title')}</EmptyTitle>
            <EmptyDescription>
              {t('formats_hint_formats_description')}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => setFormatSheet(createState)}>
              <PlusIcon data-icon="inline-start" />
              {t('formats_new_title')}
            </Button>
          </EmptyContent>
        </Empty>
      );
    }

    const filters = { kind, lang, life };
    // with an app or person filter, formats of other accounts are only noise
    const { shown, idle, hidden } = scopeFormats({
      formats,
      channels,
      app,
      narrowed: !!app || !!user,
      filters,
      noApp: NO_APP,
    });
    const found = (row: FormatTableRow) => searchMatches(row, query);

    let groups: TableGroup[];
    if (group === 'account') {
      groups = orderedChannels.flatMap((channel) => {
        const rows = sortRows(
          accountRows(
            channel,
            formatsById,
            summaries,
            (f) => !f || formatMatches(filters, f)
          ).filter(found),
          sort
        );
        // an account without formats offers to assign one, unless searching
        const bare = !channel.formats.length && !query.trim();
        if (!rows.length && !bare) return [];
        return [
          {
            key: channel.id,
            header: (
              <AccountGroupHeader
                channel={channel}
                days={overview.data!.days}
                showApp={!app}
                onAssign={() => openAssign(channel)}
                onManageApp={() => setAppsOpen(true)}
              />
            ),
            rows,
            empty: bare ? (
              <AccountEmptyRow onAssign={() => openAssign(channel)} />
            ) : undefined,
          },
        ];
      });
    } else {
      const rows = sortRows(
        formatRows(shown, channels, summaries).filter(found),
        sort
      );
      groups =
        group === 'app'
          ? groupByApp(rows, apps || [], NO_APP).map((g) => ({
              key: g.key,
              header: (
                <AppGroupHeader
                  title={g.title ?? t('formats_no_app')}
                  count={g.rows.length}
                />
              ),
              rows: g.rows,
            }))
          : [{ key: 'all', rows }];
    }
    const total = groups.reduce((sum, g) => sum + g.rows.length, 0);
    const empty = !groups.some((g) => g.rows.length || g.empty);

    return (
      <div className="flex flex-col gap-3">
        {!empty ? (
          <FormatsTable
            groups={groups}
            showApp={!app && group === 'none'}
            perAccount={group === 'account'}
            sort={sort}
            onSort={(key) => setSort(nextSort(sort, key))}
            channels={channels}
            days={overview.data!.days}
            actions={tableActions}
          />
        ) : query.trim() ? (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchIcon />
              </EmptyMedia>
              <EmptyTitle>
                {t('formats_table_search_empty_title', { query: query.trim() })}
              </EmptyTitle>
              <EmptyDescription>
                {t('formats_table_search_empty_description')}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="outline" onClick={() => setQuery('')}>
                {t('formats_table_search_clear')}
              </Button>
            </EmptyContent>
          </Empty>
        ) : hidden > 0 ? (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LayersIcon />
              </EmptyMedia>
              <EmptyTitle>{t('formats_ssot_empty_filter_title')}</EmptyTitle>
              <EmptyDescription>
                {t('formats_ssot_empty_filter_description')}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="outline" onClick={showAllFormats}>
                {t('formats_ssot_show_all')}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LayersIcon />
              </EmptyMedia>
              <EmptyTitle>{t('formats_empty_view_title')}</EmptyTitle>
              <EmptyDescription>
                {t('formats_empty_view_description')}
              </EmptyDescription>
            </EmptyHeader>
            {group !== 'account' ? (
              <EmptyContent>
                <Button variant="outline" onClick={() => setGroup('account')}>
                  {t('formats_table_group_account')}
                </Button>
              </EmptyContent>
            ) : null}
          </Empty>
        )}
        <div className="flex flex-col gap-1 text-sm text-muted-foreground">
          {!empty ? (
            <p className="tabular-nums">
              {t('formats_table_count', { count: total })}
            </p>
          ) : null}
          {idle.length && group !== 'account' ? (
            <p>
              {t('formats_idle_in_app', { count: idle.length })}{' '}
              {idle.map((f, i) => (
                <span key={f.id}>
                  {i ? ', ' : ''}
                  <Link
                    href={`/formats/${f.id}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {f.name}
                  </Link>
                </span>
              ))}
            </p>
          ) : null}
          {hidden > 0 && !empty ? (
            <p>
              {t('formats_ssot_hidden_by_filter', { count: hidden })}{' '}
              <button
                type="button"
                className="font-medium text-foreground underline-offset-4 hover:underline"
                onClick={showAllFormats}
              >
                {t('formats_ssot_show_all')}
              </button>
            </p>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <PageBody>
      <PageHeader
        title={t('formats')}
        description={t('formats_page_description')}
        actions={
          <>
            <Button
              variant="outline"
              className="h-10 md:h-8"
              onClick={() => setAppsOpen(true)}
            >
              <BoxesIcon data-icon="inline-start" />
              {t('formats_apps')}
            </Button>
            <Button
              className="h-10 md:h-8"
              onClick={() => setFormatSheet(createState)}
            >
              <PlusIcon data-icon="inline-start" />
              {t('formats_new_title')}
            </Button>
          </>
        }
      />
      {filterBar}
      {hint}
      <FeedStateLine state={overview.data} />
      {content()}
      <FormatSheet state={formatSheet} onClose={() => setFormatSheet(null)} />
      <AssignSheet
        state={assignSheet}
        onClose={() => setAssignSheet(null)}
        onEditFormat={(formatId) => {
          setAssignSheet(null);
          setFormatSheet({ mode: 'edit', formatId });
        }}
      />
      <AppsSheet open={appsOpen} onClose={() => setAppsOpen(false)} />
      <MergeFormatDialog
        target={mergeTarget}
        onClose={() => setMergeTarget(null)}
      />
    </PageBody>
  );
};
