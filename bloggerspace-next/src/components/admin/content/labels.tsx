import { Badge, type BadgeProps } from "@/components/ui/badge";
import type { ArticleRow, Classification, StatusGroup } from "@/lib/api/content";

type Variant = NonNullable<BadgeProps["variant"]>;

export const CLASSIFICATIONS: Record<Classification, { label: string; help: string; variant: Variant }> = {
  KEEP: { label: "Keep", help: "Original, accurate and useful", variant: "success" },
  IMPROVE: { label: "Improve", help: "Good topic, needs editing", variant: "default" },
  MERGE: { label: "Merge", help: "Overlaps another blog", variant: "warning" },
  HOLD: { label: "Hold", help: "Weak, off-topic or incomplete", variant: "destructive" },
  REVIEW: { label: "Review", help: "Someone has to read it", variant: "secondary" },
};

export const STATUSES: Record<StatusGroup, { label: string; variant: Variant }> = {
  PUBLISHED: { label: "Published", variant: "success" },
  ARCHIVED: { label: "Archived", variant: "secondary" },
  DRAFT: { label: "Draft", variant: "default" },
  IN_REVIEW: { label: "In review", variant: "warning" },
  DISCARDED: { label: "Discarded", variant: "destructive" },
};

export const ISSUES: Record<string, string> = {
  EMPTY: "Empty", THIN: "Very short", RAW_MARKDOWN: "Raw Markdown", PLACEHOLDER: "Placeholder text", CHAT_LEFTOVER: "AI chat text",
  SCRIPT: "Script tag", REPEATED_TEXT: "Repeated text", GENERIC_INTRO: "Generic introduction", GENERIC_ENDING: "Generic ending",
  CODE_SYNTAX: "Code error", CODE_ONE_LINE: "Code on one line", HIDDEN_CODE: "Hidden code", MISSING_EXPLANATION: "Little explanation",
  OUTDATED: "Possibly outdated", PERSONAL_CLAIM: "Personal claim", UNSOURCED_NUMBER: "Number without source", BAD_LINK: "Bad link",
  BROKEN_LINKS: "Link to hidden blog", OFF_TOPIC: "Older subject rule", AUTO_PUBLISHED: "Published automatically",
};
export const issueLabel = (code: string) => ISSUES[code] ?? code;

export const FLAGS: Record<string, string> = {
  duplicate: "Shares text with another", similar: "Same topic as another", issues: "Has issues", unread: "Not decided by a person", draft: "Has a draft",
  approved: "Editorially approved", improved: "Improved", ai: "AI use recorded", unanalysed: "Not analysed", read: "Draft read by me", scheduled: "Scheduled",
  excluded: "Left out of the campaign", priority: "High priority", overlap: "Duplicates and merge candidates", reassess: "Held back only for its subject",
};

export const SOURCE_LABEL: Record<string, string> = {
  RULE: "Suggested by rules", ASSISTANT: "Read by an AI assistant", ADMIN: "Decided by an admin",
};

export function ClassificationBadge({ value }: { value: Classification }) {
  const c = CLASSIFICATIONS[value];
  return <Badge variant={c.variant} title={c.help}>{c.label}</Badge>;
}
export function StatusBadge({ value }: { value: StatusGroup }) {
  return <Badge variant={STATUSES[value].variant}>{STATUSES[value].label}</Badge>;
}

/** "72" when everything is judged, otherwise "5 of 5 · 95 open" so a part score never reads as a bad one. */
export function ScoreText({ row }: { row: Pick<ArticleRow, "score" | "scorePoints" | "scoreAssessed"> }) {
  if (row.score !== null) return <span className="font-semibold tabular-nums">{row.score}</span>;
  if (!row.scoreAssessed) return <span className="text-muted-foreground">Not scored</span>;
  return (
    <span className="tabular-nums text-muted-foreground" title={`${row.scoreAssessed} of 100 points have been judged so far`}>
      {row.scorePoints}/{row.scoreAssessed} <span className="block text-[11px]">needs review</span>
    </span>
  );
}

export const selectClass =
  "h-9 min-w-0 rounded-full border border-border bg-card px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
