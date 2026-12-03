'use client';
import { useEffect, useState } from 'react';
import { AltTextField, SeoFields, ShareImageField, type SeoFieldValues } from './SeoFields';

const LOCALES = ['en', 'hy', 'ru'] as const;
type Locale = typeof LOCALES[number];
const LOCALE_LABELS: Record<Locale, string> = { en: 'English', hy: 'Armenian', ru: 'Russian' };
const SITE_KEY = '__site__';
// What share images are described as when no alt text is set (SITE_NAME in lib/seo.ts).
const SITE_NAME = 'Versus Law Firm';

type LocaleSeo = { title?: string; description?: string; noindex?: boolean; imageAlt?: string };
type PageSeo = { image?: string; locales?: Partial<Record<Locale, LocaleSeo>> };
type SiteSeo = { titleSuffix?: string; defaultImage?: string; defaultImageAlt?: Partial<Record<Locale, string>>; defaultDescription?: Partial<Record<Locale, string>> };
type SeoConfig = { site: SiteSeo; pages: Record<string, PageSeo> };
type PageInfo = { path: string; label: string; defaults: Record<Locale, { title: string; description: string }> };
type SiteDefaults = { titleSuffix: Record<Locale, string>; description: Record<Locale, string>; image: string };

const labelStyle: React.CSSProperties = { display: 'block', marginBottom: '8px', fontWeight: 'bold', fontSize: '13px' };
const hintStyle: React.CSSProperties = { color: 'var(--text-muted)', fontSize: '12px', marginTop: '6px', lineHeight: 1.4 };

function hasOverrides(page: PageSeo | undefined) {
  return !!page && (!!page.image || Object.values(page.locales ?? {}).some((l) => l && (l.title || l.description || l.noindex || l.imageAlt)));
}

