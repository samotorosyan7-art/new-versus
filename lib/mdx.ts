import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';

/**
 * Content collections managed from the admin panel. Each one is a folder of
 * `<slug>.<locale>.mdx` files with its own public route and redirect map.
 */
export const COLLECTIONS = {
  cases: {
    dir: 'content/insights',
    redirects: 'content/insight-redirects.json',
    uploads: 'uploads/cases',
    basePath: '/cases',
    label: 'Case',
  },
  articles: {
    dir: 'content/articles',
    redirects: 'content/article-redirects.json',
    uploads: 'uploads/articles',
    basePath: '/articles',
    label: 'Article',
  },
} as const;

export type Collection = keyof typeof COLLECTIONS;

export function isCollection(value: unknown): value is Collection {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(COLLECTIONS, value);
}

/** Resolves an untrusted collection name, defaulting to cases for older callers. */
export function toCollection(value: unknown): Collection {
  return isCollection(value) ? value : 'cases';
}

const CONTENT_FOLDERS: Record<Collection, string> = { cases: 'insights', articles: 'articles' };
const REDIRECT_FILES: Record<Collection, string> = {
  cases: 'insight-redirects.json',
  articles: 'article-redirects.json',
};

// Every content path is built as path.join(process.cwd(), 'content', ...) right here,
// so Next's file tracer can scope it to the content/ folder. Joining onto a path
// returned from elsewhere makes it give up and trace the entire project.

/** Absolute path of a collection's content folder, or of a file inside it. */
export function contentPath(collection: Collection, fileName = '') {
  return path.join(process.cwd(), 'content', CONTENT_FOLDERS[collection], fileName);
}

/** Absolute path of a collection's slug-redirect map. */
export function redirectsPath(collection: Collection) {
  return path.join(process.cwd(), 'content', REDIRECT_FILES[collection]);
}

export interface InsightMeta {
  slug: string;
  locale: string;
  title: string;
  date: string;
  tag: string;
  excerpt: string;
  isFeatured?: boolean;
  /** Manual sort order (lower = first). Configurable from the admin panel. */
  order?: number;
  /** Optional cover image path. Falls back to a placeholder when unset. */
  image?: string;
  /** Alt text for the cover image, per language. Falls back to the title. */
  imageAlt?: string;
  /** SEO overrides (admin "SEO" section). Empty values fall back to title/excerpt/image. */
  metaTitle?: string;
  metaDescription?: string;
  /** Share image, shared across languages. */
  seoImage?: string;
  /** Alt text for the share image, per language. */
  seoImageAlt?: string;
  /** Hide this translation from search engines. */
  noindex?: boolean;
}

export interface Insight extends InsightMeta {
  content: string;
}

function seoFields(data: Record<string, any>) {
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  return {
    metaTitle: str(data.metaTitle),
    metaDescription: str(data.metaDescription),
    seoImage: str(data.seoImage),
    imageAlt: str(data.imageAlt),
    seoImageAlt: str(data.seoImageAlt),
    noindex: data.noindex === true,
  };
}

/** Returns all insight posts for a given locale, sorted by date descending */
export function getAllInsights(locale: string, collection: Collection = 'cases'): InsightMeta[] {
  const CONTENT_DIR = contentPath(collection);
  if (!fs.existsSync(CONTENT_DIR)) return [];

  const files = fs.readdirSync(CONTENT_DIR);

  const posts: InsightMeta[] = [];

  for (const file of files) {
    const match = file.match(/^(.+)\.(en|hy|ru)\.mdx?$/);
    if (!match) continue;

    const [, slug, fileLocale] = match;
    if (fileLocale !== locale) continue;

    const fullPath = contentPath(collection, file);
    const raw = fs.readFileSync(fullPath, 'utf-8');
    const { data } = matter(raw);

    posts.push({
      slug,
      locale: fileLocale,
      title: data.title ?? '',
      date: data.date ?? '',
      tag: data.tag ?? 'Insight',
      excerpt: data.excerpt ?? '',
      isFeatured: data.isFeatured ?? false,
      order: typeof data.order === 'number' ? data.order : undefined,
      image: data.image ?? undefined,
      ...seoFields(data),
    });
  }

  // Sort: by manual order first (lower = earlier; items without an order go last),
  // then featured, then by date descending.
  return posts.sort((a, b) => {
    const ao = a.order ?? Number.POSITIVE_INFINITY;
    const bo = b.order ?? Number.POSITIVE_INFINITY;
    if (ao !== bo) return ao - bo;
    if (a.isFeatured && !b.isFeatured) return -1;
    if (!a.isFeatured && b.isFeatured) return 1;
    return new Date(b.date).getTime() - new Date(a.date).getTime();
  });
}

/** Returns a single insight post with full MDX content string. Falls back to whichever
 * other locale is available for the same slug, so a case missing one translation still
 * opens instead of 404ing. */
export function getInsightBySlug(slug: string, locale: string, collection: Collection = 'cases'): Insight | null {
  const candidateLocales = [locale, 'en', 'hy', 'ru'].filter((l, i, arr) => arr.indexOf(l) === i);

  for (const candidateLocale of candidateLocales) {
    const fullPath = contentPath(collection, `${slug}.${candidateLocale}.mdx`);
    if (!fs.existsSync(fullPath)) continue;

    const raw = fs.readFileSync(fullPath, 'utf-8');
    const { data, content } = matter(raw);

    return {
      slug,
      locale: candidateLocale,
      title: data.title ?? '',
      date: data.date ?? '',
      tag: data.tag ?? 'Insight',
      excerpt: data.excerpt ?? '',
      isFeatured: data.isFeatured ?? false,
      order: typeof data.order === 'number' ? data.order : undefined,
      image: data.image ?? undefined,
      ...seoFields(data),
      content,
    };
  }

  return null;
}

/** All unique slugs (for static params generation) */
export function getAllInsightSlugs(collection: Collection = 'cases'): { slug: string }[] {
  const CONTENT_DIR = contentPath(collection);
  if (!fs.existsSync(CONTENT_DIR)) return [];

  const files = fs.readdirSync(CONTENT_DIR);
  const slugSet = new Set<string>();

  for (const file of files) {
    const match = file.match(/^(.+)\.(en|hy|ru)\.mdx?$/);
    if (match) slugSet.add(match[1]);
  }

  return Array.from(slugSet).map((slug) => ({ slug }));
}

/** Maps an old slug to the slug it was renamed to from the admin panel. */
export function getInsightRedirects(collection: Collection = 'cases'): Record<string, string> {
  const REDIRECTS_PATH = redirectsPath(collection);
  if (!fs.existsSync(REDIRECTS_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(REDIRECTS_PATH, 'utf-8'));
  } catch {
    return {};
  }
}

/** Follows a chain of renames to the slug's current location, or null if it was never renamed. */
export function resolveInsightRedirect(slug: string, collection: Collection = 'cases'): string | null {
  const redirects = getInsightRedirects(collection);
  const seen = new Set([slug]);
  let current = slug;
  let target: string | null = null;

  while (redirects[current] && !seen.has(redirects[current])) {
    current = redirects[current];
    seen.add(current);
    target = current;
  }

  return target;
}
