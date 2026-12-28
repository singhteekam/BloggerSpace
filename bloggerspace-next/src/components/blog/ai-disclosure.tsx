import Link from "@/components/ui/link";
import { Sparkles } from "lucide-react";
import type { ContentOrigin } from "@/types/blog";

const TEXT: Record<ContentOrigin, string> = {
  AI_GENERATED: "This article was drafted with an AI tool and approved by an editor before it was published.",
  AI_ASSISTED: "AI tools assisted in preparing this article.",
};

/** Shown at the end of the article, only when AI use was recorded for it. */
export function AiDisclosure({ origin }: { origin?: ContentOrigin }) {
  if (!origin || !TEXT[origin]) return null;
  return (
    <p className="mt-10 flex items-start gap-2 text-sm text-muted-foreground">
      <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>
        {TEXT[origin]}{" "}
        <Link href="/guidelines#ai-policy" className="underline underline-offset-4 hover:text-foreground">
          Our AI policy
        </Link>
      </span>
    </p>
  );
}
