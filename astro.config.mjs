// @ts-check
import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import sitemap from '@astrojs/sitemap';

// Absolute site URL, used for canonical/hreflang links, Open Graph and the sitemap.
// On Vercel the production domain is picked up automatically; set SITE_URL to override.
const site =
  process.env.SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : 'https://maexam.vercel.app');

export default defineConfig({
  site,
  output: 'static',
  trailingSlash: 'ignore',
  build: { format: 'directory', inlineStylesheets: 'always' },
  i18n: {
    locales: ['ar', 'en'],
    defaultLocale: 'ar',
    routing: { prefixDefaultLocale: false },
  },
  integrations: [
    preact(),
    sitemap({
      i18n: { defaultLocale: 'ar', locales: { ar: 'ar', en: 'en' } },
      filter: (page) => !/\/404\/?$/.test(page),
      // Vercel serves clean URLs without a trailing slash; keep the sitemap identical to the canonical URLs.
      serialize(item) {
        const strip = (/** @type {string} */ u) => u.replace(/(?<=[^/])\/$/, '').replace(/^(https?:\/\/[^/]+)$/, '$1/');
        item.url = strip(item.url);
        if (item.links) item.links = item.links.map((l) => ({ ...l, url: strip(l.url) }));
        return item;
      },
    }),
  ],
  devToolbar: { enabled: false },
});
