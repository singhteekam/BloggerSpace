"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import {
  ArrowLeft, Loader2, Save, Globe,
} from "lucide-react";
import Link from "@/components/ui/link";
import { useRequireAdmin } from "@/hooks/use-require-admin";
import { useDraftGuard } from "@/hooks/use-draft-guard";
import { adminApi } from "@/lib/api/admin";
import { blogWriteApi } from "@/lib/api/blog-write";
import { CoverPicker } from "@/components/editor/cover-picker";
import { TipTapEditor } from "@/components/editor/tiptap-editor";
import { DraftRecovery } from "@/components/editor/draft-recovery";
import { SlugAvailability } from "@/components/blog/title-availability";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CategoryCombobox } from "@/components/blog/category-combobox";
import { TagsInput } from "@/components/blog/tags-input";
import { AiDraftMenu } from "@/components/admin/ai-draft-menu";
import { AiApprovalFields, isApprovalNoteReady } from "@/components/admin/ai-approval-fields";

function toSlug(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-").replace(/-+/g, "-");
}

export default function AdminWriteBlogPage() {
  const { user, isLoading: authLoading } = useRequireAdmin();
  if (authLoading) return null;
  if (!user) return null;
  return <WriteBlogEditor adminId={user._id} adminName={user.fullName || user.email || "Admin"} />;
}

