import type { Metadata } from 'next';
import Nav from '@/components/Nav';
import Footer from '@/components/Footer';
import Protocol from '@/components/Protocol';
import { staticPageMetadata } from '@/lib/seo-config';

export async function generateMetadata({
  params
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return staticPageMetadata(locale, '/protocol');
}

export default function ProtocolPage() {
  return (
    <main className="subpage">
      <Nav />
      <Protocol />
      <Footer />
    </main>
  );
}
