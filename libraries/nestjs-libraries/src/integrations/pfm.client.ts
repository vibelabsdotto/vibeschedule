import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { timingSafeEqual } from 'crypto';
import { PfmMedia } from '@vibeschedule/nestjs-libraries/integrations/pfm.platforms';
import { notAtPfm } from '@vibeschedule/helpers/channels/pending.channel';

export interface PfmSocialAccount {
  id: string;
  platform: string;
  username: string | null;
  profile_photo_url: string | null;
  status: 'connected' | 'disconnected';
  // the external_id of the connect link, see connect.owner.ts
  external_id: string | null;
}

export interface PlatformProfile {
  name: string | null;
  picture: string | null;
}

const TIKTOK_USER_INFO =
  'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url,avatar_large_url';

export interface PfmPost {
  id: string;
  status: 'draft' | 'scheduled' | 'processing' | 'processed';
}

export interface PfmCreatePost {
  caption: string;
  media: PfmMedia[];
  social_accounts: string[];
  scheduled_at: string | null;
  platform_configurations?: Record<string, Record<string, unknown>>;
  external_id: string;
}

export interface PfmPostResult {
  post_id: string;
  social_account_id: string;
  success: boolean;
  error: unknown;
  platform_data: { id?: string; url?: string } | null;
}

export interface PfmFeedPost {
  // set only for posts that went out through PfM
  social_post_id?: string;
  platform_post_id: string;
  posted_at?: string;
  platform_url?: string;
  caption?: string;
  media?: Array<{ url?: string; thumbnail_url?: string }>;
  metrics?: Record<string, unknown>;
}

export interface PfmFeedQuery {
  cursor?: string;
  social_post_id?: string;
  // the id of the post on the platform, also for posts PfM did not publish
  platform_post_id?: string;
  limit?: number;
}

interface PfmWebhook {
  id: string;
  url: string;
  secret: string;
  event_types: string[];
}

export interface PfmList<T> {
  data: T[];
  meta: { next: string | null; cursor?: string; has_more?: boolean };
}

export class PfmError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const RESULT_EVENT = 'social.post.result.created';
const RATE_LIMIT_RETRIES = 3;

const webhookUrl = () => {
  const base = process.env.BACKEND_PUBLIC_URL || '';
  return base.startsWith('https://')
    ? `${base.replace(/\/+$/, '')}/public/pfm/webhook`
    : undefined;
};

const ignoreNotFound = (err: unknown): null => {
  if (err instanceof PfmError && err.status === 404) {
    return null;
  }
  throw err;
};

// PostsService.syncToPfm never sends a pending or offline channel, this is
// the last stop
const assertConnected = (body: PfmCreatePost) => {
  if (body.social_accounts.some((id) => notAtPfm(id))) {
    throw new PfmError(400, 'Der Kanal ist noch nicht verbunden.');
  }
};

@Injectable()
export class PfmClient implements OnApplicationBootstrap {
  private readonly _logger = new Logger(PfmClient.name);
  private _webhookSecret?: string;
  private _webhookAttempt = 0;

  private async request<T>(
    method: string,
    path: string,
    options: {
      query?: Record<string, string | number | undefined>;
      body?: unknown;
    } = {}
  ): Promise<T> {
    const url = new URL(
      (process.env.POST_FOR_ME_BASE_URL || 'https://api.postforme.dev/v1') +
        path
    );
    for (const [key, value] of Object.entries(options.query || {})) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }

