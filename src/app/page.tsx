import type { Metadata } from 'next'
import { FlightWorkspace } from '../features/flights/FlightWorkspace'

export const metadata: Metadata = {
  title: 'hidn. · Compare flight costs',
  description: 'Compare the fare, taxes and optional charges in your flight checkout.',
}

export default function HomePage() {
  return <FlightWorkspace />
}
