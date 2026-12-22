'use client';

import { useCallback } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import type { FeedMediaKind } from '@vibeschedule/helpers/posts/post.media';
import type {
  AI_IMAGES,
  FormatResource,
  FormatSpec,
  FormatSummaryStats,
  PostMetricValues,
  RESOURCE_KINDS,
} from '@vibeschedule/helpers/formats/format.metrics';
import { useJson } from '@vibeschedule/frontend/lib/use-json';
import { useFeedPolling } from '@vibeschedule/frontend/components/layout/feed-state';
import type { FeedState } from '@vibeschedule/helpers/utils/analytics.types';
import {
  useAppList,
  useChannelList,
} from '@vibeschedule/frontend/lib/shared-data';
import type { FormatStatus } from '@vibeschedule/frontend/components/formats/formats.data';
import type { InspirationLink } from '@vibeschedule/frontend/components/inspiration/inspiration.data';

// The shapes of GET /formats/:id (FormatsService.detail)

export type FormatKind = 'PHOTO' | 'VIDEO' | 'UGC';
export type FormatLifecycle =
  | 'IDEA'
  | 'TESTING'
  | 'ACTIVE'
  | 'PAUSED'
  | 'RETIRED';
export type FormatLogKind =
  | 'LEARNING'
  | 'RULE_CHANGE'
  | 'TEST_RESULT'
  | 'DECISION'
  | 'NOTE';
export type AiImages = (typeof AI_IMAGES)[number];
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export const FORMAT_KINDS: FormatKind[] = ['PHOTO', 'VIDEO', 'UGC'];
export const FORMAT_LIFECYCLES: FormatLifecycle[] = [
  'IDEA',
  'TESTING',
  'ACTIVE',
  'PAUSED',
  'RETIRED',
];
export const LOG_KINDS: FormatLogKind[] = [
  'LEARNING',
  'RULE_CHANGE',
  'TEST_RESULT',
  'DECISION',
  'NOTE',
];
export const AI_IMAGE_OPTIONS: AiImages[] = [
  'allowed',
  'forbidden',
  'only',
  'mixed',
];
export const RESOURCE_KIND_OPTIONS: ResourceKind[] = [
  'script',
  'folder',
  'prompt',
  'link',
  'asset',
];
export const DETAIL_PERIODS = [7, 30, 90];

export const kindLabelKey: Record<FormatKind, string> = {
  PHOTO: 'format_detail_kind_photo',
  VIDEO: 'format_detail_kind_video',
  UGC: 'format_detail_kind_ugc',
};
export const lifecycleLabelKey: Record<FormatLifecycle, string> = {
  IDEA: 'format_detail_lifecycle_idea',
  TESTING: 'format_detail_lifecycle_testing',
  ACTIVE: 'format_detail_lifecycle_active',
  PAUSED: 'format_detail_lifecycle_paused',
  RETIRED: 'format_detail_lifecycle_retired',
};
export const logKindLabelKey: Record<FormatLogKind, string> = {
  LEARNING: 'format_detail_log_learning',
  RULE_CHANGE: 'format_detail_log_rule_change',
  TEST_RESULT: 'format_detail_log_test_result',
  DECISION: 'format_detail_log_decision',
  NOTE: 'format_detail_log_note',
};
export const aiImagesLabelKey: Record<AiImages, string> = {
  allowed: 'format_detail_ai_allowed',
  forbidden: 'format_detail_ai_forbidden',
  only: 'format_detail_ai_only',
  mixed: 'format_detail_ai_mixed',
};
export const resourceKindLabelKey: Record<ResourceKind, string> = {
  script: 'format_detail_resource_script',
  folder: 'format_detail_resource_folder',
  prompt: 'format_detail_resource_prompt',
  link: 'format_detail_resource_link',
  asset: 'format_detail_resource_asset',
};

export interface FormatPostMedia {
  files: string[];
  cover: string | null;
  kind: FeedMediaKind | null;
}

export interface FormatDetailPost {
  integrationId: string;
  /** the vibeschedule post, null for a post published by hand */
  postId: string | null;
  platformPostId: string | null;
  state: 'PUBLISHED' | 'SCHEDULED';
  manual: boolean;
  url: string | null;
  /** caption from the feed */
  caption: string | null;
  /** HTML of the vibeschedule post */
  content: string | null;
  date: string | null;
  metrics: PostMetricValues;
  media: FormatPostMedia;
  reference: { id: string; note: string | null } | null;
}

export interface FormatDetailChannel {
  integrationId: string;
  name: string;
  picture: string | null;
  handle: string | null;
  profile: string | null;
  identifier: string;
  platform: string;
  disabled: boolean;
  app: { id: string; name: string } | null;
  assigned: boolean;
  status: FormatStatus | null;
  note: string | null;
  position: number | null;
  stats: FormatSummaryStats;
  feedError: string | null;
}

export interface FormatDetailLog {
  id: string;
  kind: FormatLogKind;
  body: string;
  postUrl: string | null;
  createdAt: string;
  author: { id: string; name: string | null; email: string } | null;
}

export interface FormatDetailAsset {
  id: string;
  label: string;
  path: string;
  kind: string | null;
  position: number;
  createdAt: string;
}

export type FormatDetailInspiration = Pick<
  InspirationLink,
  | 'id'
  | 'url'
  | 'platform'
  | 'author'
  | 'thumbnail'
  | 'note'
  | 'status'
  | 'createdAt'
  | 'app'
