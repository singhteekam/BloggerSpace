"use client";

import { useState, useEffect, useCallback, use } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import {
  ArrowLeft, Loader2, Save, Globe, FileMinus, Cloud, CloudOff,
  Sparkles, Eye, HardDrive, AlertTriangle,
} from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { useRequireAdmin } from "@/hooks/use-require-admin";
import { useAutoSave } from "@/hooks/use-autosave";
import { adminApi, type AdminBlogDetail } from "@/lib/api/admin";
import { blogWriteApi } from "@/lib/api/blog-write";
import { TipTapEditor } from "@/components/editor/tiptap-editor";
import { SlugAvailability } from "@/components/blog/title-availability";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { CategoryCombobox } from "@/components/blog/category-combobox";
import { TagsInput } from "@/components/blog/tags-input";
import { AiApprovalFields, isApprovalNoteReady } from "@/components/admin/ai-approval-fields";
import { BLOG_CATEGORIES } from "@/lib/utils/blogCategories";

function toSlug(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-").replace(/-+/g, "-");
}

export default function AdminEditBlogPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: blogId } = use(params);
  const { user, isLoading: authLoading } = useRequireAdmin();
  if (authLoading) return <EditorSkeleton />;
  if (!user) return null;
  return <EditBlogEditor blogId={blogId} adminId={user._id} />;
}

