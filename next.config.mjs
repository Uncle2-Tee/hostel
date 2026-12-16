/** @type {import('next').NextConfig} */
const supabaseUrl = process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL) : null;
const supabaseStorageBucket = process.env.SUPABASE_STORAGE_BUCKET || "room-images";

const nextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      ...(supabaseUrl
        ? [{
            protocol: supabaseUrl.protocol.replace(":", ""),
            hostname: supabaseUrl.hostname,
            port: supabaseUrl.port,
            pathname: `/storage/v1/object/public/${supabaseStorageBucket}/**`,
            search: "",
          }]
        : []),
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
