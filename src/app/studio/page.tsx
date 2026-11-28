import type { Metadata } from 'next'
import { CheckoutStudio } from '../../features/checkout-activity/CheckoutStudio'
import { checkoutFixtures } from '../../lib/fixtures'

export const metadata: Metadata = {
  title: 'hidn. · Checkout activity',
  description: 'See how a checkout total comes together, one step at a time.',
}

export default function StudioPage() {
  return <CheckoutStudio sample={checkoutFixtures.ready} />
}
