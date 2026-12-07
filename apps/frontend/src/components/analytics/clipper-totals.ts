import type { OverviewChannel } from '@vibeschedule/helpers/utils/analytics.types';
import type { TeamUser } from '@vibeschedule/helpers/channels/channel.filter';

export interface ClipperTotal {
  clipper: TeamUser;
  /** their accounts among the channels of the overview */
  accounts: number;
  posts: number;
  previousPosts: number;
  /** the overview's primary metric (e.g. Aufrufe), summed by label */
  value: number;
  previousValue: number;
}

/**
 * The overview channels summed per clipper responsible for them, the primary
 * metric by label like the overview summary. Channels without a clipper are
 * left out, a channel with two clippers counts for both. Most views first.
 */
export function clipperTotals(
  channels: OverviewChannel[],
  usersOf: (channelId: string) => TeamUser[] | undefined,
  primaryLabel: string | null
): ClipperTotal[] {
  const totals = new Map<string, ClipperTotal>();
  for (const c of channels) {
    const key = c.metrics.find((m) => m.label === primaryLabel)?.key;
    const value = (period: 'current' | 'previous') =>
      key ? c[period].metrics[key] ?? 0 : 0;
    for (const clipper of usersOf(c.channel.id) ?? []) {
      if (clipper.role !== 'CLIPPER') continue;
      const total = totals.get(clipper.id) ?? {
        clipper,
        accounts: 0,
        posts: 0,
        previousPosts: 0,
        value: 0,
        previousValue: 0,
      };
      total.accounts += 1;
      total.posts += c.current.posts;
      total.previousPosts += c.previous.posts;
      total.value += value('current');
      total.previousValue += value('previous');
      totals.set(clipper.id, total);
    }
  }
  const name = (t: ClipperTotal) => t.clipper.name || t.clipper.email;
  return [...totals.values()].sort(
    (a, b) =>
      b.value - a.value ||
      b.posts - a.posts ||
      name(a).localeCompare(name(b), 'de')
  );
}
