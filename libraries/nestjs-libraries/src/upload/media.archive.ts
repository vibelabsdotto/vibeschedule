import { createHash } from 'crypto';
import { Injectable } from '@nestjs/common';
import {
  detectFileType,
  publicUrl,
  putObject,
} from '@vibeschedule/nestjs-libraries/upload/r2.uploader';
import {
  fetchImage,
  FetchedImage,
  IMAGE_MIME,
} from '@vibeschedule/nestjs-libraries/upload/image.mirror';

const MAX_COVER = 5 * 1024 * 1024;
const COVER_TIMEOUT_MS = 10_000;

export type ArchiveFile = Pick<FetchedImage, 'mime' | 'ext'>;

/**
 * The R2 side of the media archive (FeedPostMedia). A file is stored under a
 * name from its content: sending the same slide again makes no second copy,
 * and a URL never starts to show something else, also when a local backend
 * writes to the same bucket.
 */
@Injectable()
export class MediaArchiveStorage {
  /** jpeg, png or webp by its bytes, null for anything else */
  async imageType(body: Buffer): Promise<ArchiveFile | null> {
    const type = await detectFileType(body);
    return type && IMAGE_MIME[type.mime]
      ? { mime: type.mime, ext: IMAGE_MIME[type.mime] }
      : null;
  }

  put(prefix: string, body: Buffer, type: ArchiveFile) {
    const hash = createHash('sha256').update(body).digest('hex').slice(0, 24);
    return putObject(`${prefix}/${hash}.${type.ext}`, body, type.mime);
  }

  /** a copy of the image at the URL, null when it cannot be loaded */
  async copy(prefix: string, url: string): Promise<string | null> {
    if (url.startsWith(publicUrl(''))) {
      return url;
    }
    const image = await fetchImage(
      url,
      MAX_COVER,
      AbortSignal.timeout(COVER_TIMEOUT_MS)
    );
    return image ? this.put(prefix, image.body, image).catch(() => null) : null;
  }
}
