export function isInboxUpload(post: {
  state: string;
  manual?: boolean;
  releaseId?: string | null;
  settings?: string | null;
  integration: { providerIdentifier: string };
}) {
  if (post.manual || post.state !== 'PUBLISHED' ||
      post.integration.providerIdentifier !== 'tiktok') return false;
  if (post.releaseId?.startsWith('p_inbox_')) return true;
  try {
    return JSON.parse(post.settings || '{}')?.is_draft === true;
  } catch {
    return false;
  }
}
