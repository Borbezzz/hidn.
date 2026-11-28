import type { Metadata } from 'next'
import { ScenePreview } from '../../features/scene/ScenePreview'
import { checkoutFixtures } from '../../lib/fixtures'

export const metadata: Metadata = {
  title: 'Sample checkout in 3D | hidn.',
  description: 'Review the price layers and replay a change to the sample checkout.',
}

export default async function ScenePreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ scenario?: string | string[] }>
}) {
  const { scenario } = await searchParams
  const replay = scenario === 'mismatch' ? checkoutFixtures.mismatch : checkoutFixtures.verified
  const { baseline, merchant } = checkoutFixtures.ready.session
  if (!baseline) throw new Error('The scene preview requires a checkout fixture.')

  return <ScenePreview key={replay.session.stage} baseline={baseline} merchant={merchant} replay={replay} />
}
