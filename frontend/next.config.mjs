/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  reactStrictMode: true,
  async redirects() {
    return [
      {
        source: "/leads",
        destination: "/lead-list",
        permanent: false,
      },
      {
        source: "/leads/sources",
        destination: "/lead-list/sources",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
