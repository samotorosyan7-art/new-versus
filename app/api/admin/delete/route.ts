import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { commitFiles, isProductionRuntime } from '@/lib/github-content';
import { COLLECTIONS, contentPath, toCollection } from '@/lib/mdx';

export async function POST(req: Request) {
  try {
    const { password, fileNames, collection: collectionRaw } = await req.json();
    const collection = toCollection(collectionRaw);
    const { dir, label } = COLLECTIONS[collection];

    if (password !== (process.env.ADMIN_PASSWORD || 'admin1211')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const names: string[] = Array.isArray(fileNames)
      ? fileNames.filter((n): n is string => typeof n === 'string').map((n) => path.basename(n))
      : [];
    if (names.length === 0) {
      return NextResponse.json({ error: 'No files specified' }, { status: 400 });
    }

    if (isProductionRuntime()) {
      // Delete every locale file for this case as one commit, so a case delete
      // triggers exactly one deploy instead of one per translation.
      await commitFiles([], names.map((n) => `${dir}/${n}`), `Delete ${label.toLowerCase()}: ${names.join(', ')}`);
      return NextResponse.json({ success: true, message: 'Deleted! Live in ~1-2 minutes once the site redeploys.' });
    }

    for (const fileName of names) {
      const fullPath = contentPath(collection, fileName);
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    }
    return NextResponse.json({ success: true, message: 'Deleted successfully' });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
