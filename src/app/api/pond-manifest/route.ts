import { NextRequest, NextResponse } from 'next/server';

// For iPhones before iOS 26: without a manifest their Home Screen icon may not send notifications, and with a fixed one every icon would
// open an empty pond. So each gets its own, which starts at the address that carries its pond (see CARRY in public/demo/index.html).
export function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const test = searchParams.get('t') === '1';
  const pond = searchParams.get('pond') ?? '';
  const start = test ? '/pondtest' : '/';
  const carried = /^1-[a-z0-9_-]{10,300}$/i.test(pond) ? `?pond=${encodeURIComponent(pond)}` : '';
  return NextResponse.json(
    {
      name: test ? 'Serenity Pond (test)' : 'Serenity Pond',
      short_name: test ? 'Pond test' : 'Serenity Pond',
      start_url: start + carried,
      scope: start,
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#fcfcfc',
      theme_color: '#fcfcfc',
      icons: [192, 512].map((n) => ({ src: `/demo/icon/lotus-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })),
    },
    { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store' } },
  );
}
