import type { NextConfig } from 'next'

const config: NextConfig = {
  async rewrites() {
    return { fallback: [{ source: '/', destination: '/scene-preview' }] }
  },
}

export default config
