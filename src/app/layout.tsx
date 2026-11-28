import type { Metadata } from 'next'
import localFont from 'next/font/local'
import { GeistMono } from 'geist/font/mono'
import { GeistSans } from 'geist/font/sans'
import type { CSSProperties, ReactNode } from 'react'
import { visualTokens } from '../lib/visual-tokens'
import './globals.css'

const wordmarkFont = localFont({
  src: './fonts/bricolage-wordmark.woff2',
  weight: '800',
  variable: '--font-hidn-wordmark',
  adjustFontFallback: false,
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'hidn.',
  description: 'See what makes up your checkout.',
}

const palette = Object.fromEntries(
  Object.entries(visualTokens).map(([name, value]) => [
    `--hidn-${name === 'addOn' ? 'add-on' : name}`,
    value,
  ]),
) as CSSProperties

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB" className={`${GeistSans.variable} ${GeistMono.variable} ${wordmarkFont.variable}`} style={palette}>
      <body>{children}</body>
    </html>
  )
}
