"use client";

import { useState, useEffect, useMemo, useRef, Suspense } from "react";
import Link from "@/components/ui/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Pencil,
  Send,
  AlertTriangle,
} from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { startedWriting } from "@/components/creator/invite-state";
import { useRequireAuth } from "@/hooks/use-require-auth";
import { useDraftGuard } from "@/hooks/use-draft-guard";
import { blogWriteApi } from "@/lib/api/blog-write";
import { TipTapEditor } from "@/components/editor/tiptap-editor";
import { DraftRecovery } from "@/components/editor/draft-recovery";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { PageLoadError } from "@/components/ui/load-error";
import { CoverPicker } from "@/components/editor/cover-picker";
import { CategoryCombobox } from "@/components/blog/category-combobox";
import { TagsInput } from "@/components/blog/tags-input";
import { EMPTY_NOTES, notesProblem, SubmissionNotesFields } from "@/components/blog/submission-notes";
import { BLOG_CATEGORIES } from "@/lib/utils/blogCategories";

const categories = BLOG_CATEGORIES;

function toSlug(title: string) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

const schema = z.object({
  title: z.string().min(3, "Title must be at least 3 characters"),
  category: z.string("Choose a category").min(1, "Choose a category"),
});

type FormValues = z.infer<typeof schema>;

