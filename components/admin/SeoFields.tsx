'use client';
import { useEffect, useState } from 'react';

/** Google truncates around these lengths (pixel-based in reality; characters are a good proxy). */
export const TITLE_LIMIT = 60;
export const DESCRIPTION_LIMIT = 160;

const labelStyle: React.CSSProperties = { display: 'block', marginBottom: '8px', fontWeight: 'bold', fontSize: '13px' };
const hintStyle: React.CSSProperties = { color: 'var(--text-muted)', fontSize: '12px', marginTop: '6px', lineHeight: 1.4 };

function Counter({ length, limit }: { length: number; limit: number }) {
  const over = length > limit;
  return (
    <span style={{ fontSize: '11px', fontWeight: 'bold', color: over ? '#d48806' : 'var(--text-muted)' }}>
      {length}/{limit}{over ? ' — may be cut off' : ''}
    </span>
  );
}

export type SeoFieldValues = { metaTitle: string; metaDescription: string; noindex: boolean };

type Props = {
  values: SeoFieldValues;
  onChange: (patch: Partial<SeoFieldValues>) => void;
  /** What is used when a field is left empty. */
  fallbackTitle: string;
  fallbackDescription: string;
  /** Appended to the title in search results (" · Versus Law Firm"); omitted when absoluteTitle. */
  titleSuffix: string;
  absoluteTitle?: boolean;
  /** Breadcrumb shown in the preview, e.g. "versuslaw.am › en › cases › slug". */
  previewUrl: string;
  languageLabel: string;
};

/** Meta title / description / noindex inputs, with length counters, fallbacks, and a search-result preview. */
export function SeoFields({ values, onChange, fallbackTitle, fallbackDescription, titleSuffix, absoluteTitle, previewUrl, languageLabel }: Props) {
  const effectiveTitle = values.metaTitle.trim() || fallbackTitle;
  const fullTitle = absoluteTitle || !effectiveTitle ? effectiveTitle : `${effectiveTitle} · ${titleSuffix}`;
  const effectiveDescription = values.metaDescription.trim() || fallbackDescription;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <label style={labelStyle}>Meta Title ({languageLabel})</label>
          <Counter length={fullTitle.length} limit={TITLE_LIMIT} />
        </div>
        <input
          type="text" value={values.metaTitle} onChange={(e) => onChange({ metaTitle: e.target.value })}
          className="intake-input" style={{ marginBottom: 0 }}
          placeholder={fallbackTitle || 'Page title shown in search results'}
        />
        <p style={hintStyle}>
          {values.metaTitle.trim()
            ? absoluteTitle ? 'Used exactly as written.' : `Shown as “${fullTitle}”.`
            : <>Not set — using default: <em>{fallbackTitle || '(none)'}</em></>}
        </p>
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <label style={labelStyle}>Meta Description ({languageLabel})</label>
          <Counter length={effectiveDescription.length} limit={DESCRIPTION_LIMIT} />
        </div>
        <textarea
          value={values.metaDescription} onChange={(e) => onChange({ metaDescription: e.target.value })}
          className="intake-input" rows={3} style={{ marginBottom: 0, resize: 'vertical' }}
          placeholder={fallbackDescription || 'One or two sentences summarising the page'}
        />
        {!values.metaDescription.trim() ? (
          <p style={hintStyle}>Not set — using default: <em>{fallbackDescription || '(none)'}</em></p>
        ) : null}
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px', cursor: 'pointer' }}>
        <input type="checkbox" checked={values.noindex} onChange={(e) => onChange({ noindex: e.target.checked })} />
        <span>
          <strong>Hide from search engines</strong> ({languageLabel}) — adds <code>noindex</code> and removes it from the sitemap.
        </span>
      </label>

      <SearchPreview title={fullTitle} description={effectiveDescription} url={previewUrl} hidden={values.noindex} />
    </div>
  );
}

