import type { Metadata } from 'next';
import Services from '@/components/Services';
import Nav from '@/components/Nav';
import Footer from '@/components/Footer';
import { staticPageMetadata } from '@/lib/seo-config';

export async function generateMetadata({
  params
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return staticPageMetadata(locale, '/practice-areas');
}

export default function PracticeAreasPage() {
  return (
    <main className="subpage">
      <Nav />
      <Services />
      <Footer />
    </main>
  );
}
