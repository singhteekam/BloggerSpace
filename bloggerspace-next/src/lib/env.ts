// Checked by hand on purpose. This file is part of every page, and a validation library here
// added about 60 KB of script to each first visit.

const isUrl = (v: string | undefined): v is string => {
  try {
    return Boolean(v && new URL(v));
  } catch {
    return false;
  }
};

const SITE_ENVS = ["development", "staging", "production"] as const;

const backend = process.env.NEXT_PUBLIC_BACKEND_URL;
const frontend = process.env.NEXT_PUBLIC_FRONTEND_URL;
const siteEnv = (process.env.NEXT_PUBLIC_SITE_ENV ?? "development") as (typeof SITE_ENVS)[number];

const invalid = [
  !isUrl(backend) && "NEXT_PUBLIC_BACKEND_URL",
  !isUrl(frontend) && "NEXT_PUBLIC_FRONTEND_URL",
  !SITE_ENVS.includes(siteEnv) && "NEXT_PUBLIC_SITE_ENV",
].filter(Boolean);

if (invalid.length) {
  console.error("Invalid env vars:", invalid.join(", "));
  throw new Error("Invalid environment variables. See errors above.");
}

export const env = {
  NEXT_PUBLIC_BACKEND_URL: backend as string,
  NEXT_PUBLIC_FRONTEND_URL: frontend as string,
  NEXT_PUBLIC_SITE_ENV: siteEnv,
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
};
