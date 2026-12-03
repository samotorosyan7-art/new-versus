import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { commitFiles, isProductionRuntime, type FileChange } from '@/lib/github-content';
import { slugify } from '@/lib/slugify';
import { COLLECTIONS, contentPath, getInsightRedirects, redirectsPath, toCollection, type Collection } from '@/lib/mdx';
const LOCALES = ['en', 'hy', 'ru'] as const;
type Locale = typeof LOCALES[number];

const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const MAX_IMAGE_SIZE = 1024 * 1024; // the GitHub Contents/blobs APIs reject much larger payloads anyway

type TranslationInput = {
  title: string;
  excerpt: string;
  content: string;
  metaTitle?: string;
  metaDescription?: string;
  noindex?: boolean;
  /** Alt text for the cover / share image. Per language, unlike the images themselves. */
  imageAlt?: string;
  seoImageAlt?: string;
};

/** JSON strings are valid YAML double-quoted scalars, so quotes/backslashes in text can't break the frontmatter. */
const yamlString = (value: string) => JSON.stringify(value);

class UploadError extends Error {}

function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

function buildMdx(t: TranslationInput, image: string, seoImage: string, hasOrder: boolean, parsedOrder: number, tag: string): string {
  const date = new Date().toISOString().split('T')[0];
  const orderLine = hasOrder ? `\norder: ${parsedOrder}` : '';
  const metaTitle = (t.metaTitle || '').trim();
  const metaDescription = (t.metaDescription || '').trim();
  const imageAlt = (t.imageAlt || '').trim();
  const seoImageAlt = (t.seoImageAlt || '').trim();
  const altLine = imageAlt ? `\nimageAlt: ${yamlString(imageAlt)}` : '';
  const seoLines = [
    metaTitle ? `metaTitle: ${yamlString(metaTitle)}` : '',
    metaDescription ? `metaDescription: ${yamlString(metaDescription)}` : '',
    seoImage ? `seoImage: ${yamlString(seoImage)}` : '',
    seoImageAlt ? `seoImageAlt: ${yamlString(seoImageAlt)}` : '',
    t.noindex ? 'noindex: true' : '',
  ].filter(Boolean).map((line) => `\n${line}`).join('');
  return `---
title: ${yamlString(t.title)}
date: "${date}"
tag: "${tag}"
excerpt: ${yamlString(t.excerpt)}
isFeatured: false${orderLine}
image: "${image || ''}"${altLine}${seoLines}
---

${t.content}
`;
}

/** Rewrites only the `image:` frontmatter line, leaving title/excerpt/content/order untouched. */
function setFrontmatterImage(raw: string, image: string): string {
  return setFrontmatterField(raw, 'image', yamlString(image));
}

/** Sets (or, with null, removes) one single-line frontmatter field, leaving the rest untouched. */
function setFrontmatterField(raw: string, key: string, value: string | null): string {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) return raw;
  const [, frontmatter, body] = match;
  const lineRe = new RegExp(`^${key}:.*$`, 'm');
  let newFrontmatter: string;
  if (value === null) {
    newFrontmatter = frontmatter.replace(new RegExp(`^${key}:.*\\n?`, 'm'), '').replace(/\n$/, '');
  } else {
    const line = `${key}: ${value}`;
    newFrontmatter = lineRe.test(frontmatter) ? frontmatter.replace(lineRe, () => line) : `${frontmatter}\n${line}`;
  }
  return `---\n${newFrontmatter}\n---\n${body}`;
}

/** Rewrites only the `order:` frontmatter line (or removes/adds it), leaving everything else untouched. */
function setFrontmatterOrder(raw: string, hasOrder: boolean, parsedOrder: number): string {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) return raw;
  const [, frontmatter, body] = match;
  const withoutOrder = frontmatter.replace(/^order:.*\n?/m, '');
  const newFrontmatter = hasOrder
    ? (/^isFeatured:.*$/m.test(withoutOrder)
      ? withoutOrder.replace(/^(isFeatured:.*)$/m, `$1\norder: ${parsedOrder}`)
      : `${withoutOrder}\norder: ${parsedOrder}`)
    : withoutOrder;
  return `---\n${newFrontmatter}\n---\n${body}`;
}

