'use client';

import { useState } from 'react';
import useSWR from 'swr';
import type { AnalyticsPost } from '@vibeschedule/helpers/utils/analytics.types';
import {
  FeedMedia,
  feedMediaUrls,
} from '@vibeschedule/helpers/posts/post.media';
import { useFetch } from '@vibeschedule/helpers/utils/custom.fetch';
import { MediaLightbox } from '@vibeschedule/frontend/components/media/media.lightbox';

/**
 * The slides of a published post large. They come from the media archive
 * (FeedPostMedia) only when the post is opened, so the list stays light.
 */
export function FeedPostLightbox({
  channelId,
  post,
  onClose,
}: {
  channelId: string;
  post: AnalyticsPost | null;
  onClose: () => void;
}) {
  const fetch = useFetch();
  // the last post stays while the lightbox fades out
  const [last, setLast] = useState(post);
  if (post && post !== last) {
    setLast(post);
  }
  const shown = post ?? last;
  const { data, isLoading } = useSWR(
    shown
      ? `/integrations/${encodeURIComponent(
          channelId
        )}/posts/${encodeURIComponent(shown.id)}/media`
      : null,
    async (url: string) => {
      const response = await fetch(url);
      return response.ok
        ? ((await response.json()) as { media: FeedMedia | null })
        : { media: null };
    },
    { revalidateOnFocus: false }
  );

  return (
    <MediaLightbox
      media={feedMediaUrls(data?.media, shown?.thumbnail).map((url) => ({
        url,
      }))}
      index={post ? 0 : null}
      loading={!!post && isLoading}
      onClose={onClose}
    />
  );
}
