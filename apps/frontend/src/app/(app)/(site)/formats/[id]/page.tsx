import { Suspense } from 'react';
import { Metadata } from 'next';
import { FormatDetailPage } from '@vibeschedule/frontend/components/formats/detail/format.detail.page';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Format | vibeschedule',
};

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense>
      <FormatDetailPage id={id} />
    </Suspense>
  );
}
