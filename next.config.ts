import type { NextConfig } from 'next'

const config: NextConfig = {
  async rewrites() {
    return { fallback: [{ source: '/', destination: '/studio' }] }
  },
}

export default config
