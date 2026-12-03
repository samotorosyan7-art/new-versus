import type { Metadata } from 'next';
import { staticPageMetadata } from '@/lib/seo-config';

export async function generateMetadata({
  params
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return staticPageMetadata(locale, '/about', { images: ['/Vache-Simonyan-scaled.png'] });
}

export default function AboutLayout({ children }: { children: React.ReactNode }) {
  return children;
}
