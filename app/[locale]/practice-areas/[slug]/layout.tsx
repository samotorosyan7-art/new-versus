import type { Metadata } from 'next';
import { SITE_NAME } from '@/lib/seo';
import { getDefaultPageMeta, staticPageMetadata } from '@/lib/seo-config';

export async function generateMetadata({
  params
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const pagePath = `/practice-areas/${slug}`;

  if (!getDefaultPageMeta(pagePath, locale)) {
    // Unknown slug — let the page handle the 404, but keep metadata sane.
    return {
      title: SITE_NAME,
      robots: { index: false, follow: false },
    };
  }

  return staticPageMetadata(locale, pagePath);
}

export default function PracticeAreaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
