import type { NextConfig } from 'next';

// The pond has two addresses: / and /pondtest (Ido, 27 Dec). These are the old ones: the first prototype (/flow) and
// versions that were compared. Only the pages move: /demo/art/… and /flow/icon-… are files the pond itself loads
const OLD_PONDS = ['demo', 'flow', 'cut', 'lotus2', 'ponds', 'oldponds', 'blendponds', 'firstmap'];

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  async redirects() {
    // what follows the ? comes along, so /demo?test still opens the test pond
    return OLD_PONDS.flatMap((name) => [`/${name}`, `/${name}/index.html`])
      .map((source) => ({ source, destination: '/', permanent: false }));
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
