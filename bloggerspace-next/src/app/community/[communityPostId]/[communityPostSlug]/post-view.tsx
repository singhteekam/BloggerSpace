"use client";

import { useState, useRef } from "react";
import Link from "@/components/ui/link";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { MessageSquare, Clock, Send, Loader2, ArrowLeft, EyeOff, Flag, Pencil } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { communityApi, type CommunityPost, type CommunityReply } from "@/lib/api/community";
import { moderationApi, submissionsApi, type Target } from "@/lib/api/moderation";
import { useEditOwn } from "@/hooks/use-own-text";
import { ReasonDialog, type ReasonRequest } from "@/components/ui/reason-dialog";
import { textToHtml } from "@/lib/utils/plain-html";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { formatDate, wrapTables } from "@/lib/utils/html";

// The post itself is loaded by the server page, so it is in the HTML and a missing
// post is a real 404. This component adds replies and moderation.
export function CommunityPostView({ initialPost }: { initialPost: CommunityPost }) {
  const { communityPostId, communityPostSlug } = initialPost;
  const { user } = useAuth();
  const isAdmin = user?.role === "Admin";
  const [post, setPost] = useState<CommunityPost>(initialPost);
  const [replyText, setReplyText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const replyRef = useRef<HTMLTextAreaElement | null>(null);

  const fetchPost = async () => {
    try {
      const res = await communityApi.getPost(communityPostSlug);
      setPost(res.data);
    } catch {
      toast.error("Failed to refresh the replies.");
    }
  };

  const handleReply = async () => {
    if (!user) {
      toast.error("Sign in to reply.");
      return;
    }
    const text = replyText.trim();
    if (!text) return;
    setSubmitting(true);
    try {
      const { data } = await communityApi.addReply(communityPostId, user._id, { communityPostContent: textToHtml(text) });
      setReplyText("");
      if (data.published) await fetchPost();
      else toast.success("Received. An admin reads it before others can see it.");
    } catch (err) {
      toast.error(
        isAxiosError(err)
          ? (err.response?.data?.message ?? "Failed to post reply.")
          : "Error.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const [ask, setAsk] = useState<ReasonRequest | null>(null);
  const editOwn = useEditOwn();
  const act = (what: "report" | "hide" | "edit", target: Target) => {
    if (what === "edit") return void editOwn(target);
    if (!user) { toast.error("Sign in to report something."); return; }
    setAsk(what === "report"
      ? { title: "Report this text", hint: "An admin will look at it. The author does not see who reported it.", action: "Report", done: "Thank you. An admin will look at it.", run: (reason) => submissionsApi.report(target, reason) }
      : { title: "Hide this text", hint: "Readers no longer see it. The author gets your reason by email.", action: "Hide", danger: true, done: "Hidden.", run: async (reason) => { await moderationApi.hide(target, reason); if (target.kind === "reply") await fetchPost(); } });
  };
  const actions = (userName: string | undefined, target: Target) => <Actions own={!!userName && userName === user?.userName} known={!!userName} isAdmin={isAdmin} act={(what) => act(what, target)} />;

  const authorName =
    post.communityPostAuthor?.fullName ??
    post.communityPostAuthor?.userName ??
    "Anonymous";

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      {/* Back link */}
      <Link
        href="/community"
        className="mb-8 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors w-fit"
      >
        <ArrowLeft className="size-4" />
        Community
      </Link>

      {/* Post header */}
      {post.communityPostCategory && (
        <div className="mb-3">
          <Badge variant="secondary">{post.communityPostCategory}</Badge>
        </div>
      )}
      <h1 className="mb-4 font-serif text-2xl font-semibold leading-snug tracking-tight">
        {post.communityPostTopic}
      </h1>
      <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span>
          By{" "}
          {post.communityPostAuthor?.userName ? (
            <Link
              href={`/user/${post.communityPostAuthor.userName}`}
              className="font-medium hover:text-primary transition-colors"
            >
              {authorName}
            </Link>
          ) : (
            <span className="font-medium">{authorName}</span>
          )}
        </span>
        {(post.lastUpdatedAt || post.createdAt) && (
          <span className="flex items-center gap-1">
            <Clock className="size-3.5" />
            {formatDate(post.lastUpdatedAt || post.createdAt!)}
          </span>
        )}
        {actions(post.communityPostAuthor?.userName, { kind: "post", itemId: post._id })}
      </div>

      {/* Post content */}
      <article
        className="prose prose-sm max-w-none dark:prose-invert mb-10"
        dangerouslySetInnerHTML={{ __html: wrapTables(post.communityPostContent ?? "") }}
      />

      <Separator className="mb-10" />

      {/* Replies list */}
      <section className="mb-10">
        <h2 className="mb-6 flex items-center gap-2 font-serif text-lg font-semibold">
          <MessageSquare className="size-4 text-muted-foreground" />
          Replies
          <span className="ml-1 text-sm font-normal text-muted-foreground">
            ({post.communityPostComments?.length ?? 0})
          </span>
        </h2>

        {!post.communityPostComments?.length ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No replies yet. Be the first to respond!
          </p>
        ) : (
          <div className="space-y-6">
            {post.communityPostComments.map((reply) => (
              <ReplyCard key={reply._id} reply={reply} actions={actions(reply.replyCommunityPostAuthor?.userName, { kind: "reply", itemId: reply._id, container: post._id })} />
            ))}
          </div>
        )}
      </section>

      {/* Reply form */}
      <div className="space-y-3">
        <h3 className="text-sm font-medium">Add your reply</h3>
        <Textarea
          ref={replyRef}
          placeholder={user ? "Write your reply…" : "Sign in to reply."}
          value={replyText}
          onChange={(e) => setReplyText(e.target.value)}
          disabled={!user || submitting}
          rows={4}
          className="resize-none"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) handleReply();
          }}
        />
        {!user && (
          <p className="text-xs text-muted-foreground">
            <Link href="/login" className="text-primary hover:underline">
              Sign in
            </Link>{" "}
            to post a reply.
          </p>
        )}
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">An admin reads replies before they appear.</p>
          <Button
            size="sm"
            onClick={handleReply}
            disabled={!user || submitting || !replyText.trim()}
          >
            {submitting ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Send className="size-3.5" />
            )}
            Send reply
          </Button>
        </div>
      </div>
      <ReasonDialog request={ask} onClose={() => setAsk(null)} />
    </main>
  );
}