/** "Pages" view of the admin: SEO for fixed pages plus site-wide defaults, saved to content/seo/pages.json. */
export default function SeoPagesPanel({ sidebarHeader }: { sidebarHeader: React.ReactNode }) {
  const [pages, setPages] = useState<PageInfo[]>([]);
  const [config, setConfig] = useState<SeoConfig>({ site: {}, pages: {} });
  const [siteDefaults, setSiteDefaults] = useState<SiteDefaults | null>(null);
  const [selected, setSelected] = useState<string>(SITE_KEY);
  const [activeLocale, setActiveLocale] = useState<Locale>('en');
  const [pendingFiles, setPendingFiles] = useState<Record<string, File>>({});
  const [uploadedFiles, setUploadedFiles] = useState<Record<string, File>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/admin/seo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: localStorage.getItem('adminAuthCode') || '' }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setPages(data.pages);
        setConfig({ site: data.config.site ?? {}, pages: data.config.pages ?? {} });
        setSiteDefaults(data.siteDefaults);
      } catch {
        setStatus('❌ Failed to load SEO settings.');
      }
      setIsLoading(false);
    })();
  }, []);

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const edit = (fn: (prev: SeoConfig) => SeoConfig) => {
    setConfig(fn);
    setIsDirty(true);
    setStatus('');
  };

  const updatePageLocale = (pagePath: string, patch: Partial<SeoFieldValues & { imageAlt: string }>) => {
    const mapped: LocaleSeo = {};
    if ('metaTitle' in patch) mapped.title = patch.metaTitle;
    if ('metaDescription' in patch) mapped.description = patch.metaDescription;
    if ('noindex' in patch) mapped.noindex = patch.noindex;
    if ('imageAlt' in patch) mapped.imageAlt = patch.imageAlt;
    edit((prev) => {
      const page = prev.pages[pagePath] ?? {};
      const current = page.locales?.[activeLocale] ?? {};
      return {
        ...prev,
        pages: { ...prev.pages, [pagePath]: { ...page, locales: { ...page.locales, [activeLocale]: { ...current, ...mapped } } } },
      };
    });
  };

  const setPageImage = (key: string, image: string) => {
    edit((prev) => key === SITE_KEY
      ? { ...prev, site: { ...prev.site, defaultImage: image } }
      : { ...prev, pages: { ...prev.pages, [key]: { ...prev.pages[key], image } } });
  };

  const stageFile = (key: string, file: File) => {
    setPendingFiles((prev) => ({ ...prev, [key]: file }));
    setIsDirty(true);
    setStatus('');
  };

  const removeImage = (key: string) => {
    setPendingFiles((prev) => { const next = { ...prev }; delete next[key]; return next; });
    setPageImage(key, '');
  };

  const handleSave = async () => {
    setIsSaving(true);
    setStatus('Saving...');
    try {
      const formData = new FormData();
      formData.append('password', localStorage.getItem('adminAuthCode') || '');
      formData.append('config', JSON.stringify(config));
      for (const [key, file] of Object.entries(pendingFiles)) formData.append(`file:${key}`, file);

      const res = await fetch('/api/admin/seo', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) {
        setStatus(`❌ Error: ${data.error}`);
      } else {
        // Keep the server's cleaned-up copy (with uploaded image URLs). New images aren't
        // live until the site redeploys, so keep previewing the local files meanwhile.
        setConfig({ site: data.config.site ?? {}, pages: data.config.pages ?? {} });
        setUploadedFiles((prev) => ({ ...prev, ...pendingFiles }));
        setPendingFiles({});
        setIsDirty(false);
        setStatus('✅ ' + data.message);
      }
    } catch {
      setStatus('❌ Network error while saving.');
    }
    setIsSaving(false);
  };

  const suffixFor = (l: Locale) => config.site.titleSuffix?.trim() || siteDefaults?.titleSuffix[l] || 'Versus Law Firm';
  const defaultDescriptionFor = (l: Locale) => config.site.defaultDescription?.[l]?.trim() || siteDefaults?.description[l] || '';
  const defaultImage = config.site.defaultImage || siteDefaults?.image || '/logo.png';

  const page = pages.find((p) => p.path === selected);
  const pageSeo = page ? config.pages[page.path] : undefined;
  const localeSeo = pageSeo?.locales?.[activeLocale] ?? {};

  const localeTabs = (isSet: (l: Locale) => boolean) => (
    <div style={{ display: 'flex', gap: '4px', marginBottom: '32px', borderBottom: '1px solid var(--border)' }}>
      {LOCALES.map((l) => (
        <button
          key={l} type="button" onClick={() => setActiveLocale(l)}
          style={{
            padding: '10px 18px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer', background: 'none', border: 'none',
            borderBottom: activeLocale === l ? '2px solid var(--accent)' : '2px solid transparent',
            color: activeLocale === l ? 'var(--accent)' : 'var(--text-muted)',
          }}
        >
          {LOCALE_LABELS[l]} {isSet(l) ? '●' : '○'}
        </button>
      ))}
    </div>
  );

  const sidebarItem = (key: string, title: string, subtitle: string, customised: boolean) => (
    <div
      key={key} onClick={() => setSelected(key)}
      style={{ cursor: 'pointer', background: selected === key ? 'var(--accent-dim)' : 'var(--bg)', border: '1px solid var(--border)', padding: '14px 16px', borderRadius: 'var(--radius-sm)', marginBottom: '10px' }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'baseline' }}>
        <div style={{ fontWeight: 600, fontSize: '14px', lineHeight: 1.3 }}>{title}</div>
        {customised ? <span style={{ fontSize: '9px', fontWeight: 'bold', padding: '2px 5px', borderRadius: '3px', color: 'var(--accent)', background: 'var(--accent-dim)', whiteSpace: 'nowrap' }}>CUSTOM</span> : null}
      </div>
      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: '4px' }}>{subtitle}</div>
    </div>
  );

  const siteCustomised = !!(config.site.titleSuffix || config.site.defaultImage || Object.values(config.site.defaultDescription ?? {}).some(Boolean) || Object.values(config.site.defaultImageAlt ?? {}).some(Boolean));

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg)' }}>
      {/* SIDEBAR */}
      <div style={{ width: '320px', borderRight: '1px solid var(--border)', background: 'var(--surface)', display: 'flex', flexDirection: 'column' }}>
        {sidebarHeader}
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px' }}>
          {isLoading ? <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Loading...</p> : (
            <>
              {sidebarItem(SITE_KEY, 'Site-wide defaults', 'title suffix · fallbacks', siteCustomised)}
              {pages.map((p) => sidebarItem(p.path, p.label, p.path, hasOverrides(config.pages[p.path])))}
            </>
          )}
        </div>
      </div>

      {/* EDITOR */}
      <div style={{ flex: 1, padding: '48px', overflowY: 'auto' }}>
        <div style={{ maxWidth: '800px', margin: '0 auto' }}>
          {isLoading ? null : selected === SITE_KEY ? (
            <>
              <h1 style={{ marginBottom: '8px', fontFamily: 'var(--font-serif)' }}>Site-wide SEO defaults</h1>
              <p style={{ ...hintStyle, fontSize: '13px', marginBottom: '32px' }}>
                Used by every page that doesn’t set its own value. Leave a field empty to keep the built-in default.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
                <div>
                  <label style={labelStyle}>Title suffix (all languages)</label>
                  <input
                    type="text" className="intake-input" style={{ marginBottom: 0 }}
                    value={config.site.titleSuffix ?? ''} placeholder={siteDefaults?.titleSuffix.en}
                    onChange={(e) => edit((prev) => ({ ...prev, site: { ...prev.site, titleSuffix: e.target.value } }))}
                  />
                  <p style={hintStyle}>Added after every page title except the home page, e.g. “About · {suffixFor('en')}”.</p>
                </div>

                <ShareImageField
                  label="Default share image (all languages)"
                  image={config.site.defaultImage ?? ''}
                  pendingFile={pendingFiles[SITE_KEY] ?? null}
                  previewFile={uploadedFiles[SITE_KEY] ?? null}
                  onSelect={(f) => stageFile(SITE_KEY, f)}
                  onRemove={() => removeImage(SITE_KEY)}
                  disabled={isSaving}
                  fallbackText="the site logo"
                />

                <div>
                  {localeTabs((l) => !!(config.site.defaultDescription?.[l] || config.site.defaultImageAlt?.[l]))}
                  <div style={{ marginBottom: '24px' }}>
                    <AltTextField
                      label={`Default share image alt text (${LOCALE_LABELS[activeLocale]})`}
                      value={config.site.defaultImageAlt?.[activeLocale] ?? ''}
                      onChange={(value) => edit((prev) => ({
                        ...prev,
                        site: { ...prev.site, defaultImageAlt: { ...prev.site.defaultImageAlt, [activeLocale]: value } },
                      }))}
                      fallback={SITE_NAME}
                      disabled={isSaving}
                    />
                  </div>
                  <label style={labelStyle}>Fallback meta description ({LOCALE_LABELS[activeLocale]})</label>
                  <textarea
                    className="intake-input" rows={3} style={{ marginBottom: 0, resize: 'vertical' }}
                    value={config.site.defaultDescription?.[activeLocale] ?? ''}
                    placeholder={siteDefaults?.description[activeLocale]}
                    onChange={(e) => edit((prev) => ({
                      ...prev,
                      site: { ...prev.site, defaultDescription: { ...prev.site.defaultDescription, [activeLocale]: e.target.value } },
                    }))}
                  />
                  <p style={hintStyle}>Used when a page has no description of its own.</p>
                </div>
              </div>
            </>
          ) : page ? (
            <>
              <h1 style={{ marginBottom: '8px', fontFamily: 'var(--font-serif)' }}>{page.label}</h1>
              <p style={{ color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'monospace', marginBottom: '32px' }}>/{activeLocale}{page.path === '/' ? '' : page.path}</p>

              <div style={{ marginBottom: '32px' }}>
                <ShareImageField
                  label="Share image (all languages)"
                  image={pageSeo?.image ?? ''}
                  pendingFile={pendingFiles[page.path] ?? null}
                  previewFile={uploadedFiles[page.path] ?? null}
                  onSelect={(f) => stageFile(page.path, f)}
                  onRemove={() => removeImage(page.path)}
                  disabled={isSaving}
                  fallbackText={page.path === '/about' ? 'the portrait photo' : 'the site-wide default image'}
                />
              </div>

              {localeTabs((l) => { const s = pageSeo?.locales?.[l]; return !!(s?.title || s?.description || s?.noindex || s?.imageAlt); })}

              <div style={{ marginBottom: '24px' }}>
                <AltTextField
                  label={`Share image alt text (${LOCALE_LABELS[activeLocale]})`}
                  value={localeSeo.imageAlt ?? ''}
                  onChange={(value) => updatePageLocale(page.path, { imageAlt: value })}
                  fallback={pageSeo?.image || page.path === '/about' ? SITE_NAME : config.site.defaultImageAlt?.[activeLocale] || SITE_NAME}
                  disabled={isSaving}
                />
              </div>

              <SeoFields
                values={{ metaTitle: localeSeo.title ?? '', metaDescription: localeSeo.description ?? '', noindex: !!localeSeo.noindex }}
                onChange={(patch) => updatePageLocale(page.path, patch)}
                fallbackTitle={page.defaults[activeLocale]?.title ?? ''}
                fallbackDescription={page.defaults[activeLocale]?.description || defaultDescriptionFor(activeLocale)}
                titleSuffix={suffixFor(activeLocale)}
                absoluteTitle={page.path === '/'}
                previewUrl={`versuslaw.am › ${activeLocale}${page.path === '/' ? '' : page.path.split('/').join(' › ')}`}
                languageLabel={LOCALE_LABELS[activeLocale]}
              />
            </>
          ) : null}

          {!isLoading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '24px', flexWrap: 'wrap', marginTop: '40px', paddingTop: '24px', borderTop: '1px solid var(--border)' }}>
              <button type="button" className="primary-btn" disabled={isSaving || !isDirty} onClick={handleSave}>
                Save SEO settings
              </button>
              {status ? <span style={{ fontWeight: 'bold', color: status.includes('❌') ? '#ff4444' : 'var(--accent)', fontSize: '14px' }}>{status}</span>
                : isDirty ? <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Unsaved changes (all pages are saved together)</span> : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
