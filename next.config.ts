import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  async redirects() {
    // where the first map was compared (27 Dec); it is the pond's map now
    return [{ source: '/firstmap', destination: '/pondtest', permanent: false }];
  },
  async rewrites() {
    return {
      // the home page is the pond (public/demo). beforeFiles, because the old
      // Serenity Plus home page (src/app/page.tsx) still exists at the same address
      beforeFiles: [{ source: '/', destination: '/demo/index.html' }],
      // the same page with a pond of its own for testing, and a menu that moves the days
      afterFiles: [
        { source: '/pondtest', destination: '/demo/index.html' },
      ],
      fallback: [],
    };
  },
};

export default nextConfig;
