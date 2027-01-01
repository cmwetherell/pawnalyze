const fs = require('fs');

const SITE = 'https://www.pawnalyze.com';

/** Pages of the elite events: app/events-sitemap.xml lists them, as they come and go while the site is running. */
const isEvent = path => {
    const { routes } = JSON.parse(fs.readFileSync('.next/prerender-manifest.json', 'utf8'));
    return Boolean(routes[path]?.srcRoute?.startsWith('/simulations/[event]'));
};

/** @type {import('next-sitemap').IConfig} */
module.exports = {
    // The address that answers: pawnalyze.com redirects to it.
    siteUrl: process.env.SITE_URL || SITE,
    generateRobotsTxt: true,
    // Only what a search result can show. The component catalog is for people working on the site.
    exclude: ['/styleguide', '/icon.svg', '/apple-icon.png', '/manifest.webmanifest', '/events-sitemap.xml', '/opengraph-image', '*/opengraph-image'],
    // The time of the build says nothing about when a page changed, and Google ignores the other two.
    autoLastmod: false,
    changefreq: undefined,
    priority: undefined,
    transform: async (config, path) => (isEvent(path) ? null : { loc: path }),
    additionalPaths: async () => ['/world-chess-championship-2026', '/simulations/chess-olympiad-2026/boards', '/simulations/womens-chess-olympiad-2026/boards'].map(loc => ({ loc })),
    robotsTxtOptions: {
        policies: [{ userAgent: '*', allow: '/' }],
        additionalSitemaps: [`${SITE}/events-sitemap.xml`],
        // Only here: a sitemap index may not name sitemaps of another host.
        transformRobotsTxt: async (_, txt) => `${txt.trimEnd()}\nSitemap: https://blog.pawnalyze.com/sitemap.xml\n`,
    },
};
