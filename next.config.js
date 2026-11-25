const createNextIntlPlugin = require('next-intl/plugin');
const withMDX = require('@next/mdx')({
  extension: /\.mdx?$/,
  options: {
    remarkPlugins: [],
    rehypePlugins: [],
  },
});

const withNextIntl = createNextIntlPlugin();

/** @type {import('next').NextConfig} */
const nextConfig = {
  pageExtensions: ['ts', 'tsx', 'md', 'mdx'],
  // Pin the workspace root to this folder. Without it Next picks up the parent
  // versus-next/package-lock.json and watches the old sibling project too.
  turbopack: {
    root: __dirname,
  },
  experimental: {
    // Turbopack's on-disk dev cache panics ("CPU doesn't support the bmi2
    // instructions") under x64 Node on Apple Silicon (Rosetta), which breaks
    // HMR and causes reload loops. Harmless to disable on native Node too.
    turbopackFileSystemCacheForDev: false,
  },
  images: {
    qualities: [75, 100],
  },
};

module.exports = withNextIntl(withMDX(nextConfig));
