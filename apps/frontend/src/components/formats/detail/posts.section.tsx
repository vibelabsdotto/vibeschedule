'use client';

import { FormEvent, useMemo, useState } from 'react';
import {
  CalendarClockIcon,
  ExternalLinkIcon,
  PinIcon,
  PinOffIcon,
  StarIcon,
} from 'lucide-react';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import { cn } from '@vibeschedule/frontend/lib/utils';
import { Badge } from '@vibeschedule/frontend/components/ui/badge';
import { Button } from '@vibeschedule/frontend/components/ui/button';
import { Card, CardContent } from '@vibeschedule/frontend/components/ui/card';
import { Textarea } from '@vibeschedule/frontend/components/ui/textarea';
import { Spinner } from '@vibeschedule/frontend/components/ui/spinner';
import {
  Field,
  FieldLabel,
} from '@vibeschedule/frontend/components/ui/field';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@vibeschedule/frontend/components/ui/dialog';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@vibeschedule/frontend/components/ui/empty';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@vibeschedule/frontend/components/ui/toggle-group';
import {
  MediaLightbox,
  MediaZoomButton,
} from '@vibeschedule/frontend/components/media/media.lightbox';
import { ChannelAvatar } from '@vibeschedule/frontend/components/launches/channel.avatar';
import {
  FormatDetail,
  FormatDetailApi,
  FormatDetailChannel,
  FormatDetailPost,
  FormatDetailReference,
  postMediaUrls,
  postText,
  postThumbnail,
  useDetailChannels,
} from '@vibeschedule/frontend/components/formats/detail/detail.data';
import {
  formatDateTime,
  MediaThumb,
  PostMetric,
  useAction,
} from '@vibeschedule/frontend/components/formats/detail/detail.ui';

type Sort = 'date' | 'views' | 'shares' | 'likes';
type Show = 'published' | 'upcoming';
const SORTS: { value: Sort; key: string }[] = [
  { value: 'date', key: 'format_detail_sort_newest' },
  { value: 'views', key: 'format_detail_sort_views' },
  { value: 'shares', key: 'format_detail_sort_shares' },
  { value: 'likes', key: 'format_detail_sort_likes' },
];

interface ChannelRef {
  id: string;
  name: string;
  picture: string | null;
  handle: string | null;
  identifier: string;
  disabled: boolean;
}

const useChannelLookup = (format: FormatDetail) => {
  const { data: list } = useDetailChannels();
  return useMemo(() => {
    const map = new Map<string, ChannelRef>();
    for (const c of list || []) map.set(c.id, c);
    for (const c of format.integrations) {
      map.set(c.integrationId, { ...c, id: c.integrationId });
    }
    return map;
  }, [list, format.integrations]);
};

const ChannelLine = ({
  channel,
  date,
}: {
  channel: ChannelRef | FormatDetailChannel | undefined;
  date: string | null;
}) => (
  <div className="flex min-w-0 items-center gap-2">
    <ChannelAvatar
      size="xs"
      name={channel?.name}
      picture={channel?.picture}
      identifier={channel?.identifier}
      handle={channel?.handle}
      disabled={channel?.disabled}
    />
    <span className="min-w-0 flex-1 truncate text-xs font-medium">
      {channel?.name || '—'}
    </span>
    {date ? (
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {formatDateTime(date)}
      </span>
    ) : null}
  </div>
);

const Metrics = ({ post }: { post: FormatDetailPost }) => {
  const t = useT();
  return (
    <div className="grid grid-cols-5 gap-1">
      <PostMetric label={t('format_detail_metric_views')} value={post.metrics.views} />
      <PostMetric label={t('format_detail_metric_likes')} value={post.metrics.likes} />
      <PostMetric
        label={t('format_detail_metric_comments_short')}
        value={post.metrics.comments}
      />
      <PostMetric label={t('format_detail_metric_shares')} value={post.metrics.shares} />
      <PostMetric label={t('format_detail_metric_saves')} value={post.metrics.saves} />
    </div>
  );
};

