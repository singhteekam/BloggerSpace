"use client";

import Link from "@/components/ui/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Bot, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AdminOnly, Bars, ErrorBox, Meter, num, Page, Panel, Stats } from "@/components/admin/kit";
import { Events } from "@/components/admin/editorial/activity";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/auth-context";
import { adminApi } from "@/lib/api/admin";
import { analyticsApi } from "@/lib/api/analytics";
import { api } from "@/lib/api/client";
import { apiMessage } from "@/lib/api/content";
import { editorialApi, studioHref } from "@/lib/api/editorial";
import { moderationApi } from "@/lib/api/moderation";

export default function AdminDashboardPage() {
  return <AdminOnly><Overview /></AdminOnly>;
}

const day = (iso: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));

function Overview() {
  const adminId = useAuth().user!._id;
  const o = useQuery({ queryKey: ["editorial", "overview"], queryFn: editorialApi.overview });
  const studio = useQuery({ queryKey: ["editorial", "state"], queryFn: ({ signal }) => editorialApi.state(signal), staleTime: 60_000 });
  const live = useQuery({ queryKey: ["editorial", "live"], queryFn: ({ signal }) => editorialApi.live(signal), staleTime: 30_000 }).data;
  const review = useQuery({ queryKey: ["moderation", "counts"], queryFn: moderationApi.counts, staleTime: 30_000 }).data;
  const visits = useQuery({ queryKey: ["admin", "visits"], queryFn: () => analyticsApi.getStats(adminId).then((r) => r.data), staleTime: 300_000 });
  const count = (key: string, fn: () => Promise<{ data: unknown[] }>) => ({ queryKey: [key, adminId], queryFn: () => fn().then((r) => r.data as never[]), staleTime: 60_000 });
  const pending = useQuery(count("admin-pending", () => adminApi.getPendingBlogs(adminId)));
  const inReview = useQuery(count("admin-inreview", () => adminApi.getInReviewBlogs(adminId)));
  const awaiting = useQuery(count("admin-awaiting", () => adminApi.getAwaitingAuthorBlogs(adminId)));
  const reviewers = useQuery(count("admin-pending-reviewers", () => adminApi.getPendingReviewers(adminId)));

  const d = o.data;
  const s = studio.data;
  const v = visits.data?.summary;
  const memberBlogs = pending.data && inReview.data && pending.data.length + inReview.data.length;
  const todo: [number, string, string][] = [
    [review?.reported ?? 0, "Reported texts", "/admin/moderation/reported"],
    [review?.waiting ?? 0, "Discussions, comments and reviews to read", "/admin/moderation"],
    [review?.links ?? 0, "Waiting texts with suspicious links", "/admin/moderation/links"],
    [review?.failedMail ?? 0, "Emails that could not be sent", "/admin/email-activity"],
    [d?.editorial.pendingReview ?? 0, "Improved drafts to read", studioHref("review")],
    [d?.editorial.approved ?? 0, "Approved drafts not public yet", studioHref("planner")],
    [pending.data?.length ?? 0, "Member blogs waiting for a reviewer", "/admin/manage/blogs"],
    [inReview.data?.length ?? 0, "Member blogs ready for your decision", "/admin/manage/blogs"],
    [awaiting.data?.length ?? 0, "Blogs waiting for their author", "/admin/manage/blogs"],
    [reviewers.data?.length ?? 0, "Reviewer applications", "/admin/manage/team"],
    [live?.queue.failed ?? 0, "Failed editorial jobs", studioHref("queue", "state=FAILED")],
  ];
  const open = todo.filter(([n]) => n > 0);

  return (
    <Page title="Overview">
      {o.error && <ErrorBox message={apiMessage(o.error)} retry={() => o.refetch()} />}
      <Stats items={[
        { label: "Published blogs", value: d && num(d.articles.public), hint: d && `${num(d.articles.archived)} archived`, href: studioHref("library", "status=PUBLISHED") },
        { label: "Member blogs to decide", value: memberBlogs === undefined ? undefined : num(memberBlogs), href: "/admin/manage/blogs" },
        { label: "Comments to read", value: review && num(review.comments), href: "/admin/moderation/comments" },
        { label: "Community and reviews", value: review && num(review.waiting - review.comments), href: "/admin/moderation" },
        { label: "Improved drafts to read", value: d && num(d.editorial.pendingReview), href: studioHref("review") },
        { label: "Failed emails", value: review && num(review.failedMail), hint: review && !review.mailConfigured ? "Mail is not set up" : undefined, href: "/admin/email-activity" },
        { label: "Publishing", value: live && (live.publishing.locked ? "Locked" : "Open"), href: studioHref("planner") },
        { label: "Public blogs with an issue", value: d && num(d.articles.publicWithIssues ?? 0), href: "/admin/site-health" },
      ]} />

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Panel title="Needs you">
          {!d ? <Skeleton className="h-28 w-full" /> : !open.length ? <p className="text-sm text-muted-foreground">Nothing is waiting for a decision.</p> : (
            <ul className="divide-y divide-border">{open.map(([n, text, href]) => <li key={text}><Link href={href} className="flex min-h-11 items-center gap-3 text-sm hover:text-primary"><b className="min-w-8 text-right font-semibold tabular-nums">{num(n)}</b><span className="flex-1">{text}</span><ArrowRight aria-hidden="true" className="size-4 text-muted-foreground" /></Link></li>)}</ul>
          )}
        </Panel>
        <Panel title="Editorial automation" aside={<Link href="/admin/ai-editorial" className="font-medium text-primary hover:underline">Open studio</Link>} className="lg:col-span-2">
          {!s || !live ? <Skeleton className="h-28 w-full" /> : (
            <div className="space-y-3 text-sm">
              <p className="break-words">{live.run ? live.run.contact === "MADE" ? `Working on ${live.current?.title ?? "the next blog"}.` : "A run was started. Claude has not reported back yet." : { WORKING: "", IDLE: "On. The next run starts by itself.", WAITING: "Waiting before the next try.", COMPLETED: "Finished.", PAUSED: s.presets.some((p) => p.available) ? "Off." : "Off. Claude is not connected yet." }[live.status]} {live.stateNote}</p>
              <Meter value={s.progress.assessed} max={s.progress.total} label="Archived blogs assessed" />
              <p className="text-muted-foreground">{num(s.progress.assessed)} of {num(s.progress.total)} archived blogs assessed, {num(live.queue.queued)} waiting, {num(live.doneToday)} finished today.</p>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Page views, last 30 days" aside={v && `${num(v.todayViews)} today, ${num(v.weekViews)} this week`}>
          {visits.error ? <p className="text-sm text-muted-foreground">{apiMessage(visits.error, "Visits could not be loaded.")}</p> : !visits.data ? <Skeleton className="h-36 w-full" /> : <Bars data={visits.data.timeline.map((t) => ({ label: day(t.date), value: t.views }))} unit="views" empty="No visit was recorded in this period." />}
        </Panel>
        <Panel title="Blogs improved, last 14 days" aside="Finished by the editorial queue">
          {!d ? <Skeleton className="h-36 w-full" /> : <Bars data={d.improvedPerDay.map((x) => ({ label: day(x.day), value: x.count }))} unit="blogs" empty="Nothing has been improved yet." />}
        </Panel>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Most viewed public blogs" aside={d && `${num(d.engagement.views)} views, ${num(d.engagement.likes)} likes, ${num(d.engagement.comments)} comments in total`}>
          {!d ? <Skeleton className="h-40 w-full" /> : <ol className="divide-y divide-border">{d.top.map((t) => <li key={t._id}><Link href={`/admin/content-quality/${t._id}`} className="flex items-baseline justify-between gap-4 py-2.5 text-sm hover:text-primary"><span className="min-w-0 break-words">{t.title}</span><span className="shrink-0 tabular-nums text-muted-foreground">{num(t.views)}</span></Link></li>)}</ol>}
        </Panel>
        <Panel title="Recent activity"><Events list={d?.events.slice(0, 6)} /></Panel>
      </div>
      <TopicWriter />
    </Page>
  );
}

/** The older writer for new topics. It has always made drafts for the admin blogs only. */
function TopicWriter() {
  const write = useMutation({
    mutationFn: () => api.get<{ message?: string }>("/api/autowrite/nextblog"),
    onSuccess: (r) => toast.success(r.data?.message ?? "Draft created. Read it before publishing."),
    onError: (e) => toast.error(apiMessage(e)),
  });
  return (
    <Panel className="flex flex-wrap items-center gap-3">
      <Bot aria-hidden="true" className="size-5 text-muted-foreground" />
      <p className="min-w-0 flex-1 basis-60 text-sm">New topic draft<span className="block text-xs text-muted-foreground">The older AI writer drafts the next topic from its list. Nothing is published without your approval.</span></p>
      <Button variant="outline" size="sm" disabled={write.isPending} onClick={() => write.mutate()}>{write.isPending && <Loader2 className="animate-spin" />} Write a draft</Button>
      <Button asChild variant="ghost" size="sm"><Link href="/admin/manage/adminblogs">Read drafts</Link></Button>
    </Panel>
  );
}
