import { COLLECTIONS, getAllInsights, type Collection, type InsightMeta } from '@/lib/mdx';
import { Link } from '@/navigation';
import { getTranslations } from 'next-intl/server';

interface BlogGridProps {
  locale: string;
  collection?: Collection;
}

export default async function BlogGrid({ locale, collection = 'cases' }: BlogGridProps) {
  const posts = getAllInsights(locale, collection);
  const t = await getTranslations('Blog');
  const ta = await getTranslations('Articles');
  const isArticles = collection === 'articles';
  const heading = isArticles ? ta('title') : t('allPosts');
  const readMore = isArticles ? ta('readMore') : t('readMore');
  const sectionId = isArticles ? 'articles-grid' : 'blog-grid';
  const { basePath } = COLLECTIONS[collection];

  // The articles block is an addition to the homepage — hide it entirely until
  // there's something to show, rather than printing an empty-state message.
  if (posts.length === 0 && isArticles) return null;

  if (posts.length === 0) {
    return (
      <section id={sectionId}>
        <div className="section-header reveal">
          <div>
            <h2 className="section-title">{heading}</h2>
          </div>
        </div>
        <p style={{ color: 'var(--text-muted)', marginTop: '48px' }}>{t('noPostsFound')}</p>
      </section>
    );
  }

  return (
    <section id={sectionId}>
      <div className="section-header reveal">
        <div>
          <h2 className="section-label">{heading}</h2>
        </div>
      </div>

      <div className="blog-grid reveal">
        <div className="blog-cards-grid">
          {posts.map((post: InsightMeta) => (
            <Link key={post.slug} href={`${basePath}/${post.slug}`} className="blog-card">
              <h3 className="blog-card-title">{post.title}</h3>
              {post.excerpt && (
                <p className="blog-card-excerpt">{post.excerpt}</p>
              )}
              <div className="blog-card-meta">
                <span className="blog-card-date">{post.date}</span>
                <span className="blog-card-arrow">{readMore}</span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