const PostCard = ({
  post,
  channel,
  onOpen,
  onPin,
  onUnpin,
  busy,
}: {
  post: FormatDetailPost;
  channel: ChannelRef | undefined;
  onOpen: () => void;
  onPin: () => void;
  onUnpin: () => void;
  busy: boolean;
}) => {
  const t = useT();
  const urls = postMediaUrls(post);
  const text = postText(post);
  const published = post.state === 'PUBLISHED';
  return (
    <Card
      size="sm"
      className={cn(post.reference && 'ring-1 ring-primary/40')}
    >
      <CardContent className="flex gap-3">
        {urls.length ? (
          <MediaZoomButton
            onClick={onOpen}
            label={t('format_detail_post_show')}
            className="h-28 w-20 shrink-0 rounded-md"
          >
            <MediaThumb
              url={postThumbnail(post)}
              count={post.media.files.length}
              className="size-full"
            />
          </MediaZoomButton>
        ) : (
          <MediaThumb url={null} className="h-28 w-20 shrink-0 rounded-md" />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <ChannelLine channel={channel} date={post.date} />
          <p
            className={cn(
              'line-clamp-2 text-sm break-words',
              !text && 'text-muted-foreground'
            )}
          >
            {text || t('format_detail_post_no_caption')}
          </p>
          {published ? (
            <Metrics post={post} />
          ) : (
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="outline">
                <CalendarClockIcon />
                {t('format_detail_post_planned')}
              </Badge>
              {post.manual ? (
                <Badge variant="outline">{t('format_detail_post_manual')}</Badge>
              ) : null}
            </div>
          )}
          {published && (
            <div className="mt-auto flex flex-wrap items-center gap-1">
              {post.reference ? (
                <Badge variant="secondary">
                  <StarIcon className="fill-current" />
                  {t('format_detail_reference_badge')}
                </Badge>
              ) : null}
              <span className="flex-1" />
              {post.url ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  nativeButton={false}
                  aria-label={t('format_detail_post_open')}
                  title={t('format_detail_post_open')}
                  render={<a href={post.url} target="_blank" rel="noreferrer" />}
                >
                  <ExternalLinkIcon />
                </Button>
              ) : null}
              {post.reference ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 md:h-7"
                  disabled={busy}
                  onClick={onUnpin}
                >
                  <PinOffIcon data-icon="inline-start" />
                  {t('format_detail_unpin')}
                </Button>
              ) : post.platformPostId ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 md:h-7"
                  disabled={busy}
                  onClick={onPin}
                >
                  <PinIcon data-icon="inline-start" />
                  {t('format_detail_pin')}
                </Button>
              ) : null}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

const ReferenceCard = ({
  reference,
  channel,
  onOpen,
  onUnpin,
  busy,
}: {
  reference: FormatDetailReference;
  channel: ChannelRef | undefined;
  onOpen: (urls: string[]) => void;
  onUnpin: () => void;
  busy: boolean;
}) => {
  const t = useT();
  const post = reference.post;
  const urls = post ? postMediaUrls(post) : [];
  return (
    <Card size="sm" className="ring-1 ring-primary/40">
      <CardContent className="flex gap-3">
        {urls.length ? (
          <MediaZoomButton
            onClick={() => onOpen(urls)}
            label={t('format_detail_post_show')}
            className="h-36 w-24 shrink-0 rounded-md"
          >
            <MediaThumb
              url={post ? postThumbnail(post) : null}
              count={post?.media.files.length}
              className="size-full"
            />
          </MediaZoomButton>
        ) : (
          <MediaThumb url={null} className="h-36 w-24 shrink-0 rounded-md" />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <ChannelLine channel={channel} date={post?.date ?? null} />
          {reference.note ? (
            <p className="text-sm break-words">
              <StarIcon className="me-1 inline size-3.5 fill-primary text-primary" />
              {reference.note}
            </p>
          ) : null}
          {post ? (
            <>
              <p className="line-clamp-2 text-xs break-words text-muted-foreground">
                {postText(post) || t('format_detail_post_no_caption')}
              </p>
              <Metrics post={post} />
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t('format_detail_reference_out_of_range', {
                id: reference.platformPostId,
              })}
            </p>
          )}
          <div className="mt-auto flex items-center justify-end gap-1">
            {post?.url ? (
              <Button
                variant="ghost"
                size="icon-sm"
                nativeButton={false}
                aria-label={t('format_detail_post_open')}
                title={t('format_detail_post_open')}
                render={<a href={post.url} target="_blank" rel="noreferrer" />}
              >
                <ExternalLinkIcon />
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              className="h-8 md:h-7"
              disabled={busy}
              onClick={onUnpin}
            >
              <PinOffIcon data-icon="inline-start" />
              {t('format_detail_unpin')}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

const PinDialog = ({
  post,
  api,
  onClose,
}: {
  post: FormatDetailPost | null;
  api: FormatDetailApi;
  onClose: () => void;
}) => {
  const t = useT();
  const { busy, run } = useAction();
  const [note, setNote] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!post?.platformPostId) return;
    const ok = await run(
      () =>
        api.setReference({
          integrationId: post.integrationId,
          post: post.platformPostId!,
          note: note.trim() || null,
        }),
      t('format_detail_pinned')
    );
    if (ok) {
      setNote('');
      onClose();
    }
  };

  return (
    <Dialog
      open={!!post}
      onOpenChange={(open) => {
        if (!open) {
          setNote('');
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t('format_detail_pin_title')}</DialogTitle>
            <DialogDescription>
              {t('format_detail_pin_description')}
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="pin-note">
              {t('format_detail_pin_note')}
            </FieldLabel>
            <Textarea
              id="pin-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('format_detail_pin_note_placeholder')}
              maxLength={500}
              rows={3}
              autoFocus
            />
          </Field>
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {busy ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <PinIcon data-icon="inline-start" />
              )}
              {t('format_detail_pin')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

const sortPosts = (posts: FormatDetailPost[], sort: Sort, show: Show) => {
  if (sort === 'date' || show === 'upcoming') {
    // newest first for published, next first for planned (as the API sends)
    return posts;
  }
  return [...posts].sort(
    (a, b) => (b.metrics[sort] ?? -1) - (a.metrics[sort] ?? -1)
  );
};

/** Tab "Posts & Slides": pinned examples and every post of the range */
export const PostsSection = ({
  format,
  api,
}: {
  format: FormatDetail;
  api: FormatDetailApi;
}) => {
  const t = useT();
  const channels = useChannelLookup(format);
  const { busy, run } = useAction();
  const [show, setShow] = useState<Show>('published');
  const [sort, setSort] = useState<Sort>('date');
  const [pinning, setPinning] = useState<FormatDetailPost | null>(null);
  const [lightbox, setLightbox] = useState<{
    urls: string[];
    index: number | null;
  }>({ urls: [], index: null });

  const list = show === 'published' ? format.posts : format.upcoming;
  const posts = useMemo(() => sortPosts(list, sort, show), [list, sort, show]);
  const open = (urls: string[]) => setLightbox({ urls, index: 0 });
  const unpin = (refId: string) =>
    run(() => api.removeReference(refId), t('format_detail_unpinned'));

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <StarIcon className="size-4 fill-primary text-primary" />
          <h2 className="text-sm font-semibold">
            {t('format_detail_references_title')}
          </h2>
          <span className="text-sm text-muted-foreground tabular-nums">
            · {format.referencePosts.length}
          </span>
        </div>
        {format.referencePosts.length ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {format.referencePosts.map((ref) => (
              <ReferenceCard
                key={ref.id}
                reference={ref}
                channel={channels.get(ref.integrationId)}
                onOpen={open}
                onUnpin={() => unpin(ref.id)}
                busy={busy}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground">
            {t('format_detail_references_empty')}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ToggleGroup
            value={[show]}
            onValueChange={(v) => v.length && setShow(v[0] as Show)}
            variant="outline"
            spacing={0}
            aria-label={t('format_detail_posts_show')}
          >
            <ToggleGroupItem
              value="published"
              className="h-9 px-3 text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground md:h-8"
            >
              {t('format_detail_posts_published', {
                count: format.posts.length,
              })}
            </ToggleGroupItem>
            <ToggleGroupItem
              value="upcoming"
              className="h-9 px-3 text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground md:h-8"
            >
              {t('format_detail_posts_upcoming', {
                count: format.upcoming.length,
              })}
            </ToggleGroupItem>
          </ToggleGroup>
          {show === 'published' && (
            <ToggleGroup
              value={[sort]}
              onValueChange={(v) => v.length && setSort(v[0] as Sort)}
              variant="outline"
              spacing={0}
              aria-label={t('format_detail_sort')}
            >
              {SORTS.map((item) => (
                <ToggleGroupItem
                  key={item.value}
                  value={item.value}
                  className="h-9 px-2.5 text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground md:h-8"
                >
                  {t(item.key)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
        </div>
        {posts.length ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {posts.map((post) => (
              <PostCard
                key={`${post.integrationId}:${post.postId || post.platformPostId}`}
                post={post}
                channel={channels.get(post.integrationId)}
                onOpen={() => open(postMediaUrls(post))}
                onPin={() => setPinning(post)}
                onUnpin={() => post.reference && unpin(post.reference.id)}
                busy={busy}
              />
            ))}
          </div>
        ) : (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CalendarClockIcon />
              </EmptyMedia>
              <EmptyTitle>
                {show === 'published'
                  ? t('format_detail_posts_empty_title', { days: format.days })
                  : t('format_detail_upcoming_empty_title')}
              </EmptyTitle>
              <EmptyDescription>
                {show === 'published'
                  ? t('format_detail_posts_empty_description')
                  : t('format_detail_upcoming_empty_description')}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </section>

      <PinDialog post={pinning} api={api} onClose={() => setPinning(null)} />
      <MediaLightbox
        media={lightbox.urls.map((url) => ({ url }))}
        index={lightbox.index}
        onClose={() => setLightbox((l) => ({ ...l, index: null }))}
      />
    </div>
  );
};