function WriteBlogEditor({ adminId, adminName }: { adminId: string; adminName: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState("");
  const [otherCategory, setOtherCategory] = useState("");
  const [cover, setCover] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  // Declared here or already stored on the article (then it stays recorded).
  const [aiUsed, setAiUsed] = useState(false);
  const [approvalNote, setApprovalNote] = useState("");
  const [draftId, setDraftId] = useState<string | undefined>();

  const written = useMemo(() => ({ title, slug, category, otherCategory, tags, cover, content, aiUsed, draftId }), [title, slug, category, otherCategory, tags, cover, content, aiUsed, draftId]);
  // The id of the stored draft goes with the copy, so a restored text is saved to the same draft.
  const guard = useDraftGuard({
    userId: adminId, scope: "admin:new", value: written, ready: true,
    onRestore: (v) => { setTitle(v.title); setSlug(v.slug); setCategory(v.category); setOtherCategory(v.otherCategory); setTags(v.tags); setCover(v.cover ?? ""); setContent(v.content); setAiUsed(v.aiUsed); setDraftId(v.draftId); },
  });

  const generateWithAI = async () => {
    if (!title.trim() || title.trim().length < 3) {
      toast.error("Enter a title (at least 3 characters) before generating.");
      return;
    }
    setIsGenerating(true);
    try {
      const res = await blogWriteApi.generateAI(title.trim());
      setContent(res.data.html);
      setAiUsed(true);
      toast.success("AI content generated! Review before publishing.");
    } catch {
      toast.error("AI generation failed. Try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  const effectiveCategory = () => category === "Other" ? otherCategory.trim() : category;

  const payload = () => ({
    title: title.trim(),
    slug: slug || toSlug(title.trim()),
    content,
    category: effectiveCategory(),
    tags, cover,
    aiAssisted: aiUsed || undefined,
  });

  const handleSaveDraft = async () => {
    if (!title.trim()) { toast.error("Title is required."); return; }
    if (saving) return;
    const sent = written;
    setSaving(true);
    try {
      const res = await adminApi.saveAdminBlogAsDraft(adminId, { id: draftId, ...payload() });
      setDraftId(res.data._id);
      guard.saved({ ...sent, draftId: res.data._id });
      toast.success("Saved as draft.");
    } catch (err) {
      toast.error(isAxiosError(err) ? (err.response?.data?.message ?? "Save failed.") : "Error.");
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    const plain = content.replace(/<[^>]+>/g, "").trim();
    if (!title.trim() || !category || !plain) {
      toast.error("Title, category and content are required.");
      return;
    }
    if (category === "Other" && !otherCategory.trim()) {
      toast.error("Please specify your custom category.");
      return;
    }
    if (aiUsed && !isApprovalNoteReady(approvalNote)) {
      toast.error("Write what you checked before publishing AI-assisted content.");
      return;
    }
    setPublishing(true);
    try {
      if (draftId) {
        await adminApi.publishAdminBlogEdit(draftId, adminId, { ...payload(), approvalNote });
      } else {
        await adminApi.createAdminBlog(adminId, { ...payload(), approvalNote });
      }
      guard.saved(written);
      toast.success("Blog published!");
      router.push("/admin/manage/adminblogs");
    } catch (err) {
      toast.error(isAxiosError(err) ? (err.response?.data?.message ?? "Publish failed.") : "Error.");
    } finally {
      setPublishing(false);
    }
  };

  return (
    <>
      <DraftRecovery guard={guard} />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex items-center gap-3 flex-wrap">
          <Button asChild variant="ghost" size="sm" className="-ml-2">
            <Link href="/admin/manage/adminblogs"><ArrowLeft className="size-4" /></Link>
          </Button>
          <h1 className="font-serif text-xl font-semibold">Write new blog</h1>
          <span className="text-sm text-muted-foreground">
            Author: <span className="font-medium text-foreground">{adminName}</span>
          </span>
        </div>

        <div className="space-y-5">
          {/* Title */}
          <div className="space-y-1.5">
            <Label htmlFor="title">Title *</Label>
            <Input
              id="title"
              placeholder="Blog title"
              value={title}
              onChange={(e) => { setTitle(e.target.value); setSlug(toSlug(e.target.value.trim())); }}
              autoFocus
            />
            <div className="flex justify-end">
              <SlugAvailability slug={slug} />
            </div>
          </div>

          {/* Slug */}
          <div className="space-y-1.5">
            <Label htmlFor="slug">Slug</Label>
            <Input id="slug" placeholder="auto-generated-from-title" value={slug} onChange={(e) => setSlug(e.target.value)} />
          </div>

          {/* Category + Tags */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="category">Category *</Label>
              <CategoryCombobox id="category" value={category} onChange={setCategory} />
              {category === "Other" && (
                <div className="space-y-1">
                  <Input
                    placeholder="Specify your category…"
                    value={otherCategory}
                    onChange={(e) => setOtherCategory(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">Required when you choose Other.</p>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tagInput">
                Tags <span className="text-xs font-normal text-muted-foreground">(optional)</span>
              </Label>
              <TagsInput tags={tags} setTags={setTags} />
            </div>
          </div>

          <CoverPicker blog={{ slug: slug || "new", title, category: category === "Other" ? otherCategory : category, cover }}
            content={content} change={setCover} />

          {/* Content */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>Content *</Label>
              <AiDraftMenu busy={isGenerating} disabled={!title.trim() || title.trim().length < 3} onDraft={generateWithAI} />
            </div>
            <TipTapEditor
              cover={cover} slug={slug}
              content={content} onChange={setContent} placeholder="Write your blog…" minHeight="400px"
              title={title} onTitleChange={(t) => { setTitle(t); setSlug(toSlug(t.trim())); }} category={category === "Other" ? otherCategory : category} author={adminName}
              onSave={handleSaveDraft} saving={saving} guard={guard}
            />
          </div>

          <AiApprovalFields
            aiUsed={aiUsed}
            onAiUsedChange={setAiUsed}
            recorded={false}
            note={approvalNote}
            onNoteChange={setApprovalNote}
          />

          {/* Actions */}
          <div className="flex flex-wrap gap-3 pt-2 border-t border-border">
            <Button variant="outline" size="sm" className="gap-1.5" disabled={saving} onClick={handleSaveDraft}>
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}Save as Draft
            </Button>
            <Button size="sm" className="gap-1.5" disabled={publishing} onClick={handlePublish}>
              {publishing ? <Loader2 className="size-3.5 animate-spin" /> : <Globe className="size-3.5" />}Publish
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/admin/manage/adminblogs">Cancel</Link>
            </Button>
          </div>
        </div>
      </main>
    </>
  );
}
