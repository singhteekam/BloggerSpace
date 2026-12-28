import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "Create Account",
    description:
      "Join BloggerSpace by Teekam Singh — write articles, get feedback from a reviewer before publishing, and build your readership. Free to sign up.",
    path: "/signup",
  }),
  robots: { index: false, follow: true }, // a form, nothing to read
};

export default function SignupLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
