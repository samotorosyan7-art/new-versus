import { COLLECTIONS, getAllInsights, type Collection } from '@/lib/mdx';
import { getTranslations } from 'next-intl/server';
import MoreInsightsRail from '@/components/MoreInsightsRail';

interface MoreInsightsProps {
  locale: string;
  currentSlug: string;
  collection?: Collection;
}

export default async function MoreInsights({ locale, currentSlug, collection = 'cases' }: MoreInsightsProps) {
  const posts = getAllInsights(locale, collection).filter((post) => post.slug !== currentSlug);

  if (posts.length === 0) return null;

  const t = await getTranslations('Blog');
  const ta = await getTranslations('Articles');
  const heading = collection === 'articles' ? ta('more') : t('moreInsights');

  return (
    <section className="more-insights" aria-label={heading}>
      <div className="more-insights-header">
        <h2 className="section-label">{heading}</h2>
      </div>

      <MoreInsightsRail
        posts={posts}
        readMoreLabel={t('readMore')}
        prevLabel={t('previousInsight')}
        nextLabel={t('nextInsight')}
        basePath={COLLECTIONS[collection].basePath}
      />
    </section>
  );
}
