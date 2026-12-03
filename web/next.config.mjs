/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export', // a plain static site: the API server serves it at /web
  basePath: '/web',
  trailingSlash: true,
  images: { unoptimized: true },
};
export default nextConfig;
