import type { Metadata } from 'next';
import Nav from '@/components/Nav';
import { Link } from '@/navigation';
import Hero from '@/components/Hero';
import Services from '@/components/Services';
import Ticker from '@/components/Ticker';
import IntakeForm from '@/components/IntakeForm';
import BlogGrid from '@/components/BlogGrid';
import Footer from '@/components/Footer';
import { staticPageMetadata } from '@/lib/seo-config';

export async function generateMetadata({
  params
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return staticPageMetadata(locale, '/', { absoluteTitle: true });
}

export default async function Home({
  params
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Services />
        {/* <Ticker /> */}
        {/* <IntakeForm /> */}
        <BlogGrid locale={locale} />
        <BlogGrid locale={locale} collection="articles" />
      </main>
      <Footer />
    </>
  );
}