function SearchPreview({ title, description, url, hidden }: { title: string; description: string; url: string; hidden: boolean }) {
  const shortTitle = title.length > TITLE_LIMIT ? `${title.slice(0, TITLE_LIMIT - 1).trim()}…` : title;
  const shortDescription = description.length > DESCRIPTION_LIMIT ? `${description.slice(0, DESCRIPTION_LIMIT - 1).trim()}…` : description;
  return (
    <div>
      <div style={labelStyle}>Search result preview</div>
      <div style={{ background: '#fff', color: '#202124', borderRadius: 'var(--radius-sm)', padding: '16px 18px', fontFamily: 'Arial, sans-serif', border: '1px solid var(--border)', opacity: hidden ? 0.45 : 1 }}>
        <div style={{ fontSize: '12px', color: '#4d5156', marginBottom: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{url}</div>
        <div style={{ fontSize: '20px', color: '#1a0dab', lineHeight: 1.3, marginBottom: '4px' }}>{shortTitle || '(no title)'}</div>
        <div style={{ fontSize: '14px', color: '#4d5156', lineHeight: 1.58 }}>{shortDescription || '(no description)'}</div>
      </div>
      {hidden ? <p style={hintStyle}>Hidden — this language won’t appear in search results.</p> : null}
    </div>
  );
}

type ImageProps = {
  label: string;
  /** Saved image URL ('' when none). */
  image: string;
  pendingFile: File | null;
  /** A file uploaded earlier this session; previewed locally because the new URL isn't live until redeploy. */
  previewFile?: File | null;
  onSelect: (file: File) => void;
  onRemove: () => void;
  disabled?: boolean;
  /** What is used when no image is set. */
  fallbackText: string;
};

/** Share image picker: stages a file locally; the parent uploads it as part of its save. */
export function ShareImageField({ label, image, pendingFile, previewFile, onSelect, onRemove, disabled, fallbackText }: ImageProps) {
  const [preview, setPreview] = useState('');
  const fileForPreview = pendingFile ?? (image ? previewFile : null) ?? null;
  useEffect(() => {
    if (!fileForPreview) { setPreview(''); return; }
    const url = URL.createObjectURL(fileForPreview);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [fileForPreview]);

  const shown = preview || image;
  return (
    <div>
      <label style={labelStyle}>{label}</label>
      {shown ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '12px' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shown} alt="" style={{ width: '120px', height: '63px', objectFit: 'cover', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)' }} />
          <button type="button" onClick={onRemove} style={{ background: 'none', border: 'none', color: '#ff4444', fontSize: '12px', cursor: 'pointer', fontWeight: 'bold' }}>
            Remove image
          </button>
        </div>
      ) : null}
      <input
        type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={disabled}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onSelect(f); }}
        className="intake-input" style={{ marginBottom: 0 }}
      />
      <p style={hintStyle}>
        {pendingFile ? 'Selected — will upload when you save.' : shown ? 'Shown when the page is shared on social media and messengers. 1200×630 works best; under 1MB.' : `Not set — using ${fallbackText}. 1200×630 works best; under 1MB.`}
      </p>
    </div>
  );
}

export const ALT_LIMIT = 125;

type AltProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** What screen readers / social cards get when this is left empty. */
  fallback: string;
  disabled?: boolean;
};

/** Per-language alt text for an image, with a length hint and the fallback that applies when empty. */
export function AltTextField({ label, value, onChange, fallback, disabled }: AltProps) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <label style={labelStyle}>{label}</label>
        <Counter length={value.trim().length} limit={ALT_LIMIT} />
      </div>
      <input
        type="text" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}
        className="intake-input" style={{ marginBottom: 0 }}
        placeholder="Describe what the image shows"
      />
      <p style={hintStyle}>
        {value.trim()
          ? 'Read by screen readers and search engines. Describe the image, not the page.'
          : <>Not set — using: <em>{fallback || '(none)'}</em></>}
      </p>
    </div>
  );
}
