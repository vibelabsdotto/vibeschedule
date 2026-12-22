'use client';

import { useAppList, useChannelList } from '@vibeschedule/frontend/lib/shared-data';

import useSWR from 'swr';
import { useFetch } from '@vibeschedule/helpers/utils/custom.fetch';
import type {
  AccountAnalytics,
  AnalyticsOverview,
  FeedState,
} from '@vibeschedule/helpers/utils/analytics.types';
import { useFeedPolling } from '@vibeschedule/frontend/components/layout/feed-state';
import type { TeamUser } from '@vibeschedule/helpers/channels/channel.filter';

export const PERIODS = [7, 14, 30, 90] as const;

export interface AppItem {
  id: string;
  name: string;
}

export interface ChannelItem {
  id: string;
  name: string;
  picture: string | null;
  identifier: string;
  disabled: boolean;
  app: AppItem | null;
  users?: TeamUser[];
}

const swrOptions = {
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  keepPreviousData: true,
  shouldRetryOnError: false,
};

function useJson<T extends FeedState>(url: string | null) {
  const fetch = useFetch();
  const load = async (path: string) => {
    const res = await fetch(path);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.message || `HTTP ${res.status}`);
    }
    return res.json();
  };
  const swr = useSWR<T>(url, load, swrOptions);
  useFeedPolling(swr.data, swr.mutate);
  // has the backend fetch the feeds anew, polling brings the new numbers
  const refresh = () =>
    url
      ? swr.mutate(load(`${url}${url.includes('?') ? '&' : '?'}fresh=1`), {
          revalidate: false,
        })
      : Promise.resolve(undefined);
  return { ...swr, refresh };
}

export function useOverview(
  days: number,
  app: string | null,
  user: string | null,
  clippers: string | null,
  enabled = true
) {
  const query = new URLSearchParams({ days: String(days) });
  if (app) query.set('app', app);
  if (user) query.set('user', user);
  if (clippers) query.set('clippers', clippers);
  return useJson<AnalyticsOverview>(
    enabled ? `/analytics/overview?${query}` : null
  );
}

export function useAccount(id: string | null, days: number) {
  return useJson<AccountAnalytics>(
    id ? `/analytics/account/${encodeURIComponent(id)}?days=${days}` : null
  );
}

export function useApps() {
  return useAppList<AppItem>();
}

export function useChannels() {
  return useChannelList<ChannelItem>();
}

export type OverviewState = ReturnType<typeof useOverview>;
export type AccountState = ReturnType<typeof useAccount>;

const REACH_LABELS = ['Aufrufe', 'Impressionen', 'Reichweite'];

// interactions (likes, comments, …) per view, from metric sums by label
export function engagementByLabel(
  metrics: Record<string, number>,
  primaryLabel: string | null
) {
  if (!primaryLabel || !REACH_LABELS.includes(primaryLabel)) return null;
  const reach = metrics[primaryLabel];
  if (!reach) return null;
  const engaged = Object.entries(metrics)
    .filter(([label]) => !REACH_LABELS.includes(label))
    .reduce((sum, [, value]) => sum + value, 0);
  return engaged / reach;
}
