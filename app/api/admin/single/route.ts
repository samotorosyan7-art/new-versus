import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { contentPath, toCollection } from '@/lib/mdx';

export async function POST(req: Request) {
  try {
    const { password, fileName, collection } = await req.json();

    if (password !== (process.env.ADMIN_PASSWORD || 'admin1211')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only accept a file name that actually exists in the collection's folder.
    const target = toCollection(collection);
    const dir = contentPath(target);
    const match = fs.existsSync(dir) ? fs.readdirSync(dir).find((f) => f === fileName) : undefined;
    if (!match) {
      return NextResponse.json({ error: 'File not found' }, { status: 404 });
    }
    const fullPath = contentPath(target, match);

    const raw = fs.readFileSync(fullPath, 'utf8');
    const { data, content } = matter(raw);

    return NextResponse.json({
      title: data.title || '',
      excerpt: data.excerpt || '',
      content: content.trim(),
      order: typeof data.order === 'number' ? data.order : '',
      image: data.image || '',
      imageAlt: typeof data.imageAlt === 'string' ? data.imageAlt : '',
      seoImageAlt: typeof data.seoImageAlt === 'string' ? data.seoImageAlt : '',
      metaTitle: typeof data.metaTitle === 'string' ? data.metaTitle : '',
      metaDescription: typeof data.metaDescription === 'string' ? data.metaDescription : '',
      seoImage: typeof data.seoImage === 'string' ? data.seoImage : '',
      noindex: data.noindex === true,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
