import { api } from "./client";

export type Kind = "post" | "reply" | "comment" | "commentReply" | "review";
export type SubmissionStatus = "PENDING_REVIEW" | "APPROVED" | "REJECTED" | "CHANGES_REQUESTED" | "HIDDEN" | "WITHDRAWN";
export type Decision = "approve" | "reject" | "changes" | "hide" | "restore" | "dismiss";

/** The answer to a new text. An admin's own text is public at once, everybody else's waits. */
export type Receipt = { message?: string; published?: boolean; submission?: { id: string; kind: Kind; status: SubmissionStatus; revision: number } };
export type Target = { kind: Kind; itemId: string; container?: string; parentItem?: string };

export const KIND: Record<Kind, string> = { post: "Discussion", reply: "Discussion reply", comment: "Comment", commentReply: "Reply to a comment", review: "Site review" };

type Text = { title?: string; category?: string; content: string; rating?: number };
export type MySubmission = {
  id: string; kind: Kind; status: SubmissionStatus; revision: number; isPublic: boolean;
  where?: { title?: string; path?: string }; note?: string; createdAt: string; updatedAt: string; text: Text | null;
};
export type Paged<T> = { items: T[]; total: number; page: number; pages: number };

export const submissionsApi = {
  mine: (page: number) => api.get<Paged<MySubmission>>("/api/submissions/mine", { params: { page } }).then((r) => r.data),
  edit: (id: string, body: { revision: number } & Partial<Text>) => api.patch<Receipt>(`/api/submissions/${id}`, body).then((r) => r.data),
  withdraw: (id: string, revision: number) => api.post<Receipt>(`/api/submissions/${id}/withdraw`, { revision }).then((r) => r.data),
  /** The record of an own text that was public before texts were reviewed. */
  open: (t: Target) => api.post<{ id: string }>("/api/submissions/open", t).then((r) => r.data),
  report: (t: Target, reason: string) => api.post("/api/submissions/report", { ...t, reason }),
};

// ── Admin ────────────────────────────────────────────────────────────────────
export type Counts = { waiting: number; edits: number; links: number; reported: number; hidden: number; comments: number; oldest: string | null; failedMail: number; mailConfigured: boolean };
type Member = { userName: string | null; fullName: string; status: string };
export type InboxItem = { id: string; kind: Kind; status: SubmissionStatus; revision: number; isEdit: boolean; isPublic: boolean; risky: boolean; links: number; reported: boolean; title: string; at: string; author: Member };
export type LinkInfo = { href: string; label?: string; flags?: string[] };
type Shown = Text & { pictures?: number };
export type InboxDetail = {
  id: string; kind: Kind; status: SubmissionStatus; revision: number; isPublic: boolean; risky: boolean; reported: boolean; note?: string; where?: { title?: string; path?: string }; parentOpen: boolean;
  parent: string | null; proposed?: Shown | null; current?: Shown | null; links: LinkInfo[]; reports: { reason: string; at: string }[]; createdAt: string; updatedAt: string; decidedAt?: string;
  author: Member & { id?: string; isVerified?: boolean; joinedAt?: string; history: { approved: number; rejected: number; hidden: number; waiting: number } };
  history: { action: string; revision: number; role?: string; note?: string; at: string; text?: Shown | null }[];
};
export type ScanResult = { checked: { posts: number; blogs: number; profiles: number }; found: { kind: Kind | "profile"; title?: string; itemId?: string; container?: string; parentItem?: string; words?: string[]; links: LinkInfo[]; risky: boolean }[] };
export type MailRow = { id: string; type: string; state: "QUEUED" | "WORKING" | "SENT" | "SKIPPED" | "FAILED"; attempts: number; error?: string; createdAt: string; doneAt?: string; due?: string };

const base = "/api/admin/moderation";
export const moderationApi = {
  counts: () => api.get<Counts>(`${base}/counts`).then((r) => r.data),
  list: (params: { view: string; kind?: string; q?: string; page: number }, signal?: AbortSignal) => api.get<Paged<InboxItem>>(base, { params, signal }).then((r) => r.data),
  detail: (id: string, signal?: AbortSignal) => api.get<InboxDetail>(`${base}/${id}`, { signal }).then((r) => r.data),
  decide: (id: string, body: { action: Decision; revision: number; note?: string }) => api.post<{ status: SubmissionStatus }>(`${base}/${id}/decide`, body).then((r) => r.data),
  hide: (t: Target, note: string) => api.post(`${base}/hide`, { ...t, note }),
  scan: () => api.get<ScanResult>(`${base}/scan`).then((r) => r.data),
  mail: (params: { state?: string; page: number }) => api.get<Paged<MailRow> & { failed: number; queued: number; configured: boolean }>(`${base}/mail`, { params }).then((r) => r.data),
  retryMail: (id: string) => api.post(`${base}/mail/${id}/retry`),
};