function EditBlogEditor({ blogId, adminId }: { blogId: string; adminId: string }) {
  const router = useRouter();
  const [blog, setBlog] = useState<AdminBlogDetail | null>(null);
  const [loadingBlog, setLoadingBlog] = useState(true);

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState("");
  const [otherCategory, setOtherCategory] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [content, setContent] = useState("");
  const [editorKey, setEditorKey] = useState(0);

  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  // Declared here or already stored on the article (then it stays recorded).
  const [aiUsed, setAiUsed] = useState(false);
  const [approvalNote, setApprovalNote] = useState("");
  const [discardOpen, setDiscardOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);

  useEffect(() => {
    adminApi.getAdminBlogForEdit(blogId, adminId)
      .then((res) => {
        const b = res.data;
        setBlog(b);
        setTitle(b.title ?? "");
        setSlug(b.slug ?? "");
        const storedCat = b.category ?? "";
        if ((BLOG_CATEGORIES as readonly string[]).includes(storedCat)) {
          setCategory(storedCat);
        } else {
          setCategory("Other");
          setOtherCategory(storedCat);
        }
        setTags(b.tags ?? []);
        setContent(b.content ?? "");
        setEditorKey((k) => k + 1);
      })
      .catch(() => toast.error("Failed to load blog."))
      .finally(() => setLoadingBlog(false));
  }, [blogId, adminId]);

  const contentBytes = new Blob([content]).size;
  const contentKb = (contentBytes / 1024).toFixed(1);
  const sizeWarning = contentBytes > 200 * 1024;

  const aiRecorded = !!blog?.contentOrigin;
  // Saving a live article as a draft would take it off the site, so that action
  // is only offered for unpublished ones. Archived articles are read-only.
  const isLive = blog?.status === "PUBLISHED" || blog?.status === "ADMIN_PUBLISHED";
  const isArchived = blog?.status === "ARCHIVED";

  const authorName = blog?.authorDetails?.fullName || blog?.authorDetails?.email || "Admin";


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
      setEditorKey((k) => k + 1);
      toast.success("AI content generated! Review before publishing.");
    } catch {
      toast.error("AI generation failed. Try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  const payload = () => ({
    title: title.trim(),
    slug: slug || toSlug(title.trim()),
    content,
    category: category === "Other" ? otherCategory.trim() : category,
    tags,
    aiAssisted: aiUsed || undefined,
  });

  const handleSaveDraft = async () => {
    if (!title.trim()) { toast.error("Title is required."); return; }
    setSaving(true);
    try {
      await adminApi.saveAdminBlogAsDraft(adminId, { id: blogId, ...payload() });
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
    if ((aiUsed || aiRecorded) && !isApprovalNoteReady(approvalNote)) {
      toast.error("Write what you checked before publishing AI-assisted content.");
      return;
    }
    setPublishing(true);
    try {
      await adminApi.publishAdminBlogEdit(blogId, adminId, { ...payload(), approvalNote });
      toast.success(isLive ? "Live article updated." : "Blog published!");
      router.push("/admin/manage/adminblogs");
    } catch (err) {
      toast.error(isAxiosError(err) ? (err.response?.data?.message ?? "Publish failed.") : "Error.");
    } finally {
      setPublishing(false);
    }
  };

  const handleDiscard = async () => {
    setDiscarding(true);
    try {
      await adminApi.discardAdminBlog(blogId, adminId);
      toast.success("Blog discarded.");
      router.push("/admin/manage/adminblogs");
    } catch (err) {
      toast.error(isAxiosError(err) ? (err.response?.data?.message ?? "Discard failed.") : "Error.");
    } finally {
      setDiscarding(false);
      setDiscardOpen(false);
    }
  };

  const autoSaveFn = useCallback(async () => {
    await adminApi.saveAdminBlogAsDraft(adminId, { id: blogId, ...payload() });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminId, blogId, title, slug, category, otherCategory, tags, content]);

  const { autoSaveStatus } = useAutoSave(autoSaveFn, [title, slug, category, tags, content], {
    canSave: !!title.trim() && !loadingBlog && !isLive && !isArchived,
  });

  if (loadingBlog) return <EditorSkeleton />;

  return (
    <>
      {/* Preview dialog */}
      <Dialog.Root open={showPreview} onOpenChange={setShowPreview}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-4xl max-h-[90vh] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-card p-8 shadow-xl">
            <Dialog.Title className="font-serif text-2xl font-semibold mb-1">{title || "Preview"}</Dialog.Title>
            <p className="text-xs text-muted-foreground mb-6">By {authorName} · Status: {blog?.status}</p>
            <div className="blog-prose" dangerouslySetInnerHTML={{ __html: content || "<p class='text-muted-foreground'>No content yet.</p>" }} />
            <Dialog.Close asChild>
              <Button variant="outline" size="sm" className="mt-8">Close preview</Button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Discard confirm */}
      <Dialog.Root open={discardOpen} onOpenChange={setDiscardOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 shadow-xl">
            <Dialog.Title className="font-serif text-lg font-semibold">Discard blog?</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-muted-foreground">
              This will move &ldquo;{title}&rdquo; to the discard list.
            </Dialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <Dialog.Close asChild><Button variant="outline" size="sm">Cancel</Button></Dialog.Close>
              <Button variant="destructive" size="sm" disabled={discarding} onClick={handleDiscard} className="gap-1.5">
                {discarding ? <Loader2 className="size-3.5 animate-spin" /> : <FileMinus className="size-3.5" />}Discard
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <main className="mx-auto max-w-3xl px-6 py-10">
        <div className="mb-6 flex items-center gap-3 flex-wrap">
          <Button asChild variant="ghost" size="sm" className="-ml-2">
            <Link href="/admin/manage/adminblogs"><ArrowLeft className="size-4" /></Link>
          </Button>
          <div className="flex-1 min-w-0">
            <h1 className="font-serif text-xl font-semibold truncate">{blog?.title ?? "Edit blog"}</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              By <span className="font-medium text-foreground">{authorName}</span>
              {blog?.status && <> · <Badge variant="outline" className="text-xs ml-1">{blog.status}</Badge></>}
            </p>
          </div>
          <AutoSaveIndicator status={autoSaveStatus} />
        </div>

        <div className="space-y-5">
          {/* Title */}
          <div className="space-y-1.5">
            <Label htmlFor="title">Title *</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => { setTitle(e.target.value); setSlug(toSlug(e.target.value.trim())); }}
            />
            <div className="flex justify-end">
              <SlugAvailability slug={slug} excludeId={blogId} />
            </div>
          </div>

          {/* Slug */}
          <div className="space-y-1.5">
            <Label htmlFor="slug">Slug</Label>
            <Input id="slug" value={slug} onChange={(e) => setSlug(e.target.value)} />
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
                  <p className="text-xs text-muted-foreground">Required when "Other" is selected.</p>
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

          {/* Content */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>Content *</Label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isGenerating || !title.trim() || title.trim().length < 3}
                onClick={generateWithAI}
                className="gap-1.5 text-xs h-7"
              >
                {isGenerating ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                {isGenerating ? "Generating…" : "Generate with AI"}
              </Button>
            </div>
            <TipTapEditor key={editorKey} content={content} onChange={setContent} placeholder="Write your blog…" minHeight="400px" />
            <div className="flex items-center justify-between pt-1">
              <div className={`flex items-center gap-1.5 text-xs ${sizeWarning ? "text-amber-500" : "text-muted-foreground"}`}>
                {sizeWarning ? <AlertTriangle className="size-3.5" /> : <HardDrive className="size-3.5" />}
                {contentKb} KB
                {sizeWarning && <span>— Large content. Link images by URL instead of uploading.</span>}
              </div>
              <Button type="button" size="sm" variant="ghost" onClick={() => setShowPreview(true)} className="gap-1.5 text-xs h-7">
                <Eye className="size-3.5" />Preview
              </Button>
            </div>
          </div>

          <AiApprovalFields
            aiUsed={aiUsed}
            onAiUsedChange={setAiUsed}
            recorded={aiRecorded}
            note={approvalNote}
            onNoteChange={setApprovalNote}
          />

          {isArchived && (
            <p className="text-sm text-muted-foreground">
              This article is archived. Restore it before making changes.
            </p>
          )}

          {/* Actions */}
          <div className="flex flex-wrap gap-3 pt-2 border-t border-border">
            {!isLive && (
              <Button variant="outline" size="sm" className="gap-1.5" disabled={saving || isArchived} onClick={handleSaveDraft}>
                {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}Save as Draft
              </Button>
            )}
            <Button size="sm" className="gap-1.5" disabled={publishing || isArchived} onClick={handlePublish}>
              {publishing ? <Loader2 className="size-3.5 animate-spin" /> : <Globe className="size-3.5" />}
              {isLive ? "Update live article" : "Publish"}
            </Button>
            <Button variant="ghost" size="sm" className="gap-1.5 text-destructive hover:text-destructive" disabled={isArchived} onClick={() => setDiscardOpen(true)}>
              <FileMinus className="size-3.5" />Discard
            </Button>
          </div>
        </div>
      </main>
    </>
  );
}

function AutoSaveIndicator({ status }: { status: string }) {
  if (status === "idle") return null;
  if (status === "saving") return <span className="flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" />Saving…</span>;
  if (status === "saved") return <span className="flex items-center gap-1 text-xs text-muted-foreground"><Cloud className="size-3" />Saved</span>;
  return <span className="flex items-center gap-1 text-xs text-destructive"><CloudOff className="size-3" />Auto-save failed</span>;
}

function EditorSkeleton() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-10 space-y-5">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-9" />
        <Skeleton className="h-9" />
      </div>
      <Skeleton className="h-96 rounded-xl" />
    </div>
  );
}
