const OG_FILES = ['./assets/fonts/*-og.ttf', './node_modules/flag-icons/flags/4x3/*.svg', './public/players/wcc/*-og.png', './public/players/wrb/*-og.png'];
const OG_ROUTES = [
  '/opengraph-image',
  '/world-chess-championship-2026/opengraph-image',
  '/world-chess-championship-2026/live/opengraph-image',
  '/simulations/*/opengraph-image',
  ...['world-rapid', 'womens-world-rapid', 'world-blitz', 'womens-world-blitz'].map(event => `/${event}-championship-2026/opengraph-image`),
  ...['/simulations/chess-olympiad-2026', '/simulations/womens-chess-olympiad-2026'].flatMap(event => [
    `${event}/opengraph-image`, `${event}/boards/opengraph-image`, `${event}/players/*/opengraph-image`,
  ]),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
    cacheComponents: true,
    // Player photos found by lib/events/photos.ts.
    images: { remotePatterns: ['upload', 'thumb'].map(host => ({ protocol: 'https', hostname: `${host}.wikimedia.org`, pathname: '/wikipedia/commons/**' })) },
    // Open Graph images read fonts, flags and player cut-outs from disk when they are drawn (lib/og/kit.tsx).
    outputFileTracingIncludes: Object.fromEntries(OG_ROUTES.map(route => [route, OG_FILES])),

        async redirects() {
          return [
            {
              // The same site at Vercel's own address. Not /api: Vercel's cron may call it there, and does not follow redirects.
              source: '/:path((?!api/).*)',
              has: [{ type: 'host', value: 'pawnalyze\\.vercel\\.app' }],
              destination: 'https://www.pawnalyze.com/:path',
              permanent: true,
            },
            {
              // does not add /docs since basePath: false is set
              source: '/chess-drama/2022/09/05/Analyzing-Allegations-Niemann-Cheating-Scandal.html',
              destination: 'https://blog.pawnalyze.com/chess-drama/2022/09/05/Analyzing-Allegations-Niemann-Cheating-Scandal.html',
              basePath: false,
              permanent: true,
            },
          ]
        },
        };

export default nextConfig;
