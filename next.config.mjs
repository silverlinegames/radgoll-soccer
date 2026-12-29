/** @type {import('next').NextConfig} */
const isPages = process.env.GITHUB_PAGES === 'true';
const basePath = isPages ? '/radgoll-soccer' : '';

const nextConfig = {
  reactStrictMode: false,
  transpilePackages: ['three'],
  images: { unoptimized: true },
  ...(isPages
    ? {
        output: 'export',
        basePath,
        assetPrefix: `${basePath}/`,
      }
    : {}),
};

export default nextConfig;
