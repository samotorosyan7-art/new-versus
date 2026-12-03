import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { commitFiles, isProductionRuntime, type FileChange } from '@/lib/github-content';
import { locales, SITE_NAME, type Locale } from '@/lib/seo';
import {
  getDefaultPageMeta,
  getSeoConfig,
  getStaticPages,
  SEO_CONFIG_REPO_PATH,
  SEO_UPLOADS,
  seoConfigPath,
  type LocaleSeo,
  type PageSeo,
  type SeoConfig,
} from '@/lib/seo-config';
import en from '@/messages/en.json';
import hy from '@/messages/hy.json';
import ru from '@/messages/ru.json';

const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const MAX_IMAGE_SIZE = 1024 * 1024;
const SITE_KEY = '__site__';

function isAuthorized(password: unknown) {
  return password === (process.env.ADMIN_PASSWORD || 'admin1211');
}

function str(value: unknown, max = 500): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Only an uploaded path or a site-relative/absolute http(s) URL is accepted as an image. */
function imageUrl(value: unknown): string {
  const v = str(value, 1000);
  return v.startsWith('/') || /^https?:\/\//.test(v) ? v : '';
}

/** Keeps known pages and fields only, and drops empty values so the JSON stays readable. */
function sanitize(input: any): SeoConfig {
  const knownPaths = new Set(getStaticPages().map((p) => p.path));
  const out: SeoConfig = { site: {}, pages: {} };

  const site = input?.site ?? {};
  const titleSuffix = str(site.titleSuffix, 120);
  if (titleSuffix) out.site.titleSuffix = titleSuffix;
  const defaultImage = imageUrl(site.defaultImage);
  if (defaultImage) out.site.defaultImage = defaultImage;
  const defaultDescription: Partial<Record<Locale, string>> = {};
  for (const l of locales) {
    const d = str(site.defaultDescription?.[l]);
    if (d) defaultDescription[l] = d;
  }
  if (Object.keys(defaultDescription).length) out.site.defaultDescription = defaultDescription;
  const defaultImageAlt: Partial<Record<Locale, string>> = {};
  for (const l of locales) {
    const a = str(site.defaultImageAlt?.[l], 300);
    if (a) defaultImageAlt[l] = a;
  }
  if (Object.keys(defaultImageAlt).length) out.site.defaultImageAlt = defaultImageAlt;

  for (const [pagePath, raw] of Object.entries<any>(input?.pages ?? {})) {
    if (!knownPaths.has(pagePath)) continue;
    const page: PageSeo = {};
    const image = imageUrl(raw?.image);
    if (image) page.image = image;
    const pageLocales: Partial<Record<Locale, LocaleSeo>> = {};
    for (const l of locales) {
      const src = raw?.locales?.[l] ?? {};
      const entry: LocaleSeo = {};
      const title = str(src.title, 200);
      const description = str(src.description);
      if (title) entry.title = title;
      if (description) entry.description = description;
      if (src.noindex === true) entry.noindex = true;
      const imageAlt = str(src.imageAlt, 300);
      if (imageAlt) entry.imageAlt = imageAlt;
      if (Object.keys(entry).length) pageLocales[l] = entry;
    }
    if (Object.keys(pageLocales).length) page.locales = pageLocales;
    if (Object.keys(page).length) out.pages[pagePath] = page;
  }

  return out;
}

const MESSAGES: Record<Locale, any> = { en, hy, ru };

/** Pages plus the text each falls back to, so the admin can show what is live when a field is empty. */
function describePages() {
  return getStaticPages().map((page) => {
    const defaults: Record<string, { title: string; description: string }> = {};
    for (const l of locales) defaults[l] = getDefaultPageMeta(page.path, l) ?? { title: '', description: '' };
    return { ...page, defaults };
  });
}

function siteDefaults() {
  const description: Record<string, string> = {};
  const titleSuffix: Record<string, string> = {};
  for (const l of locales) {
    description[l] = MESSAGES[l]?.Meta?.home?.description ?? '';
    titleSuffix[l] = MESSAGES[l]?.Meta?.siteName ?? SITE_NAME;
  }
  return { titleSuffix, description, image: '/logo.png' };
}

export async function POST(req: Request) {
  try {
    const contentType = req.headers.get('content-type') || '';

    // Read: JSON body { password }
    if (contentType.includes('application/json')) {
      const { password } = await req.json();
      if (!isAuthorized(password)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      return NextResponse.json({ config: getSeoConfig(), pages: describePages(), siteDefaults: siteDefaults() });
    }

    // Save: multipart { password, config, file:<page path | __site__> }
    const formData = await req.formData();
    if (!isAuthorized(formData.get('password'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let input: any;
    try {
      input = JSON.parse(String(formData.get('config') || '{}'));
    } catch {
      return NextResponse.json({ error: 'Invalid config payload' }, { status: 400 });
    }

    const inProd = isProductionRuntime();
    const changes: FileChange[] = [];
    const knownPaths = new Set(getStaticPages().map((p) => p.path));

    // Uploaded share images, keyed by the page path they belong to (or the site default).
    for (const [field, value] of formData.entries()) {
      if (!field.startsWith('file:') || !(value instanceof File)) continue;
      const key = field.slice('file:'.length);
      if (key !== SITE_KEY && !knownPaths.has(key)) continue;

      const ext = MIME_EXTENSIONS[value.type];
      if (!ext) return NextResponse.json({ error: 'Unsupported image type. Use JPEG, PNG, WEBP, or GIF.' }, { status: 400 });
      if (value.size > MAX_IMAGE_SIZE) return NextResponse.json({ error: 'Image is too large. Please keep it under 1MB.' }, { status: 400 });

      const base = key === SITE_KEY ? 'site-default' : key === '/' ? 'home' : key.replace(/^\//, '').replace(/[^a-z0-9-]+/g, '-');
      const fileName = `${base.slice(0, 60)}-${Date.now()}.${ext}`;
      const buffer = Buffer.from(await value.arrayBuffer());
      const url = `/${SEO_UPLOADS}/${fileName}`;

      if (inProd) {
        changes.push({ path: `public/${SEO_UPLOADS}/${fileName}`, content: buffer.toString('base64'), encoding: 'base64' });
      } else {
        const dir = path.join(process.cwd(), 'public', SEO_UPLOADS);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, fileName), buffer);
      }

      if (key === SITE_KEY) {
        input.site = { ...(input.site ?? {}), defaultImage: url };
      } else {
        input.pages = input.pages ?? {};
        input.pages[key] = { ...(input.pages[key] ?? {}), image: url };
      }
    }

    const config = sanitize(input);
    const json = JSON.stringify(config, null, 2) + '\n';

    if (inProd) {
      changes.push({ path: SEO_CONFIG_REPO_PATH, content: json, encoding: 'utf-8' });
      await commitFiles(changes, [], 'Update page SEO settings');
    } else {
      const file = seoConfigPath();
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, json, 'utf8');
    }

    return NextResponse.json({
      success: true,
      config,
      message: inProd ? 'Saved! Live in ~1-2 minutes once the site redeploys.' : 'SEO settings saved.',
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to save' }, { status: 500 });
  }
}