>;

export interface FormatDetailReference {
  id: string;
  integrationId: string;
  platformPostId: string;
  note: string | null;
  createdAt: string;
  /** only when it was published in the range */
  post: FormatDetailPost | null;
}

export interface FormatDetail extends FeedState {
  id: string;
  name: string;
  description: string | null;
  appId: string | null;
  app: { id: string; name: string } | null;
  kind: FormatKind | null;
  language: string | null;
  lifecycle: FormatLifecycle;
  retiredReason: string | null;
  playbook: string | null;
  playbookUpdatedAt: string | null;
  hasPlaybook: boolean;
  spec: FormatSpec | null;
  resources: FormatResource[] | null;
  createdAt: string;
  updatedAt: string;
  _count: {
    logs: number;
    assets: number;
    inspiration: number;
    referencePosts: number;
  };
  days: number;
  since: string;
  hitThreshold: number;
  summary: FormatSummaryStats;
  integrations: FormatDetailChannel[];
  posts: FormatDetailPost[];
  upcoming: FormatDetailPost[];
  referencePosts: FormatDetailReference[];
  inspiration: FormatDetailInspiration[];
  logs: FormatDetailLog[];
  assets: FormatDetailAsset[];
}

/** a channel of /integrations/list as this page reads it */
export interface DetailChannelListItem {
  id: string;
  name: string;
  picture: string | null;
  handle: string | null;
  identifier: string;
  disabled: boolean;
  app: { id: string; name: string } | null;
}

export const formatDetailKey = (
  id: string,
  days: number,
  hitThreshold?: number
) => {
  const query = new URLSearchParams({ days: String(days) });
  if (hitThreshold) query.set('hitThreshold', String(hitThreshold));
  return `/formats/${encodeURIComponent(id)}?${query}`;
};

export const useFormatDetail = (
  id: string,
  days: number,
  hitThreshold?: number
) => {
  const json = useJson();
  const swr = useSWR<FormatDetail>(
    id ? formatDetailKey(id, days, hitThreshold) : null,
    json,
    { revalidateOnFocus: false, keepPreviousData: true }
  );
  useFeedPolling(swr.data, swr.mutate);
  return swr;
};

export const useDetailApps = () => useAppList();

export const useDetailChannels = () => useChannelList<DetailChannelListItem>();

export interface FormatUpdate {
  name?: string;
  description?: string | null;
  appId?: string | null;
  kind?: FormatKind | null;
  language?: string | null;
  lifecycle?: FormatLifecycle;
  retiredReason?: string | null;
  playbook?: string | null;
  /** why the playbook changed, lands in the log as a rule change */
  changeNote?: string;
  spec?: FormatSpec | null;
  resources?: FormatResource[] | null;
}

// the detail, the overview and the format list all read /formats…
const touched = (key: unknown) =>
  typeof key === 'string' && key.startsWith('/formats');

/** Writes of the detail page; every write reloads what reads /formats */
export const useFormatDetailApi = (formatId: string) => {
  const json = useJson();
  const { mutate } = useSWRConfig();
  const send = useCallback(
    async (method: string, path: string, body?: unknown) => {
      const result = await json(path, {
        method,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      await mutate(touched);
      return result;
    },
    [json, mutate]
  );
  const base = `/formats/${encodeURIComponent(formatId)}`;

  return {
    update: (body: FormatUpdate) => send('PUT', base, body),
    addLog: (body: {
      kind: FormatLogKind;
      body: string;
      postUrl?: string | null;
    }) => send('POST', `${base}/logs`, body),
    removeLog: (logId: string) =>
      send('DELETE', `${base}/logs/${encodeURIComponent(logId)}`),
    addAsset: (body: { label: string; path: string; kind?: string | null }) =>
      send('POST', `${base}/assets`, body),
    removeAsset: (assetId: string) =>
      send('DELETE', `${base}/assets/${encodeURIComponent(assetId)}`),
    setReference: (body: {
      integrationId: string;
      post: string;
      note?: string | null;
    }) => send('PUT', `${base}/references`, body),
    removeReference: (refId: string) =>
      send('DELETE', `${base}/references/${encodeURIComponent(refId)}`),
    assign: (
      integrationId: string,
      body: { status?: FormatStatus; note?: string | null }
    ) =>
      send(
        'PUT',
        `${base}/integrations/${encodeURIComponent(integrationId)}`,
        body
      ),
    unassign: (integrationId: string) =>
      send(
        'DELETE',
        `${base}/integrations/${encodeURIComponent(integrationId)}`
      ),
  };
};

export type FormatDetailApi = ReturnType<typeof useFormatDetailApi>;

/** the slides of a post as the lightbox takes them, the cover as fallback */
export const postMediaUrls = (post: FormatDetailPost) =>
  post.media.files.length
    ? post.media.files
    : post.media.cover
    ? [post.media.cover]
    : [];

/** the preview of a post: its cover, else its first slide */
export const postThumbnail = (post: FormatDetailPost) =>
  post.media.cover || post.media.files[0] || null;

/** the text of a post: the feed caption, else the HTML of the post as text */
export const postText = (post: FormatDetailPost) => {
  if (post.caption?.trim()) return post.caption.trim();
  if (!post.content) return '';
  return post.content
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
};

export const isHttpUrl = (value: string) => /^https?:\/\//i.test(value.trim());
