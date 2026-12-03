import fs from 'fs';
import path from 'path';
import type { Metadata } from 'next';
import en from '@/messages/en.json';
import hy from '@/messages/hy.json';
import ru from '@/messages/ru.json';
import { locales, pageMetadata, SITE_NAME, type Locale } from '@/lib/seo';

/**
 * Admin-editable SEO overrides for the fixed (non-MDX) pages, stored in
 * content/seo/pages.json. Every field is optional: an empty value falls back to
 * the defaults in messages/*.json, so clearing a field restores the original.
 */

export type LocaleSeo = { title?: string; description?: string; noindex?: boolean; /** Share image alt text. */ imageAlt?: string };

export type PageSeo = {
  /** Share (Open Graph / Twitter) image, shared across languages. */
  image?: string;
  locales?: Partial<Record<Locale, LocaleSeo>>;
};

export type SiteSeo = {
  /** Appended to every page title except the home page: "<title> · <suffix>". */
  titleSuffix?: string;
  /** Share image for pages that have none of their own. */
  defaultImage?: string;
  /** Alt text for the default share image, per language. */
  defaultImageAlt?: Partial<Record<Locale, string>>;
  /** Fallback meta description, per language. */
  defaultDescription?: Partial<Record<Locale, string>>;
};

export type SeoConfig = {
  site: SiteSeo;
  /** Keyed by locale-agnostic path: '/', '/about', '/practice-areas/criminal-defense'. */
  pages: Record<string, PageSeo>;
};

export const SEO_CONFIG_REPO_PATH = 'content/seo/pages.json';
export const SEO_UPLOADS = 'uploads/seo';

export function seoConfigPath() {
  return path.join(process.cwd(), 'content', 'seo', 'pages.json');
}

export function emptySeoConfig(): SeoConfig {
  return { site: {}, pages: {} };
}

export function getSeoConfig(): SeoConfig {
  const file = seoConfigPath();
  if (!fs.existsSync(file)) return emptySeoConfig();
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
    return {
      site: parsed?.site && typeof parsed.site === 'object' ? parsed.site : {},
      pages: parsed?.pages && typeof parsed.pages === 'object' ? parsed.pages : {},
    };
  } catch {
    return emptySeoConfig();
  }
}

// ---------------------------------------------------------------------------
// Fixed pages and their default (messages-based) title/description
// ---------------------------------------------------------------------------

const MESSAGES: Record<Locale, any> = { en, hy, ru };

function toLocale(locale: string): Locale {
  return (locales as readonly string[]).includes(locale) ? (locale as Locale) : 'en';
}

const META_PAGES: Array<{ path: string; label: string; metaKey: string }> = [
  { path: '/', label: 'Home', metaKey: 'home' },
  { path: '/about', label: 'About', metaKey: 'about' },
  { path: '/practice-areas', label: 'Practice Areas', metaKey: 'practiceAreas' },
  { path: '/cases', label: 'Cases (list)', metaKey: 'cases' },
  { path: '/articles', label: 'Articles (list)', metaKey: 'articles' },
  { path: '/protocol', label: 'The Protocol', metaKey: 'protocol' },
  { path: '/contact', label: 'Contact', metaKey: 'contact' },
  { path: '/privacy-policy', label: 'Privacy Policy', metaKey: 'privacyPolicy' },
];

function practiceAreaSlugs(): string[] {
  const items = MESSAGES.en?.Services?.items;
  return Array.isArray(items) ? items.map((i: { slug?: string }) => i.slug).filter((s): s is string => !!s) : [];
}

function truncate(text: string, max = 160) {
  return text.length > max ? `${text.slice(0, max - 3).trim()}…` : text;
}

export type StaticPage = { path: string; label: string };

/** Every fixed page the admin can configure, in display order. */
export function getStaticPages(): StaticPage[] {
  const pages: StaticPage[] = META_PAGES.map(({ path, label }) => ({ path, label }));
  for (const slug of practiceAreaSlugs()) {
    const title = MESSAGES.en?.PracticeAreas?.[slug]?.title || slug;
    pages.push({ path: `/practice-areas/${slug}`, label: `Practice Area: ${title}` });
  }
  return pages;
}

/** The title/description a page uses when nothing is set in the admin. Null for unknown paths. */
export function getDefaultPageMeta(pagePath: string, localeRaw: string): { title: string; description: string } | null {
  const m = MESSAGES[toLocale(localeRaw)];
  const meta = META_PAGES.find((p) => p.path === pagePath);
  if (meta) {
    const entry = m?.Meta?.[meta.metaKey] ?? MESSAGES.en.Meta[meta.metaKey];
    return { title: entry?.title ?? '', description: entry?.description ?? '' };
  }

  const pa = pagePath.match(/^\/practice-areas\/([^/]+)$/);
  if (pa) {
    const area = m?.PracticeAreas?.[pa[1]];
    if (!area) return null;
    const rows = Array.isArray(area.rows) ? area.rows : [];
    return { title: area.title ?? '', description: truncate(typeof rows[0] === 'string' ? rows[0] : '') };
  }

  return null;
}

/** Site-wide title suffix ("· Versus Law Firm") used by the layout's title template. */
export function getTitleSuffix(localeRaw: string): string {
  const custom = getSeoConfig().site.titleSuffix?.trim();
  return custom || MESSAGES[toLocale(localeRaw)]?.Meta?.siteName || SITE_NAME;
}

export function getDefaultDescription(localeRaw: string): string {
  const locale = toLocale(localeRaw);
  const custom = getSeoConfig().site.defaultDescription?.[locale]?.trim();
  return custom || MESSAGES[locale]?.Meta?.home?.description || '';
}

export function getDefaultShareImage(): string {
  return getSeoConfig().site.defaultImage?.trim() || '/logo.png';
}

/** Alt text for the site-wide default share image in this language ('' when unset). */
export function getDefaultShareImageAlt(localeRaw: string): string {
  return getSeoConfig().site.defaultImageAlt?.[toLocale(localeRaw)]?.trim() || '';
}

/** Whether a fixed page has been hidden from search engines for this language. */
export function isPageNoindex(pagePath: string, localeRaw: string): boolean {
  return !!getSeoConfig().pages[pagePath]?.locales?.[toLocale(localeRaw)]?.noindex;
}

/**
 * Metadata for a fixed page: admin overrides first, then the messages defaults.
 * `images` is the page's built-in share image (e.g. the portrait on About).
 */
export function staticPageMetadata(
  localeRaw: string,
  pagePath: string,
  opts: { absoluteTitle?: boolean; images?: string[] } = {}
): Metadata {
  const locale = toLocale(localeRaw);
  const defaults = getDefaultPageMeta(pagePath, locale) ?? { title: SITE_NAME, description: '' };
  const config = getSeoConfig();
  const page = config.pages[pagePath];
  const override = page?.locales?.[locale];

  const image = page?.image?.trim();
  const images = image ? [image] : opts.images?.length ? opts.images : [getDefaultShareImage()];
  // The page's own alt text wins; a page falling back to the site default image uses that image's alt.
  const imageAlt = override?.imageAlt?.trim() || (!image && !opts.images?.length ? getDefaultShareImageAlt(locale) : '');

  return pageMetadata({
    locale,
    path: pagePath,
    title: override?.title?.trim() || defaults.title,
    description: override?.description?.trim() || defaults.description || getDefaultDescription(locale),
    absoluteTitle: opts.absoluteTitle,
    images,
    imageAlt,
    noindex: !!override?.noindex,
  });
}
