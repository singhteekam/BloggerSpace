"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { Eye, Pencil, Clock } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { communityApi } from "@/lib/api/community";
import { CategoryCombobox } from "@/components/blog/category-combobox";
import { TipTapEditor } from "@/components/editor/tiptap-editor";
import { DraftRecovery } from "@/components/editor/draft-recovery";
import { useDraftGuard } from "@/hooks/use-draft-guard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";

export default function NewCommunityPostPage() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const [topic, setTopic] = useState("");
  const [category, setCategory] = useState("");
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [otherCategory, setOtherCategory] = useState("");

  const written = useMemo(() => ({ topic, category, otherCategory, content }), [topic, category, otherCategory, content]);
  const guard = useDraftGuard({
    userId: user?._id, scope: "post:new", value: written, ready: Boolean(user),
    onRestore: (v) => { setTopic(v.topic); setCategory(v.category); setOtherCategory(v.otherCategory); setContent(v.content); },
  });

  useEffect(() => {
    if (!isLoading && !user) router.replace("/login");
  }, [user, isLoading, router]);

  if (isLoading || !user) return null;

  const submitPost = async () => {
    const plainText = content.replace(/<[^>]+>/g, "").trim();
    const effectiveCategory = category === "Other" ? otherCategory.trim() : category;
    if (!topic.trim() || !effectiveCategory || !plainText) {
      toast.error("Please fill in all required fields.");
      return;
    }
    setSubmitting(true);
    try {
      await communityApi.createPost(user._id, {
        communityPostTopic: topic.trim(),
        communityPostCategory: effectiveCategory,
        communityPostContent: content.trim(),
      });
      guard.saved(written);
      toast.success("Received. An admin reads it before others can see it.");
      router.push("/bloggerspace/submissions");
    } catch (err) {
      toast.error(
        isAxiosError(err)
          ? (err.response?.data?.message ?? "Failed to create post.")
          : "Error.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const authorName = user.fullName ?? user.userName ?? user.email;
  const effectiveCategoryDisplay = category === "Other" && otherCategory.trim() ? otherCategory.trim() : category;
  const previewReady =
    topic.trim() && effectiveCategoryDisplay && content.replace(/<[^>]+>/g, "").trim();


  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <DraftRecovery guard={guard} />
      <div className="mb-8 flex items-center justify-between gap-4">
        <h1 className="font-serif text-2xl font-semibold tracking-tight">
          Start a discussion
        </h1>

        {/* Edit / Preview toggle */}
        <div className="flex gap-1 rounded-full border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => setMode("edit")}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
              mode === "edit"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Pencil className="size-3.5" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              if (!previewReady) {
                toast.error(
                  "Fill in the title, category, and description first.",
                );
                return;
              }
              setMode("preview");
            }}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
              mode === "preview"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Eye className="size-3.5" />
            Preview
          </button>
        </div>
      </div>

      <p className="mb-6 text-sm text-muted-foreground">An admin reads every discussion before others can see it. You find the decision under <Link href="/bloggerspace/submissions" className="text-primary underline underline-offset-4">My submissions</Link>.</p>

      {/* ── Preview mode ─────────────────────────────────────── */}
      {mode === "preview" && (
        <div className="space-y-6 rounded-xl border border-border bg-card p-6">
          <div>
            {effectiveCategoryDisplay && (
              <div className="mb-3">
                <Badge variant="secondary">{effectiveCategoryDisplay}</Badge>
              </div>
            )}
            <h2 className="font-serif text-2xl font-semibold leading-snug tracking-tight">
              {topic || "Untitled"}
            </h2>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span>
                By{" "}
                <span className="font-medium text-foreground">{authorName}</span>
              </span>
              <span className="flex items-center gap-1">
                <Clock className="size-3.5" />
                Just now
              </span>
            </div>
          </div>

          <Separator />

          <article
            className="prose prose-sm max-w-none dark:prose-invert"
            dangerouslySetInnerHTML={{ __html: content }}
          />

          <Separator />

          <div className="flex gap-3 pt-1">
            <Button onClick={submitPost} disabled={submitting}>
              {submitting ? "Sending…" : "Send for review"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setMode("edit")}
              disabled={submitting}
            >
              Back to edit
            </Button>
          </div>
        </div>
      )}

      {/* ── Edit mode ────────────────────────────────────────── */}
      {mode === "edit" && (
        <form onSubmit={(e) => { e.preventDefault(); submitPost(); }} className="space-y-6">
          {/* Title */}
          <div className="space-y-1.5">
            <Label htmlFor="topic">Title *</Label>
            <Input
              id="topic"
              placeholder="What's your question or topic?"
              value={topic}
              onChange={(e) => {
                setTopic(e.target.value);
              }}
              required
              autoFocus
            />
          </div>

            <div className="space-y-1.5">
              <Label>Category *</Label>
              <CategoryCombobox value={category} onChange={setCategory} />
              {category === "Other" && (
                <div className="mt-2 space-y-1">
                  <Input
                    placeholder="Specify your category…"
                    value={otherCategory}
                    onChange={(e) => setOtherCategory(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">Required when "Other" is selected.</p>
                </div>
              )}
            </div>

          {/* Rich content editor */}
          <div className="space-y-1.5">
            <Label>Description *</Label>
            <TipTapEditor
              content={content}
              onChange={setContent}
              placeholder="Describe your question, issue, or idea in detail…"
              minHeight="300px"
              simple
              title={topic}
              onTitleChange={setTopic}
              guard={guard}
            />
          </div>

          <div className="flex gap-3">
            <Button type="submit" disabled={submitting}>
              {submitting ? "Sending…" : "Send for review"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => router.back()}
              disabled={submitting}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </main>
  );
}
