import type { NextConfig } from 'next';

const isStaticExport = process.env.STATIC_EXPORT === 'true';
const rawBasePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').trim();
const basePath =
  rawBasePath && rawBasePath !== '/'
    ? `/${rawBasePath.replace(/^\/+|\/+$/g, '')}`
    : '';

const nextConfig: NextConfig = {
  ...(isStaticExport
    ? {
        output: 'export',
        ...(basePath ? { basePath, assetPrefix: basePath } : {}),
        images: { unoptimized: true },
        trailingSlash: true,
      }
    : {}),
  serverExternalPackages: ['pg'],
  devIndicators: false,
};

export default nextConfig;