    const send = () =>
      fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${process.env.POST_FOR_ME_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });

    // PfM rate limits bursts (several channel feeds at once), reads wait and retry
    let response = await send();
    for (
      let attempt = 1;
      response.status === 429 &&
      method === 'GET' &&
      attempt <= RATE_LIMIT_RETRIES;
      attempt++
    ) {
      const retryAfter = Number(response.headers.get('retry-after'));
      await new Promise((resolve) =>
        setTimeout(
          resolve,
          retryAfter > 0 ? Math.min(retryAfter, 10) * 1000 : attempt * 1000
        )
      );
      response = await send();
    }

    const text = await response.text();
    if (!response.ok) {
      // PfM puts the useful part in `errors`, `message` is often generic
      let message = text;
      try {
        const parsed = JSON.parse(text);
        message =
          [parsed.errors, parsed.message]
            .flat()
            .find((m) => typeof m === 'string' && m) || text;
      } catch {
        // not json, keep the raw body
      }
      throw new PfmError(response.status, message);
    }

    return (text ? JSON.parse(text) : undefined) as T;
  }

  // offset paginated lists
  private async listAll<T>(
    path: string,
    query: Record<string, string | undefined>
  ) {
    const all: T[] = [];
    for (let offset = 0; ; offset += 100) {
      const page = await this.request<PfmList<T>>('GET', path, {
        query: { ...query, offset, limit: 100 },
      });
      all.push(...page.data);
      if (!page.meta.next || !page.data.length) {
        return all;
      }
    }
  }

  async authUrl(
    platform: string,
    externalId: string,
    platformData?: Record<string, unknown>
  ) {
    const { url } = await this.request<{ url: string }>(
      'POST',
      '/social-accounts/auth-url',
      {
        body: {
          platform,
          external_id: externalId,
          permissions: ['posts', 'feeds'],
          ...(platformData ? { platform_data: platformData } : {}),
        },
      }
    );
    return url;
  }

  connectedAccounts() {
    return this.listAll<PfmSocialAccount>('/social-accounts', {
      status: 'connected',
    });
  }

  // PfM keeps name and photo from the moment an account was connected. TikTok
  // tells the current ones with the account's token (scope user.info.basic;
  // the @ needs user.info.profile, which PfM does not ask for, so it comes
  // from the feed, see channel.handle.ts). Reading the single account makes
  // PfM refresh an expired token. Only when an admin asks for it.
  private async tiktokAccessToken(accountId: string) {
    if (notAtPfm(accountId)) {
      throw new PfmError(400, 'Der Kanal ist nicht mit Post for Me verbunden.');
    }
    const account = await this.request<{ access_token?: string }>(
      'GET',
      `/social-accounts/${accountId}`
    );
    if (!account.access_token) {
      throw new PfmError(502, 'Kein Zugang zum TikTok-Account');
    }
    return account.access_token;
  }

  async tiktokUploadStatus(accountId: string, publishId: string) {
    const token = await this.tiktokAccessToken(accountId);
    const response = await fetch(
      'https://open.tiktokapis.com/v2/post/publish/status/fetch/',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify({ publish_id: publishId }),
        signal: AbortSignal.timeout(15_000),
      }
    );
    const body = (await response.json()) as {
      data?: { status?: string; fail_reason?: string };
      error?: { code?: string };
    };
    if (!response.ok || body.error?.code !== 'ok' || !body.data?.status) {
      return { status: 'UNKNOWN' };
    }
    return {
      status: body.data.status,
      reason: body.data.status === 'FAILED' ? body.data.fail_reason : undefined,
    };
  }

  async tiktokProfile(accountId: string): Promise<PlatformProfile> {
    const token = await this.tiktokAccessToken(accountId);
    const response = await fetch(TIKTOK_USER_INFO, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await response.json().catch(() => ({}))) as {
      data?: {
        user?: {
          display_name?: string;
          avatar_url?: string;
          avatar_large_url?: string;
        };
      };
      error?: { code?: string; message?: string };
    };
    if (!response.ok || (body.error?.code && body.error.code !== 'ok')) {
      throw new PfmError(
        response.status === 200 ? 502 : response.status,
        `TikTok: ${body.error?.message || body.error?.code || response.status}`
      );
    }
    const user = body.data?.user || {};
    return {
      name: user.display_name?.trim() || null,
      picture: user.avatar_large_url || user.avatar_url || null,
    };
  }

  // A pending or offline channel (see pending.channel.ts) has no account at
  // PfM: nothing to disconnect, an empty feed, and no posts
  async disconnectAccount(id: string) {
    if (notAtPfm(id)) {
      return;
    }
    await this.request('POST', `/social-accounts/${id}/disconnect`).catch(
      ignoreNotFound
    );
  }

  createPost(body: PfmCreatePost) {
    assertConnected(body);
    return this.request<PfmPost>('POST', '/social-posts', { body });
  }

  updatePost(id: string, body: PfmCreatePost) {
    assertConnected(body);
    return this.request<PfmPost>('PUT', `/social-posts/${id}`, { body });
  }

  // null when PfM no longer has the post
  getPost(id: string) {
    return this.request<PfmPost>('GET', `/social-posts/${id}`).catch(
      ignoreNotFound
    );
  }

  async deletePost(id: string) {
    await this.request('DELETE', `/social-posts/${id}`).catch(ignoreNotFound);
  }

  postResults(postId: string) {
    return this.listAll<PfmPostResult>('/social-post-results', {
      post_id: postId,
    });
  }

  feed(
    accountId: string,
    query: PfmFeedQuery
  ): Promise<PfmList<PfmFeedPost>> {
    if (notAtPfm(accountId)) {
      return Promise.resolve({ data: [], meta: { next: null } });
    }
    return this.request<PfmList<PfmFeedPost>>(
      'GET',
      `/social-account-feeds/${accountId}`,
      { query: { ...query, expand: 'metrics' } }
    );
  }

  // A start while PfM was unreachable left no secret, so retry at most once a minute
  async isWebhookSecret(secret: string | undefined) {
    if (!this._webhookSecret && Date.now() - this._webhookAttempt > 60_000) {
      await this.ensureWebhook();
    }
    if (!this._webhookSecret || !secret) {
      return false;
    }
    const expected = Buffer.from(this._webhookSecret);
    const given = Buffer.from(secret);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  // PfM can only reach a public https URL, so local dev relies on the
  // reconcile in PostsService instead
  async onApplicationBootstrap() {
    if (!webhookUrl()) {
      this._logger.log('BACKEND_PUBLIC_URL is not https, PfM webhook skipped');
      return;
    }
    await this.ensureWebhook();
  }

  // Keeps exactly one result webhook for this deployment and remembers its secret
  private async ensureWebhook() {
    const url = webhookUrl();
    if (!url) {
      return;
    }

    this._webhookAttempt = Date.now();
    try {
      const [keep, ...extra] = await this.listAll<PfmWebhook>('/webhooks', {
        url,
      });
      for (const webhook of extra) {
        await this.request('DELETE', `/webhooks/${webhook.id}`);
      }

      const webhook = !keep
        ? await this.request<PfmWebhook>('POST', '/webhooks', {
            body: { url, event_types: [RESULT_EVENT] },
          })
        : keep.event_types.includes(RESULT_EVENT)
        ? keep
        : await this.request<PfmWebhook>('PATCH', `/webhooks/${keep.id}`, {
            body: { url, event_types: [...keep.event_types, RESULT_EVENT] },
          });

      this._webhookSecret = webhook.secret;
      this._logger.log(`PfM webhook ready for ${url}`);
    } catch (err) {
      this._logger.error(`PfM webhook registration failed: ${err}`);
    }
  }
}
