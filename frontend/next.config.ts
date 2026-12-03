import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: "standalone",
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
