import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { siteConfig } from "@/lib/constants/site";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "Create Account",
    description:
      `Join ${siteConfig.fullName} — write blogs, get feedback from a reviewer before publishing, and build your readership. Free to sign up.`,
    path: "/signup",
  }),
  robots: { index: false, follow: true }, // a form, nothing to read
};

export default function SignupLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