function Actions({ own, known, isAdmin, act }: { own: boolean; known: boolean; isAdmin: boolean; act: (what: "report" | "hide" | "edit") => void }) {
  if (!known) return null; // written by the site or by a deleted member
  const [what, label, Icon] = isAdmin ? (["hide", "Hide", EyeOff] as const) : own ? (["edit", "Edit", Pencil] as const) : (["report", "Report", Flag] as const);
  return <button type="button" onClick={() => act(what)} className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"><Icon className="size-3" />{label}</button>;
}

function ReplyCard({ reply, actions }: { reply: CommunityReply; actions: React.ReactNode }) {
  const authorName =
    reply.replyCommunityPostAuthor?.fullName ??
    reply.replyCommunityPostAuthor?.userName ??
    "Anonymous";
  const initials = authorName.slice(0, 2).toUpperCase();

  return (
    <div className="flex gap-3">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
        {initials}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2">
          {reply.replyCommunityPostAuthor?.userName ? (
            <Link
              href={`/user/${reply.replyCommunityPostAuthor.userName}`}
              className="text-sm font-semibold hover:text-primary transition-colors"
            >
              @{reply.replyCommunityPostAuthor.userName}
            </Link>
          ) : (
            <span className="text-sm font-semibold">{authorName}</span>
          )}
          {reply.createdAt && (
            <span className="text-xs text-muted-foreground">
              {formatDate(reply.createdAt)}
            </span>
          )}
          <span className="ml-auto">{actions}</span>
        </div>
        <div
          className="mt-1 prose prose-sm max-w-none dark:prose-invert text-foreground/90"
          dangerouslySetInnerHTML={{ __html: reply.replyCommunityPostContent }}
        />
      </div>
    </div>
  );
}
