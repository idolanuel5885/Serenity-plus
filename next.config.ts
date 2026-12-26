import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  // the demo with a pond of its own for testing, and a menu that moves the days
  async rewrites() {
    return [{ source: '/pondtest', destination: '/demo/index.html' }, { source: '/lotus2', destination: '/lotus2/index.html' }, { source: '/oldponds', destination: '/ponds/index.html' }, { source: '/blendponds', destination: '/ponds/index.html' }];
  },
};

export default nextConfig;
