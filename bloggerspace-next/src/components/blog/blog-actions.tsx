"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Heart, Bookmark, Loader2 } from "lucide-react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { cn } from "@/lib/utils/cn";
import { useAuth } from "@/contexts/auth-context";
import { interactionsApi } from "@/lib/api/interactions";
import { adminApi } from "@/lib/api/admin";
import { interactionCache } from "@/lib/api/interaction-cache";
import { promptSignIn } from "@/lib/auth/sign-in-prompt";

type Props = {
  blogId: string;
  blogSlug: string;
  blogTitle: string;
  blogCategory: string;
  blogTags: string[];
  initialLikes: { userId: string }[];
};

export function BlogActions({ blogId, blogSlug, blogTitle, blogCategory, blogTags, initialLikes }: Props) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const isAdmin = user?.role === "Admin";
  const uid = user?._id;

  // ── Like state ──────────────────────────────────────────────────────────────
  // Seed instantly from SSR, then reconcile with the live DB value. The button
  // stays DISABLED until that first live fetch settles (so the user never acts
  // on an unconfirmed state) and during the toggle itself (no double-clicks).
  const seededLiked = uid ? initialLikes.some((l) => l.userId === uid) : false;
  const likeKey = ["likeStatus", blogId, uid] as const;
  const { data: likeData, isFetched: likeFetched } = useQuery({
    queryKey: likeKey,
    queryFn: () => interactionsApi.getLikeStatus(blogId, uid).then((r) => r.data),
    enabled: !!blogId,
    placeholderData: { liked: seededLiked, likeCount: initialLikes.length },
    staleTime: 30 * 1000,
  });
  const liked = likeData?.liked ?? seededLiked;
  const likeCount = likeData?.likeCount ?? initialLikes.length;

  const likeMutation = useMutation({
    mutationFn: () => interactionsApi.toggleLike(blogId, uid!).then((r) => r.data),
    onMutate: () => {
      const prev = qc.getQueryData(likeKey);
      qc.setQueryData(likeKey, { liked: !liked, likeCount: liked ? likeCount - 1 : likeCount + 1 });
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(likeKey, ctx.prev);
      toast.error("Failed to update like.");
    },
    onSuccess: (data) => {
      qc.setQueryData(likeKey, data);
      toast.success(data.liked ? "Added to your likes." : "Removed your like.");
    },
  });
  const likeBusy = !likeFetched || likeMutation.isPending;

  // ── Saved state ─────────────────────────────────────────────────────────────
  // One shared query holds ALL the user's saved slugs (seeded from localStorage
  // for an instant first paint). Disabled until it has loaded + during the toggle.
  const savedKey = ["savedSlugs", uid, isAdmin] as const;
  const { data: savedSlugs } = useQuery({
    queryKey: savedKey,
    queryFn: async () => {
      const r = isAdmin
        ? await adminApi.getAdminSavedBlogs(uid!)
        : await interactionsApi.getSavedSlugs(uid!);
      const slugs = r.data.map((s) => s.slug);
      interactionCache.setSavedSlugs(uid, slugs);
      return slugs;
    },
    enabled: !!uid,
    initialData: () => interactionCache.getSavedSlugs(uid),
    // Treat the localStorage seed as stale so a background fetch still confirms
    // it — otherwise the query never refetches and the button would never settle.
    initialDataUpdatedAt: 0,
    staleTime: 60 * 1000,
  });
  const saved = (savedSlugs ?? []).includes(blogSlug);

  const saveMutation = useMutation({
    mutationFn: async (wasSaved: boolean) => {
      if (wasSaved) {
        if (isAdmin) await adminApi.removeAdminSavedBlog(uid!, blogSlug);
        else await interactionsApi.unsaveBlog(uid!, blogSlug);
      } else {
        const payload = { title: blogTitle, slug: blogSlug, category: blogCategory, tags: blogTags };
        if (isAdmin) await adminApi.addAdminSavedBlog(uid!, payload);
        else await interactionsApi.saveBlog(uid!, payload);
      }
    },
    onMutate: (wasSaved: boolean) => {
      const prev = savedSlugs ?? [];
      const next = wasSaved ? prev.filter((s) => s !== blogSlug) : [...prev, blogSlug];
      qc.setQueryData(savedKey, next);
      interactionCache.setSavedSlugs(uid, next);
      return { prev };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.prev) { qc.setQueryData(savedKey, ctx.prev); interactionCache.setSavedSlugs(uid, ctx.prev); }
      toast.error(isAxiosError(err) ? (err.response?.data?.message ?? "Failed.") : "Error.");
    },
    onSuccess: (_d, wasSaved) => toast.success(wasSaved ? "Removed from saved." : "Saved!"),
  });
  // Disabled only while we genuinely don't know the saved state yet (no seed and
  // not yet loaded) or mid-toggle — NOT gated on isFetched (the seed skips it).
  const saveBusy = (!!uid && savedSlugs === undefined) || saveMutation.isPending;

  const onLike = () => {
    if (!user) { promptSignIn("Sign in to like blogs."); return; }
    if (likeBusy) return;
    likeMutation.mutate();
  };
  const onSave = () => {
    if (!user) { promptSignIn("Sign in to save blogs."); return; }
    if (saveBusy) return;
    saveMutation.mutate(saved);
  };

  return (
    <div className="flex items-center gap-2">
      <button
        onClick={onLike}
        disabled={likeBusy}
        className={cn(
          "inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60",
          liked
            ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
            : "border-input hover:border-primary hover:text-primary"
        )}
        aria-label={liked ? "Unlike" : "Like"}
        aria-busy={likeBusy}
      >
        {likeMutation.isPending ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <Heart className={cn("size-4 transition-transform", liked && "fill-rose-500 scale-110")} />
        )}
        <span>{likeCount}</span>
      </button>

      <button
        onClick={onSave}
        disabled={saveBusy}
        className={cn(
          "inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60",
          saved
            ? "border-primary/30 bg-primary/10 text-primary"
            : "border-input hover:border-primary hover:text-primary"
        )}
        aria-label={saved ? "Unsave" : "Save"}
        aria-busy={saveBusy}
      >
        {saveMutation.isPending ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <Bookmark className={cn("size-4 transition-transform", saved && "fill-primary scale-110")} />
        )}
        <span>{saved ? "Saved" : "Save"}</span>
      </button>
    </div>
  );
}