function readLocalFile(collection: Collection, fileName: string): string | null {
  const filePath = contentPath(collection, fileName);
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null;
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const password = formData.get('password');

    if (password !== (process.env.ADMIN_PASSWORD || 'admin1211')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const collection = toCollection(formData.get('collection'));
    const config = COLLECTIONS[collection];
    const CONTENT_DIR = contentPath(collection);
    const REDIRECTS_PATH = redirectsPath(collection);
    // Cases have always been tagged "Article" in frontmatter; keep that, and tag
    // articles with something distinguishable.
    const tag = collection === 'articles' ? 'Insight' : 'Article';

    let translationsInput: Record<string, TranslationInput>;
    try {
      translationsInput = JSON.parse(String(formData.get('translations') || '{}'));
    } catch {
      return NextResponse.json({ error: 'Invalid translations payload' }, { status: 400 });
    }
    const localesToSave = Object.keys(translationsInput).filter(isLocale);
    if (localesToSave.length === 0) {
      return NextResponse.json({ error: 'No translations provided' }, { status: 400 });
    }

    // The URL slug is a case-level id shared by every translation. It's only ever derived
    // from the title for a brand-new case (no previousSlug). Editing an existing case's
    // title must never silently change its slug — that used to delete the live file with
    // no redirect left behind, so any bookmarked/indexed link to it 404'd in prod.
    const previousSlugRaw = String(formData.get('previousSlug') || '');
    const previousSlug = previousSlugRaw ? slugify(previousSlugRaw) : null;
    const requestedSlug = String(formData.get('slug') || '');
    const slug = slugify(requestedSlug || previousSlug || translationsInput[localesToSave[0]].title);

    if (!slug) {
      return NextResponse.json({ error: 'Could not derive a URL slug — please provide a title or slug' }, { status: 400 });
    }

    const inProd = isProductionRuntime();
    const changes: FileChange[] = [];
    const deletions: string[] = [];

    // Order is a case-level field shared across every translation, like the image —
    // it controls placement on the Cases grid, which isn't per-language.
    const orderRaw = String(formData.get('order') || '');
    const parsedOrder = Number(orderRaw);
    const hasOrder = orderRaw !== '' && !Number.isNaN(parsedOrder);

    // Stores an uploaded image (committed in prod, written to public/ locally) and returns its URL.
    const storeUpload = async (file: File, suffix: string): Promise<string> => {
      const ext = MIME_EXTENSIONS[file.type];
      if (!ext) throw new UploadError('Unsupported image type. Use JPEG, PNG, WEBP, or GIF.');
      if (file.size > MAX_IMAGE_SIZE) throw new UploadError('Image is too large. Please keep it under 1MB.');
      const safeSlug = slug.replace(/[^a-z0-9-]/g, '').slice(0, 60) || collection;
      const fileName = `${safeSlug}${suffix}-${Date.now()}.${ext}`;
      const buffer = Buffer.from(await file.arrayBuffer());

      if (inProd) {
        changes.push({ path: `public/${config.uploads}/${fileName}`, content: buffer.toString('base64'), encoding: 'base64' });
      } else {
        const dirPath = path.join(process.cwd(), 'public', config.uploads);
        if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
        fs.writeFileSync(path.join(dirPath, fileName), buffer);
      }
      return `/${config.uploads}/${fileName}`;
    };

    // Images: either a freshly uploaded file, or whatever the client already had.
    // The share (SEO) image is shared across languages, like the cover image.
    let imageToSave = String(formData.get('image') || '');
    let seoImageToSave = String(formData.get('seoImage') || '');
    try {
      const file = formData.get('file');
      if (file instanceof File) imageToSave = await storeUpload(file, '');
      const seoFile = formData.get('seoFile');
      if (seoFile instanceof File) seoImageToSave = await storeUpload(seoFile, '-share');
    } catch (err) {
      if (err instanceof UploadError) return NextResponse.json({ error: err.message }, { status: 400 });
      throw err;
    }

    const isRename = !!previousSlug && previousSlug !== slug;

    for (const locale of localesToSave) {
      const mdxContent = buildMdx(translationsInput[locale], imageToSave, seoImageToSave, hasOrder, parsedOrder, tag);
      const fileName = `${slug}.${locale}.mdx`;

      if (inProd) {
        changes.push({ path: `${config.dir}/${fileName}`, content: mdxContent, encoding: 'utf-8' });
        if (isRename) deletions.push(`${config.dir}/${previousSlug}.${locale}.mdx`);
      } else {
        if (!fs.existsSync(CONTENT_DIR)) fs.mkdirSync(CONTENT_DIR, { recursive: true });
        if (isRename) {
          const oldPath = contentPath(collection, `${previousSlug}.${locale}.mdx`);
          if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        }
        fs.writeFileSync(contentPath(collection, fileName), mdxContent, 'utf8');
      }
    }

    // Keep every other translation of this case (not edited in this save) in sync:
    // move it to the new slug on rename, and/or update its shared image/order.
    for (const locale of LOCALES) {
      if (localesToSave.includes(locale)) continue;
      const sourceFileName = isRename ? `${previousSlug}.${locale}.mdx` : `${slug}.${locale}.mdx`;
      const raw = readLocalFile(collection, sourceFileName);
      if (!raw) continue;

      const siblingData = matter(raw).data;
      const siblingImage = siblingData.image || '';
      const siblingOrder = typeof siblingData.order === 'number' ? siblingData.order : null;
      const needsImageUpdate = siblingImage !== imageToSave;
      const needsOrderUpdate = siblingOrder !== (hasOrder ? parsedOrder : null);
      const needsSeoImageUpdate = (siblingData.seoImage || '') !== seoImageToSave;
      if (!isRename && !needsImageUpdate && !needsOrderUpdate && !needsSeoImageUpdate) continue;

      let nextRaw = raw;
      if (needsImageUpdate) nextRaw = setFrontmatterImage(nextRaw, imageToSave);
      if (needsOrderUpdate) nextRaw = setFrontmatterOrder(nextRaw, hasOrder, parsedOrder);
      if (needsSeoImageUpdate) nextRaw = setFrontmatterField(nextRaw, 'seoImage', seoImageToSave ? yamlString(seoImageToSave) : null);
      const destFileName = `${slug}.${locale}.mdx`;

      if (inProd) {
        changes.push({ path: `${config.dir}/${destFileName}`, content: nextRaw, encoding: 'utf-8' });
        if (isRename) deletions.push(`${config.dir}/${sourceFileName}`);
      } else {
        if (isRename) {
          const oldPath = contentPath(collection, sourceFileName);
          if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        }
        fs.writeFileSync(contentPath(collection, destFileName), nextRaw, 'utf8');
      }
    }

    // Leave a redirect behind so links/bookmarks to the old slug still resolve,
    // and repoint any earlier redirect that used to land on this slug.
    if (isRename && previousSlug) {
      const redirects = getInsightRedirects(collection);
      for (const [from, to] of Object.entries(redirects)) {
        if (to === previousSlug) redirects[from] = slug;
      }
      redirects[previousSlug] = slug;
      const redirectsContent = JSON.stringify(redirects, null, 2) + '\n';

      if (inProd) {
        changes.push({ path: config.redirects, content: redirectsContent, encoding: 'utf-8' });
      } else {
        fs.writeFileSync(REDIRECTS_PATH, redirectsContent, 'utf8');
      }
    }

    if (inProd) {
      await commitFiles(changes, deletions, `Save ${config.label.toLowerCase()}: ${slug}`);
    }

    return NextResponse.json({
      success: true,
      slug,
      image: imageToSave,
      seoImage: seoImageToSave,
      message: inProd ? 'Saved! Live in ~1-2 minutes once the site redeploys.' : `${config.label} saved successfully!`,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to save' }, { status: 500 });
  }
}
