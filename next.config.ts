import type { NextConfig } from 'next';

// Remote images are served from the project's Supabase Storage bucket.
const supabaseHost = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')
  .replace(/^https?:\/\//, '')
  .split('/')[0];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  eslint: { ignoreDuringBuilds: true },
  images: {
    remotePatterns: supabaseHost
      ? [{ protocol: 'https', hostname: supabaseHost, pathname: '/**' }]
      : [],
    formats: ['image/avif', 'image/webp'],
  },
};

export default nextConfig;
