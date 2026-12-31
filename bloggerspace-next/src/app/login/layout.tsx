import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { siteConfig } from "@/lib/constants/site";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "Sign In",
    description:
      `Sign in to your ${siteConfig.fullName} account to write, save, and engage with the community of reviewed blogs.`,
    path: "/login",
  }),
  robots: { index: false, follow: true }, // a form, nothing to read
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
