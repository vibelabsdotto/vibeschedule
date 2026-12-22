import type { FeedMedia } from '../posts/post.media';

// Contracts of GET /analytics/overview and GET /analytics/account/:id.
// Metric values are lifetime counts of the posts published in a period, so a
// day's value belongs to the posts published that day, not to views on that day.

// How current numbers made of the channels' PfM feeds are. The web app gets
// the stored feeds at once, they are refreshed behind that.
export interface FeedState {
  // the oldest feed among the channels, null when there is none
  fetchedAt: string | null;
  // newer numbers are on the way, the same request has them soon
  refreshing: boolean;
  // channels showing older numbers because their feed cannot be refreshed
  refreshFailed: number;
}

export interface AnalyticsMetric {
  // flat key, the PfM metric path with dots replaced by underscores
  key: string;
  label: string;
  // views, impressions or reach (not counted as engagement)
  reach: boolean;
}

export interface AnalyticsChannel {
  id: string;
  name: string;
  picture: string | null;
  // the @ on the platform, for the link to the channel's page
  handle: string | null;
  identifier: string;
  disabled: boolean;
  app: { id: string; name: string } | null;
}

export interface AnalyticsPeriod {
  from: string;
  to: string;
  posts: number;
  metrics: Record<string, number>;
  // primary metric per post
  avgPerPost: number | null;
  // engagement metrics / primary metric, 0..1
  engagementRate: number | null;
}

export interface AnalyticsDay {
  date: string;
  posts: number;
  [metricKey: string]: number | string;
}

export interface AnalyticsPost {
  id: string;
  postedAt: string;
  caption: string;
  url: string | null;
  thumbnail: string | null;
  metrics: Record<string, number>;
  engagementRate: number | null;
  // the vibeschedule post this feed post was published from
  post: { id: string; format: { id: string; name: string } | null } | null;
  // its format: the one of that post or the one given afterwards to a post
  // published by hand
  format: { id: string; name: string } | null;
  // only on request (`media=1`): slides or video and cover on R2, null when
  // nothing is archived yet (helpers/posts/post.media.ts)
  media?: FeedMedia | null;
}

export interface AccountAnalytics extends FeedState {
  channel: AnalyticsChannel;
  days: number;
  metrics: AnalyticsMetric[];
  primary: string | null;
  current: AnalyticsPeriod;
  previous: AnalyticsPeriod;
  // percent change of current vs previous, null when previous is 0
  change: Record<string, number | null>;
  series: AnalyticsDay[];
  posts: AnalyticsPost[];
}

export interface OverviewChannel {
  channel: AnalyticsChannel;
  metrics: AnalyticsMetric[];
  primary: string | null;
  current: AnalyticsPeriod;
  previous: AnalyticsPeriod;
  change: Record<string, number | null>;
  // daily posts and primary metric
  series: Array<{ date: string; posts: number; value: number }>;
  error: string | null;
  // `error` only says that the numbers are still being fetched
  pending?: boolean;
}

export interface AnalyticsOverview extends FeedState {
  days: number;
  from: string;
  to: string;
  // totals across channels, metrics summed by label
  summary: {
    primaryLabel: string | null;
    current: { posts: number; metrics: Record<string, number> };
    previous: { posts: number; metrics: Record<string, number> };
    series: Array<{ date: string; posts: number; value: number }>;
  };
  channels: OverviewChannel[];
}
