import Link from "next/link";
import { Sparkles } from "lucide-react";
import type { ContentOrigin } from "@/types/blog";

const TEXT: Record<ContentOrigin, string> = {
  AI_GENERATED: "This article was drafted with an AI tool and approved by an editor before it was published.",
  AI_ASSISTED: "The author used an AI tool while writing this article.",
};

/** Shown only when AI use was recorded for the article. */
export function AiDisclosure({ origin }: { origin?: ContentOrigin }) {
  if (!origin || !TEXT[origin]) return null;
  return (
    <p className="mt-4 flex items-start gap-2 text-sm text-muted-foreground">
      <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      <span>
        {TEXT[origin]}{" "}
        <Link href="/guidelines#ai-policy" className="text-primary underline-offset-4 hover:underline">
          Our AI policy
        </Link>
      </span>
    </p>
  );
}
