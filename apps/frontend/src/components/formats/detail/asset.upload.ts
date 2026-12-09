'use client';

import { useCallback } from 'react';
import Uppy from '@uppy/core';
import AwsS3Multipart from '@uppy/aws-s3';
import { useFetch } from '@vibeschedule/helpers/utils/custom.fetch';
import { r2UploadOptions } from '@vibeschedule/react/helpers/uppy.upload';

/** what the R2 upload of /media accepts (r2.uploader.ts) */
export const ASSET_FILE_TYPES = 'image/png,image/jpeg,image/gif,image/webp,video/mp4';
const IMAGE_LIMIT = 10 * 1024 * 1024;
const VIDEO_LIMIT = 1024 * 1024 * 1024;

export const assetTooLarge = (file: File) =>
  file.size > (file.type.startsWith('video/') ? VIDEO_LIMIT : IMAGE_LIMIT);

/**
 * Uploads one file to R2 through the same signed multipart steps as the
 * media library, but without the compressor of the post editor: a template
 * keeps its full resolution. Resolves with the public URL, null when the
 * upload failed.
 */
export const useAssetUpload = () => {
  const fetch = useFetch();
  return useCallback(
    async (file: File) => {
      const uppy = new Uppy({ autoProceed: false });
      uppy.use(AwsS3Multipart, r2UploadOptions(fetch));
      try {
        uppy.addFile({ name: file.name, type: file.type, data: file });
        const result = await uppy.upload();
        const body = result?.successful?.[0]?.response?.body as
          | { Location?: string; saved?: { path?: string } }
          | undefined;
        return body?.saved?.path || body?.Location || null;
      } finally {
        uppy.destroy();
      }
    },
    [fetch]
  );
};
