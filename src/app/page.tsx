import type { Metadata } from 'next'
import { connection } from 'next/server'
import { FlightWorkspace } from '../features/flights/FlightWorkspace'

export const metadata: Metadata = {
  title: 'hidn. · Compare flight costs',
  description: 'Compare the fare, taxes and optional charges in your flight checkout.',
}

export default async function HomePage() {
  await connection()
  return <FlightWorkspace browserEnabled={Boolean(process.env.HAI_API_KEY?.trim())} />
}
