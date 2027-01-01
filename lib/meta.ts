import type { Metadata } from 'next';

const SITE = 'Pawnalyze';

/** A page's title and description, for the tab, search results and shared links alike. `image` for pages without their own share image: 'site', or the address of another page's. */
export function pageMeta(name: string, description: string, { path, image }: { path: string; image?: string }): Metadata {
  const title = `${name} | ${SITE}`;
  const images = image && [image === 'site' ? '/opengraph-image' : image];
  return {
    title,
    description,
    // Every view of a page (?team=, ?round=, another host) is one page to a search engine.
    alternates: { canonical: path },
    openGraph: { title, description, type: 'website', locale: 'en_US', siteName: SITE, url: path, ...(images && { images }) },
    twitter: { card: 'summary_large_image', site: '@pawnalyze', creator: '@pawnalyze', title, description, ...(images && { images }) },
  };
}