/* ─── inner form (needs useSearchParams) ─────────────────────────── */
function NewBlogForm() {
  const { user, isLoading: authLoading } = useRequireAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");

  // Admins must use the admin write page so blogs get ADMIN_DRAFT status, not DRAFT.
  useEffect(startedWriting, []);
  useEffect(() => {
    if (!authLoading && user?.role?.toLowerCase() === "admin") {
      router.replace("/admin/adminblogs/write");
    }
  }, [user, authLoading, router]);

  const [content, setContent] = useState("");
  const [cover, setCover] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [original, setOriginal] = useState<{ title: string; slug: string }>();
  const [checked, setChecked] = useState<{ slug: string; status: "idle" | "available" | "taken" }>();
  // The draft whose stored text is on the screen: loaded, or created here by the first save.
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const createdId = useRef<string | null>(null);
  const loadingEdit = Boolean(editId) && loadedId !== editId;
  const [failedId, setFailedId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [blogStatus, setBlogStatus] = useState<string | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editAuthorName, setEditAuthorName] = useState<string | null>(null);

  const [otherCategory, setOtherCategory] = useState("");
  const [notes, setNotes] = useState(EMPTY_NOTES);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const titleValue = useWatch({ control, name: "title", defaultValue: "" });
  const categoryValue = useWatch({ control, name: "category", defaultValue: "" });

  // Only DRAFT and AWAITING_AUTHOR are user-editable; everything else (PENDING_REVIEW,
  // UNDER_REVIEW, PUBLISHED, …) means the blog has already moved past the author's hands.
  const isEditable = !editId || blogStatus === null || blogStatus === "DRAFT" || blogStatus === "AWAITING_AUTHOR";

  // Everything the writer could lose. A copy stays in this browser until it is saved on the server.
  const written = useMemo(
    () => ({ title: titleValue, category: categoryValue, otherCategory, tags, content, cover, notes }),
    [titleValue, categoryValue, otherCategory, tags, content, cover, notes],
  );
  const guard = useDraftGuard({
    userId: user?._id,
    scope: editId ? `blog:${editId}` : "blog:new",
    value: written,
    ready: Boolean(user) && !loadingEdit && isEditable,
    onRestore: (v) => {
      setValue("title", v.title);
      setValue("category", v.category);
      setOtherCategory(v.otherCategory);
      setTags(v.tags);
      setCover(v.cover ?? "");
      setNotes(v.notes);
      setContent(v.content);
    },
  });

  // The title field grows with its text, so a long title stays readable on a phone.
  useEffect(() => {
    const field = document.getElementById("title");
    const fit = () => { if (field) { field.style.height = "auto"; field.style.height = `${field.scrollHeight}px`; } };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [titleValue, authLoading, loadingEdit]);

  // Keep the existing URL on cover-only edits. The saved title needs no duplicate check.
  const sameTitle = original && original.title === titleValue;
  const slug = sameTitle ? original.slug : toSlug(titleValue);
  const titleStatus = sameTitle || slug.length < 3 ? "idle" : checked?.slug === slug ? checked.status : "checking";
  useEffect(() => {
    if (sameTitle || slug.length < 3) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await blogWriteApi.checkSlug(slug, editId ?? undefined);
        if (!cancelled) setChecked({ slug, status: res.data.message === "Available" ? "available" : "taken" });
      } catch {
        if (!cancelled) setChecked({ slug, status: "idle" });
      }
    }, 600);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [slug, editId, sameTitle]);

  // Load blog for edit mode
  useEffect(() => {
    if (!editId || !user || createdId.current === editId) return;
    blogWriteApi
      .getForEdit(editId)
      .then((res) => {
        const blog = res.data;
        setValue("title", blog.title);
        const isKnownCat = categories.includes(blog.category);
        if (isKnownCat) {
          setValue("category", blog.category);
        } else {
          setValue("category", "Other");
          setOtherCategory(blog.category);
        }
        setTags(blog.tags ?? []);
        setCover(blog.cover ?? "");
        setOriginal({ title: blog.title, slug: blog.slug });
        setContent(blog.content);
        setBlogStatus(blog.status ?? null);
        setNotes({ ...EMPTY_NOTES, ...blog.submissionNotes });
        const author = blog.authorDetails;
        if (author) {
          setEditAuthorName(author.fullName ?? author.userName ?? author.email ?? null);
        }
      })
      .catch(() => setFailedId(editId))
      .finally(() => setLoadedId(editId));
  }, [editId, user, setValue, attempt]);

  const buildPayload = (data: FormValues) => ({
    slug,
    title: data.title,
    content,
    category: data.category === "Other" ? otherCategory.trim() : data.category,
    tags, cover,
    userId: user!._id,
    authorEmail: user!.email,
    submissionNotes: notes,
  });

  const complain = (problems: typeof errors) => {
    toast.error(problems.title?.message ?? problems.category?.message ?? "Something is missing.");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Stays on the page, so that writing can go on. It never submits or publishes.
  const saveDraft = () => handleSubmit(async (data) => {
    if (!user || isSavingDraft) return;
    const sent = written;
    const effectiveCategory = data.category === "Other" ? otherCategory.trim() : data.category;
    if (!effectiveCategory) { toast.error("Please specify your custom category."); return; }
    setIsSavingDraft(true);
    try {
      if (editId) {
        await blogWriteApi.updateDraft(editId, { slug, title: data.title, content, category: effectiveCategory, tags, cover, submissionNotes: notes });
        guard.saved(sent);
      } else {
        const { data: created } = await blogWriteApi.saveDraft(buildPayload(data));
        createdId.current = created._id;
        setLoadedId(created._id);
        guard.saved(sent, `blog:${created._id}`);
        // The address now names this draft. Same page, so the editor and its undo steps stay.
        window.history.replaceState(null, "", `/bloggerspace/newblog?edit=${created._id}`);
      }
      toast.success("Draft saved.");
    } catch (err) {
      toast.error(isAxiosError(err) ? (err.response?.data?.message ?? "Failed to save.") : "Error saving.");
    } finally {
      setIsSavingDraft(false);
    }
  }, complain)();

  const submitForReview = handleSubmit(async (data) => {
    if (!user) return;
    if (data.category === "Other" && !otherCategory.trim()) {
      toast.error("Please specify your custom category.");
      return;
    }
    const effectiveCategory = data.category === "Other" ? otherCategory.trim() : data.category;
    if (!content || content.replace(/<[^>]+>/g, "").trim() === "") {
      toast.error("Content cannot be empty.");
      return;
    }
    if (titleStatus === "taken") {
      toast.error("Title is already taken. Please choose a different one.");
      return;
    }
    const missing = notesProblem(notes);
    if (missing) {
      toast.error(missing);
      document.getElementById("notes-title")?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    setIsSubmitting(true);
    try {
      if (editId) {
        await blogWriteApi.update(editId, { slug, title: data.title, content, category: effectiveCategory, tags, cover, submissionNotes: notes });
        toast.success("Blog submitted for review.");
      } else {
        await blogWriteApi.create(buildPayload(data));
        toast.success("Blog submitted for review! We'll notify you by email.");
      }
      guard.saved(written);
      router.push("/bloggerspace/myblogs");
    } catch (err) {
      toast.error(isAxiosError(err) ? (err.response?.data?.message ?? "Failed to submit.") : "Error submitting.");
    } finally {
      setIsSubmitting(false);
    }
  }, complain);

  if (authLoading || loadingEdit) return <EditorSkeleton />;
  if (editId && failedId === editId) return <PageLoadError what="this blog" onRetry={() => { setFailedId(null); setLoadedId(null); setAttempt((n) => n + 1); }} />;
  if (!user) return null;

  return (
    <>
    <DraftRecovery guard={guard} />
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 sm:mb-8">
        <Link href="/bloggerspace/myblogs" className="-ml-1 flex min-h-10 items-center gap-1.5 rounded px-1 text-sm text-muted-foreground transition-colors hover:text-primary">
          <ArrowLeft className="size-4" />
          My Blogs
        </Link>
        <h1 className="sr-only">{editId ? "Edit blog" : "Write a Blog"}</h1>
        <StatusLabel status={editId ? (blogStatus ?? "DRAFT") : null} />
        {editAuthorName && (
          <span className="ml-auto text-sm text-muted-foreground">
            Author: <span className="font-medium text-foreground">{editAuthorName}</span>
          </span>
        )}
      </div>

      <div className="space-y-7">
        <div className="space-y-1.5">
          <Label htmlFor="title" className="sr-only">Title</Label>
          <textarea
            id="title"
            rows={1}
            placeholder="Title of your blog"
            autoComplete="off"
            className="block w-full resize-none overflow-hidden rounded-none border-0 border-b-2 border-border bg-transparent pb-3 font-serif text-[2rem] font-semibold leading-tight tracking-[-0.02em] outline-none transition-colors placeholder:text-muted-foreground/60 focus-visible:border-primary sm:text-[2.75rem]"
            onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
            {...register("title", { setValueAs: (v: string) => v.replace(/\s*\n\s*/g, " ") })}
          />
          <div className="flex items-center justify-between gap-2">
            {slug ? (
              <p className="text-xs text-muted-foreground truncate">
                /blogs/<span className="font-medium text-foreground">{slug}</span>
              </p>
            ) : (
              <span />
            )}
            <TitleStatus status={titleStatus} />
          </div>
          {errors.title && (
            <p className="text-xs text-destructive">{errors.title.message}</p>
          )}
        </div>
        {/* Category + Tags row */}
        <div className="grid gap-4 sm:grid-cols-2">
          {/* Category combobox */}
          <div className="space-y-1.5">
            <Label>Category</Label>
            <CategoryCombobox
              value={categoryValue}
              onChange={(v) => setValue("category", v, { shouldValidate: true })}
            />
            {errors.category && (
              <p className="text-xs text-destructive">{errors.category.message}</p>
            )}
            {categoryValue === "Other" && (
              <div className="mt-2 space-y-1">
                <Input
                  placeholder="Specify your category…"
                  value={otherCategory}
                  onChange={(e) => setOtherCategory(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">Required when you choose Other.</p>
              </div>
            )}
          </div>

          {/* Tags chip input with suggestions */}
          <div className="space-y-1.5">
            <Label htmlFor="tagInput">
              Tags{" "}
              <span className="text-xs font-normal text-muted-foreground">(optional)</span>
            </Label>
            <TagsInput tags={tags} setTags={setTags} />
            <p className="text-xs text-muted-foreground">
              {tags.length} of 10. Type a word and press Enter.
            </p>
          </div>
        </div>

        <CoverPicker blog={{ slug: slug || "new", title: titleValue ?? "", category: categoryValue === "Other" ? otherCategory : categoryValue, cover }}
          content={content} change={setCover} disabled={!isEditable} />

        {/* Editor */}
        <div className="space-y-1.5">
          <Label className="sr-only">Your blog</Label>

          <TipTapEditor
            cover={cover} slug={slug}
            content={content}
            onChange={setContent}
            placeholder="Share what you've learned, where you've been, or how you solved a problem…"
            minHeight="520px"
            title={titleValue}
            onTitleChange={(t) => setValue("title", t, { shouldDirty: true })}
            category={categoryValue === "Other" ? otherCategory : categoryValue}
            author={user.fullName ?? user.userName}
            onSave={isEditable ? saveDraft : undefined}
            saving={isSavingDraft}
            guard={guard}
          />
        </div>

        <SubmissionNotesFields value={notes} onChange={setNotes} disabled={!isEditable} />

        {/* Read-only notice when blog is past the author's edit window */}
        {editId && !isEditable && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-900/30 dark:bg-amber-900/10">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" />
            <div>
              <p className="text-sm font-medium text-foreground">Already submitted for review</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                This blog is currently in <span className="font-medium">{blogStatus}</span> status and cannot be edited. You can only edit blogs that are in <span className="font-medium">Draft</span> or <span className="font-medium">Awaiting revision</span> status.
              </p>
            </div>
          </div>
        )}

        {/* Action bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={isSavingDraft || isSubmitting || !isEditable}
              onClick={saveDraft}
              className="gap-2"
 busy={isSavingDraft} busyLabel="Saving…">
              <Pencil className="size-4" />
              Save as draft
            </Button>
          </div>

          <Button
            type="button"
            disabled={isSavingDraft || isSubmitting || !isEditable}
            onClick={submitForReview}
            className="gap-2"
 busy={isSubmitting} busyLabel="Submitting…">
            <Send className="size-4" />
            {editId ? "Save & submit" : "Submit for review"}
          </Button>
        </div>
      </div>
    </main>
    </>
  );
}

const STATUS: Record<string, [string, string]> = {
  DRAFT: ["Draft", "Only you can see it."],
  PENDING_REVIEW: ["Waiting for review", "A reviewer will read it."],
  UNDER_REVIEW: ["In review", "A reviewer is reading it."],
  AWAITING_AUTHOR: ["Changes requested", "Edit it and submit it again."],
  PUBLISHED: ["Published", "Everyone can read it."],
  ADMIN_PUBLISHED: ["Published", "Everyone can read it."],
};

/** Where the blog stands, in words. Null: nothing is saved on the server yet. */
function StatusLabel({ status }: { status: string | null }) {
  const [label, note] = status ? (STATUS[status] ?? [status.toLowerCase().replaceAll("_", " "), ""]) : ["New blog", "Not saved yet."];
  const dot = !status ? "bg-muted-foreground/50" : status.includes("PUBLISHED") ? "bg-success" : status === "DRAFT" ? "bg-muted-foreground" : "bg-accent";
  return (
    <p className="flex items-center gap-2 border-l border-border pl-3 text-sm">
      <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
      <span className="font-semibold">{label}</span>
      {note && <span className="text-muted-foreground max-sm:hidden">{note}</span>}
    </p>
  );
}

function TitleStatus({ status }: { status: "idle" | "checking" | "available" | "taken" }) {
  if (status === "idle") return null;
  if (status === "checking")
    return (
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <Spinner className="size-3" /> Checking…
      </span>
    );
  if (status === "available")
    return (
      <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
        <CheckCircle2 className="size-3" /> Available
      </span>
    );
  return (
    <span className="flex items-center gap-1 text-xs text-destructive">
      <XCircle className="size-3" /> Already taken
    </span>
  );
}

function EditorSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 space-y-6" aria-busy="true">
      <span role="status" className="sr-only">Loading</span>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-11 w-full rounded-md" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-10 rounded-md" />
        <Skeleton className="h-10 rounded-md" />
      </div>
      <Skeleton className="h-[520px] w-full rounded-xl" />
    </div>
  );
}

export default function WritePage() {
  return (
    <Suspense fallback={<EditorSkeleton />}>
      <NewBlogForm />
    </Suspense>
  );
}
