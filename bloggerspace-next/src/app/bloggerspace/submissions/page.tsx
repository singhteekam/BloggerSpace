import type { Metadata } from "next";
import { Suspense } from "react";
import { MySubmissions } from "./my-submissions";

export const metadata: Metadata = { title: "My submissions", robots: { index: false, follow: false } };

export default function Page() {
  return <Suspense><MySubmissions /></Suspense>;
}
