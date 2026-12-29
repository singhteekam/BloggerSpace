"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/** The editor is a large script, so it is only fetched by the pages where people write. */
export const TipTapEditor = dynamic(() => import("./rich-editor"), { ssr: false, loading: () => <Skeleton className="h-96 w-full rounded-xl" /> });
