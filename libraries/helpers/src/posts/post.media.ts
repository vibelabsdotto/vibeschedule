// The media vibeschedule keeps of a published post (FeedPostMedia): every
// slide of a photo post or the video, and the cover. Platform CDN links
// expire (TikTok after about ten days), so everything is a copy on R2.

// the values of the Prisma enums of the same name
export type FeedMediaKind = 'PHOTO' | 'VIDEO';
export type FeedMediaSource = 'POST' | 'UPLOAD';

export interface FeedMedia {
  /** R2 URLs in order: the slides of a photo post, or the video */
  files: string[];
  /** where `files` came from, null while only the cover is known */
  source: FeedMediaSource | null;
  cover: string | null;
  kind: FeedMediaKind | null;
}

export interface FeedMediaUpdate {
  files?: string[];
  source?: FeedMediaSource;
  cover?: string | null;
  kind?: FeedMediaKind | null;
}

const NO_MEDIA: FeedMedia = {
  files: [],
  source: null,
  cover: null,
  kind: null,
};

const VIDEO_FILE = /\.(mp4|mov|m4v|webm)(\?|#|$)/i;

/** a video by its file name, anything else counts as an image */
export const isVideoUrl = (url: string) => VIDEO_FILE.test(url);

/**
 * Photo or video by the cover the feed reports. TikTok names the covers of
 * photo mode posts so (tplv-photomode-image-cover), a video's cover never.
 * Other platforms do not tell.
 */
export const feedMediaKind = (
  platform: string,
  thumbnail?: string | null
): FeedMediaKind | null => {
  if (!platform.startsWith('tiktok') || !thumbnail) return null;
  return /photomode/i.test(thumbnail) ? 'PHOTO' : 'VIDEO';
};

/** photo or video by the files of a vibeschedule post */
export const filesKind = (files: string[]): FeedMediaKind | null =>
  !files.length
    ? null
    : files.some(isVideoUrl)
    ? 'VIDEO'
    : 'PHOTO';

/** the media URLs of a vibeschedule post (Post.image), in order */
export const postImageUrls = (image: string | null | undefined): string[] => {
  try {
    const list = JSON.parse(image || '[]');
    return Array.isArray(list)
      ? list.flatMap((item) =>
          typeof item?.path === 'string' && item.path ? [item.path] : []
        )
      : [];
  } catch {
    return [];
  }
};

/**
 * What there is to look at of a published post: its archived slides or
 * video, else the cover (archived, else the feed's, which may have expired).
 */
export const feedMediaUrls = (
  media: FeedMedia | null | undefined,
  thumbnail?: string | null
): string[] => {
  if (media?.files.length) return media.files;
  const cover = media?.cover || thumbnail;
  return cover ? [cover] : [];
};

const keyPart = (value: string) => value.trim().replace(/[^\w-]/g, '_');

/** the R2 folder of a post's media, null without a usable id */
export const archivePrefix = (
  platform: string,
  platformPostId: string
): string | null => {
  const id = keyPart(platformPostId);
  const name = keyPart(platform);
  return id && name ? `archive/${name}/${id}` : null;
};

/**
 * The media after an update, or null when nothing changes. An upload always
 * replaces the files, it is what somebody looked at; the vibeschedule post's
 * media only fill a post without files. Cover and kind are set once.
 */
export const mergeFeedMedia = (
  current: FeedMedia | null,
  update: FeedMediaUpdate
): FeedMedia | null => {
  const before = current ?? NO_MEDIA;
  const next: FeedMedia = { ...before };
  if (
    update.files?.length &&
    update.source &&
    (update.source === 'UPLOAD' || !next.files.length)
  ) {
    next.files = update.files;
    next.source = update.source;
  }
  next.cover = next.cover || update.cover || null;
  next.kind = next.kind || update.kind || null;

  const unchanged =
    next.source === before.source &&
    next.cover === before.cover &&
    next.kind === before.kind &&
    next.files.length === before.files.length &&
    next.files.every((file, i) => file === before.files[i]);
  return unchanged ? null : next;
};
