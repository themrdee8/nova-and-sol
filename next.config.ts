import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
};

module.exports = {
  images: {
    remotePatterns: [
      new URL(
        "https://bopazqvhcdgycpxmlbei.supabase.co/storage/v1/object/public/images/**"
      ),
      new URL(
        "https://bopazqvhcdgycpxmlbei.supabase.co/storage/v1/object/public/sol/**"
      ),
      new URL(
        "https://bopazqvhcdgycpxmlbei.supabase.co/storage/v1/object/public/perfect/**"
      ),
      new URL(
        "https://bopazqvhcdgycpxmlbei.supabase.co/storage/v1/object/public/charms/**"
      ),
    ],
  },
  allowedDevOrigins: ['outnumber-outmost-serotonin.ngrok-free.dev'],
};

export default nextConfig;
