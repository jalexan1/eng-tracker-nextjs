//import type { NextConfig } from 'next'

const nextConfig = {
  // Garantiza que /games/neonrun/ siempre tenga trailing slash,
  // lo que permite que las rutas relativas (game.js, iap.js) resuelvan correctamente.
  trailingSlash: true,
  experimental: {
    typedRoutes: true,
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co', pathname: '/storage/v1/object/public/**' },
    ],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Permissions-Policy',
            value: 'microphone=(self)',
          },
        ],
      },
    ]
  },
}

export default nextConfig
