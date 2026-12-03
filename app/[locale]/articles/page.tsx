import type { Metadata } from 'next';
import Nav from '@/components/Nav';
import CasesGrid from '@/components/CasesGrid';
import Footer from '@/components/Footer';
import { staticPageMetadata } from '@/lib/seo-config';

export async function generateMetadata({
  params
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return staticPageMetadata(locale, '/articles');
}

export default async function ArticlesPage({
  params
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  return (
    <div className="subpage">
      <Nav />
      <CasesGrid locale={locale} collection="articles" />
      <Footer />
    </div>
  );
}
