'use client';

import { useCallback } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { useJson } from '@vibeschedule/frontend/lib/use-json';
import {
  APPS_KEY,
  CHANNELS_KEY,
  useAppList,
  useChannelList,
} from '@vibeschedule/frontend/lib/shared-data';
import { useFeedPolling } from '@vibeschedule/frontend/components/layout/feed-state';
import type { FeedState } from '@vibeschedule/helpers/utils/analytics.types';
import type {
  FormatResource,
  FormatSpec,
  FormatSummaryStats,
} from '@vibeschedule/helpers/formats/format.metrics';

export type FormatStatus = 'ACTIVE' | 'TESTING' | 'PAUSED';

export const FORMAT_STATUSES: FormatStatus[] = ['ACTIVE', 'TESTING', 'PAUSED'];

/** what kind of post a format makes */
export type FormatKind = 'PHOTO' | 'VIDEO' | 'UGC';

export const FORMAT_KINDS: FormatKind[] = ['PHOTO', 'VIDEO', 'UGC'];

/** where a format stands overall; FormatStatus is per account */
export type FormatLifecycle =
  | 'IDEA'
  | 'TESTING'
  | 'ACTIVE'
  | 'PAUSED'
  | 'RETIRED';

export const FORMAT_LIFECYCLES: FormatLifecycle[] = [
  'IDEA',
  'TESTING',
  'ACTIVE',
  'PAUSED',
  'RETIRED',
];

export const PERIODS = [7, 30, 90];

export interface App {
  id: string;
  name: string;
  _count?: { integrations: number };
}

export interface Format {
  id: string;
  name: string;
  description: string | null;
  appId: string | null;
  /** null when the app was deleted */
  app: { id: string; name: string } | null;
  kind: FormatKind | null;
  /** lowercase content language, e.g. de or en */
  language: string | null;
  lifecycle: FormatLifecycle;
  retiredReason: string | null;
  playbookUpdatedAt: string | null;
  hasPlaybook: boolean;
  spec: FormatSpec | null;
  resources: FormatResource[] | null;
  _count: {
    logs: number;
    assets: number;
    inspiration: number;
    referencePosts: number;
  };
  integrations: {
    integrationId: string;
    status: FormatStatus;
    note: string | null;
    position: number;
  }[];
}

export interface FormatStats {
  published: number;
  scheduled: number;
  lastPostAt: string | null;
  nextPostAt: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  medianViews: number | null;
  hitCount: number;
  /** percent 0..100, null without posts with views */
  hitRate: number | null;
}

export interface OverviewFormat {
  formatId: string;
  name: string;
  description: string | null;
  /** false: posted with this format, but it is not assigned to the account */
  assigned: boolean;
  status: FormatStatus | null;
  note: string | null;
  position: number | null;
  stats: FormatStats;
}

export interface MetricTotals {
  posts: number;
  views: number | null;
  likes: number | null;
}

export interface OverviewChannel {
  id: string;
  name: string;
  picture: string | null;
  handle: string | null;
  profile: string | null;
  identifier: string;
  platform: string;
  disabled: boolean;
  app: { id: string; name: string } | null;
  formats: OverviewFormat[];
  feed: (MetricTotals & { withoutFormat: MetricTotals }) | null;
  feedError: string | null;
}

export interface Overview extends FeedState {
  days: number;
  since: string;
  channels: OverviewChannel[];
  /** per format over all accounts of the filter */
  formatSummaries: Record<string, FormatSummaryStats>;
}

export interface Channel {
  id: string;
  name: string;
  picture: string;
  handle: string | null;
  identifier: string;
  disabled: boolean;
  app: { id: string; name: string } | null;
}

const swrOptions = {
  revalidateOnFocus: false,
  keepPreviousData: true,
};

export const useOverview = (
  app: string | null,
  user: string | null,
  clippers: string | null,
  days: number,
  enabled = true
) => {
  const json = useJson();
  const query = new URLSearchParams({ days: String(days) });
  if (app) query.set('app', app);
  if (user) query.set('user', user);
  if (clippers) query.set('clippers', clippers);
  const swr = useSWR<Overview>(
    enabled ? `/formats/overview?${query}` : null,
    json,
    swrOptions
  );
  useFeedPolling(swr.data, swr.mutate);
  return swr;
};

export const useFormats = () => {
  const json = useJson();
  return useSWR<Format[]>('/formats', json, swrOptions);
};

export const useApps = () => useAppList<App>();

export const useChannels = () => useChannelList<Channel>();

const touched = (key: unknown) =>
  typeof key === 'string' &&
  (key.startsWith('/formats') ||
    key === APPS_KEY ||
    key === CHANNELS_KEY);

/** what create and update send; a missing field stays, null clears it */
export interface FormatInput {
  name?: string;
  description?: string | null;
  appId?: string | null;
  kind?: FormatKind | null;
  language?: string | null;
  lifecycle?: FormatLifecycle;
  retiredReason?: string | null;
}

/** Writes to the API and reloads everything the Formate page shows */
export const useFormatsApi = () => {
  const json = useJson();
  const { mutate } = useSWRConfig();
  const send = useCallback(
    async (method: string, path: string, body?: unknown) => {
      const result = await json(path, {
        method,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      // the overview reloads in the background, the old numbers stay meanwhile
      mutate(touched);
      return result;
    },
    [json, mutate]
  );

  return {
    createFormat: (body: FormatInput & { name: string }) =>
      send('POST', '/formats', body) as Promise<{ id: string }>,
    updateFormat: (id: string, body: FormatInput) =>
      send('PUT', `/formats/${id}`, body),
    deleteFormat: (id: string) => send('DELETE', `/formats/${id}`),
    /** moves everything of `sourceFormatId` into `targetId`, archives the source */
    mergeFormat: (targetId: string, sourceFormatId: string) =>
      send('POST', `/formats/${targetId}/merge`, { sourceFormatId }),
    assign: (
      formatId: string,
      integrationId: string,
      body: { status: FormatStatus; note: string | null }
    ) =>
      send('PUT', `/formats/${formatId}/integrations/${integrationId}`, body),
    unassign: (formatId: string, integrationId: string) =>
      send('DELETE', `/formats/${formatId}/integrations/${integrationId}`),
    createApp: (name: string) =>
      send('POST', APPS_KEY, { name }) as Promise<{ id: string }>,
    renameApp: (id: string, name: string) =>
      send('PUT', `/apps/${id}`, { name }),
    deleteApp: (id: string) => send('DELETE', `/apps/${id}`),
    setChannelApp: (integrationId: string, appId: string | null) =>
      send('PUT', `/integrations/${integrationId}/app`, { appId }),
  };
};
