import type { Metadata } from 'next'
import { CheckoutSessionReview } from '../../features/scene/CheckoutSessionReview'
import { ScenePreview } from '../../features/scene/ScenePreview'
import { checkoutFixtures } from '../../lib/fixtures'

export const metadata: Metadata = {
  title: 'Checkout review in 3D | hidn.',
  description: 'Review the price layers and see what changes your checkout total.',
}

export default async function ScenePreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ scenario?: string | string[]; session?: string | string[] }>
}) {
  const { scenario, session } = await searchParams
  if (typeof session === 'string' && /^[\w-]+$/.test(session)) return <CheckoutSessionReview key={session} id={session} />
  const replay = scenario === 'mismatch' ? checkoutFixtures.mismatch : checkoutFixtures.verified
  const { baseline, merchant } = checkoutFixtures.ready.session
  if (!baseline) throw new Error('The scene preview requires a checkout fixture.')

  return <ScenePreview key={replay.session.stage} baseline={baseline} merchant={merchant} replay={replay} />
}
