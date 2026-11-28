import { CheckoutStudio } from '../features/checkout-activity/CheckoutStudio'
import { checkoutFixtures } from '../lib/fixtures'

export default function HomePage() {
  return <CheckoutStudio sample={checkoutFixtures.ready} landing />
}
