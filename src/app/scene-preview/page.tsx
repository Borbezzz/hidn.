import type { Metadata } from 'next'
import { ScenePreview } from '../../features/scene/ScenePreview'
import { checkoutFixtures } from '../../lib/fixtures'

export const metadata: Metadata = { title: 'Scene preview | hidn.' }

export default function ScenePreviewPage() {
  const { baseline, merchant } = checkoutFixtures.ready.session
  if (!baseline) throw new Error('The scene preview requires a checkout fixture.')

  return <ScenePreview baseline={baseline} merchant={merchant} />
}
