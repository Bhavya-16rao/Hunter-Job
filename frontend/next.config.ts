import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  ...(process.env.VERCEL ? {} : { output: 'standalone' as const }),
  ...(process.env.NEXTAUTH_URL ? { env: { NEXTAUTH_URL: process.env.NEXTAUTH_URL } } : {}),
  experimental:{
    cpus:1,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
};

export default nextConfig;
