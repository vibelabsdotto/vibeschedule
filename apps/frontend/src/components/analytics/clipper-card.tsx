'use client';

import { useMemo } from 'react';
import type { OverviewChannel } from '@vibeschedule/helpers/utils/analytics.types';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import { initials } from '@vibeschedule/frontend/components/settings/profile.component';
import {
  Avatar,
  AvatarFallback,
} from '@vibeschedule/frontend/components/ui/avatar';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@vibeschedule/frontend/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@vibeschedule/frontend/components/ui/table';
import { DeltaBadge } from '@vibeschedule/frontend/components/analytics/bits';
import {
  formatCount,
  formatInt,
  percentChange,
} from '@vibeschedule/frontend/components/analytics/format';
import { useChannels } from '@vibeschedule/frontend/components/analytics/use-analytics';
import {
  clipperTotals,
  type ClipperTotal,
} from '@vibeschedule/frontend/components/analytics/clipper-totals';

const displayName = (total: ClipperTotal) =>
  total.clipper.name || total.clipper.email;

/**
 * The overview summed per clipper, for the view with only clipper channels.
 * Picking a clipper filters the page to their accounts.
 */
export function ClipperCard({
  channels,
  primaryLabel,
  label,
  prevHint,
  onPick,
}: {
  channels: OverviewChannel[];
  primaryLabel: string | null;
  label: string;
  prevHint: string;
  onPick: (userId: string) => void;
}) {
  const t = useT();
  const list = useChannels();
  const totals = useMemo(() => {
    const users = new Map((list.data ?? []).map((c) => [c.id, c.users]));
    return clipperTotals(channels, (id) => users.get(id), primaryLabel);
  }, [list.data, channels, primaryLabel]);

  // one clipper is what the cards above already show
  if (totals.length < 2) return null;

  const avg = (total: ClipperTotal) =>
    total.posts ? total.value / total.posts : null;
  const change = (total: ClipperTotal) =>
    percentChange(total.value, total.previousValue);

  return (
    <Card className="@container">
      <CardHeader>
        <CardTitle>{t('analytics_by_clipper')}</CardTitle>
        <CardDescription>
          {t('analytics_by_clipper_hint', { label })}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y rounded-lg border @3xl:hidden">
          {totals.map((total) => (
            <li key={total.clipper.id}>
              <button
                type="button"
                onClick={() => onPick(total.clipper.id)}
                className="flex w-full items-center gap-3 p-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <Avatar>
                  <AvatarFallback>{initials(displayName(total))}</AvatarFallback>
                </Avatar>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm font-medium">
                    {displayName(total)}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {t('analytics_accounts_count', { count: total.accounts })}
                    {' · '}
                    {t('analytics_posts_count', { count: total.posts })}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-0.5">
                  <span className="text-sm font-semibold tabular-nums">
                    {formatCount(total.value)}
                  </span>
                  <DeltaBadge value={change(total)} />
                </span>
              </button>
            </li>
          ))}
        </ul>

        <div className="hidden overflow-hidden rounded-lg border @3xl:block">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t('responsible_clippers')}</TableHead>
                <TableHead className="text-right">
                  {t('analytics_accounts')}
                </TableHead>
                <TableHead className="text-right">{t('analytics_posts')}</TableHead>
                <TableHead className="text-right">{label}</TableHead>
                <TableHead>{t('analytics_change')}</TableHead>
                <TableHead className="text-right">
                  {t('analytics_avg_per_post', { label })}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {totals.map((total) => (
                <TableRow
                  key={total.clipper.id}
                  className="cursor-pointer"
                  onClick={() => onPick(total.clipper.id)}
                >
                  <TableCell className="max-w-0 w-[32%]">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPick(total.clipper.id);
                      }}
                      className="flex w-full min-w-0 items-center gap-3 rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <Avatar>
                        <AvatarFallback>
                          {initials(displayName(total))}
                        </AvatarFallback>
                      </Avatar>
                      <span className="truncate font-medium">
                        {displayName(total)}
                      </span>
                    </button>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatInt(total.accounts)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatInt(total.posts)}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">
                    {formatInt(total.value)}
                  </TableCell>
                  <TableCell>
                    <DeltaBadge value={change(total)} hint={prevHint} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatCount(avg(total))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
