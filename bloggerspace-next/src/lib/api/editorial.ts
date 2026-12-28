import { api } from "./client";
import type { StatusGroup } from "./content";

// Typed client for /api/admin/editorial (server/routes/Admin/editorialRoute.js).

export type EditorialStatus =
  | "NOT_STARTED" | "QUEUED" | "IN_PROGRESS" | "AI_IMPROVED" | "READY_FOR_REVIEW" | "NEEDS_ATTENTION" | "TECHNICAL_REVIEW"
  | "AUTHOR_APPROVAL_REQUIRED" | "MERGE_SUGGESTED" | "DUPLICATE" | "KEEP_ARCHIVED" | "FAILED" | "APPROVED";
export type PresetId = "ECONOMY" | "BALANCED" | "ADVANCED" | "PREMIUM" | "CUSTOM";
export type Options = Record<string, string | number | boolean>;

/** What the worker reported next to its draft. */
export type AiReport = {
  action: string; preset: string; aiModel: string; effort: string; reportedModel?: string; wordsBefore?: number; wordsAfter?: number; outcome: string; seoTitle: string; metaDescription: string;
  internalLinks: string[]; changes: { what: string; why: string }[]; checks: { what: string; result: string; method: "RUN" | "DOCS" | "CALCULATED" | "NOT_RUN" }[];
  /** Missing on drafts from before the separate check existed. */
  claims?: { claim: string; support: string; status: "SUPPORTED" | "UNCERTAIN" | "CHANGING" | "HIGH_STAKES" }[];
  visuals?: { id: string; type: string; title: string; shown: boolean; problems: string[]; text: string[] }[]; usedNotes?: boolean;
  sources: { title: string; url: string; date?: string }[]; quality: { aspect: string; note: string }[];
  /** Missing on drafts from before 29 Dec 2026. */
  leftOut?: string[]; humanNeeded?: string;
  concerns: string[]; authorQuestions: string[]; mergeWith: string; warnings: string[];
};

export type Preset = {
  id: PresetId; label: string; model: string; effort: string; use: string; workload: string;
  billed: boolean; connected: boolean; available: boolean; addedAt: string | null; lastOkAt: string | null; lastContactAt: string | null; lastError: string; averageMinutes: number | null;
};
export type SavedPreset = { id: string; name: string; preset: PresetId; options: Options };
export type StudioSettings = {
  state: "PAUSED" | "RUNNING" | "COMPLETED"; stateNote: string; preset: PresetId; options: Options; batchSize: number;
  order: "VIEWS" | "NEWEST" | "IMPROVE_FIRST"; campaignDays: number; slots: string[]; weekdays: number[]; dailyCap: number; savedPresets: SavedPreset[]; duplicatesFirst: boolean;
};
export type PublishingSettings = { locked: boolean; automation: boolean; perDay: number; maxPerDay: number; times: string[]; weekdays: number[]; minGap: number; spreadCategories: boolean; spreadAuthors: boolean; changedAt?: string };

/** One cloud run. `contact` says whether Claude has really reported back: an accepted start is not a result. */
export type Run = {
  _id: string; preset: PresetId; trigger: "MANUAL" | "SCHEDULE" | "TEST"; state: "STARTING" | "RUNNING" | "FINISHED" | "FAILED"; active: boolean; contact: "MADE" | "WAITING" | "NEVER";
  jobLimit: number; chosen: number; claimed: number; done: number; failed: number; skipped: number; drafts: number; stopRequested: boolean;
  sessionUrl: string; errorCode: string; error: string; action: string; retryable: boolean; summary: string; startedAt: string; firstContactAt?: string; lastContactAt?: string; finishedAt?: string;
};
export type RunDetail = Run & { jobs: Pick<Job, "_id" | "blog" | "title" | "state" | "outcome" | "error" | "attempts" | "startedAt" | "finishedAt">[] };

/** Blogs confirmed with one tap, or one time slot of the campaign. Runs by itself in groups of up to five. */
export type Batch = {
  _id: string; kind: "MANUAL" | "CAMPAIGN" | "TOPICS"; state: "PREPARING" | "ACTIVE" | "PAUSED" | "DONE" | "CANCELLED"; slotId?: string; day?: string; total: number; runs: number; note: string;
  createdAt: string; startedAt?: string; finishedAt?: string; waiting: number; working: number; done: number; failed: number; cancelled: number; drafts: number;
};
export type BatchDetail = Batch & { jobs: Pick<Job, "_id" | "blog" | "title" | "state" | "outcome" | "error" | "attempts" | "startedAt" | "finishedAt">[] };
export type BatchScope = "SELECTED" | "WAITING" | "BLOGS" | "NEXT";
export type BatchRequest = { scope: BatchScope; count?: number; ids?: string[]; preset?: PresetId; action?: string; options?: Options; paragraph?: string };
export type BatchPreview = {
  count: number; runs: number; presets: { id: PresetId; label: string; model: string; effort: string; available: boolean; count: number }[]; excluded: { why: string; count: number }[];
  sample: string[]; minutes: number | null; measured: boolean; onlyCompared: number;
};
/** When something starts next, and in plain words why not earlier. */
export type Outlook = { nextCheckAt: string | null; slotAt: string | null; startsAt: string | null; reason: string };
export type CampaignInput = { campaignDays?: number; slots?: string[]; weekdays?: number[]; dailyCap?: number; startDate?: string; at?: "NOW" | "SLOT"; restart?: boolean };
export type CampaignPreview = {
  config: { days: number; slots: string[]; weekdays: number[]; cap: number }; left: number; inBatches: number; planned: number; unplaced: number; first: string; last: string;
  days: { day: string; count: number; slots: { time: string; count: number }[] }[]; warnings: string[]; minutesPerBlog: number | null;
};

export type TopicBrief = {
  subject: string; audience: string; language: string; location: string; format: string; visual: string; timeRange: string; preset: string; notes: string; sources: string[];
  media: { url: string; alt: string; credit: string; licence: string }[]; mediaApproved: boolean;
};
export type Topic = {
  _id: string; kind: "SEARCH" | "IDEA"; origin: "OWN" | "NOTES" | "DISCOVERED"; state: "SUGGESTED" | "SHORTLISTED" | "DISMISSED" | "MERGED" | "QUEUED" | "WORKING" | "NEEDS_INFO" | "DRAFTED" | "FAILED" | "DONE";
  title: string; pitch: string; brief: Partial<TopicBrief>; webCheck: "DONE" | "PENDING" | "NONE"; searchedAt?: string; pages: { title: string; url: string }[];
  nearest: { title: string; where: string; difference: string }[]; overlap: { title: string; where: string; slug: string; score: number }[];
  question: string; contribution: string; evidence: string[]; illustration: string; ask: string[]; answers: string; note: string; blog?: string; createdAt: string;
  job: { _id: string; state: Job["state"]; stage: string } | null; blogStatus: string | null;
};
export type TopicGroup = "new" | "shortlist" | "working" | "drafted" | "closed";
export type TopicChoices = Record<"language" | "format" | "visual" | "timeRange", Record<string, string>>;
export type TopicList = { group: TopicGroup; counts: Record<TopicGroup, number>; ideas: Topic[]; searches: Topic[]; total: number; page: number; pages: number; choices: TopicChoices };

/** The part of the studio that changes from minute to minute. Small, so it can be asked often. */
export type Live = {
  now: string; state: StudioSettings["state"]; stateNote: string; pauseAfterRun: boolean; status: "WORKING" | "PAUSED" | "COMPLETED" | "WAITING" | "IDLE";
  waitUntil: string | null; next: Outlook; batches: Batch[]; canResume: boolean; campaignStartedAt: string | null; run: Run | null; lastRun: Run | null;
  current: { _id: string; blog: string; title: string; action: string; stage: string; startedAt: string; attempts: number } | null;
  queue: { queued: number; running: number; failed: number; byPreset: Partial<Record<PresetId, number>> };
  doneToday: number; lastContactAt: string | null; schedulerAt: string | null; publishing: { locked: boolean; automation: boolean };
};
export type StudioState = {
  settings: StudioSettings; publishing: PublishingSettings; presets: Preset[]; ready: boolean; publicBlogs: number;
  progress: Record<"queued" | "processing" | "pending" | "excluded" | "readyForReview" | "improvedOpen" | "total" | "remaining" | "improved" | "partlyImproved" | "duplicates" | "mergeCandidates" | "needsAuthor" | "technicalReview" | "unsuitable" | "failed" | "approved" | "assessed", number>;
  review: Record<"toRead" | "read" | "approved" | "scheduled" | "published", number>;
  campaign: {
    startedAt: string | null; endsAt: string | null; day: number; daysLeft: number; dailyTarget: number; remaining: number; doneToday: number; inBatches: number; percent: number;
    ratePerDay: number | null; projectedDays: number | null; estimatedAt: string | null; ceiling: number | null; bottleneck: string;
  };
  averageMinutes: number | null; lastSuccessAt: string | null; lastGoodRunAt: string | null; eligible: number; waiting: number; reassess: number;
  choices: Record<"actions" | "style" | "language" | "length" | "audience" | "visual" | "flags", Record<string, string>> & { brief: TopicChoices };
};
export type Job = {
  _id: string; blog: string; slug: string; title: string; action: string; actionLabel: string; preset: PresetId; source: "MANUAL" | "CAMPAIGN"; priority: number;
  state: "QUEUED" | "IN_PROGRESS" | "DONE" | "FAILED" | "CANCELLED"; attempts: number; stage: string; outcome?: string; error: string; notBefore: string;
  createdAt: string; startedAt?: string; finishedAt?: string;
};
export type StudioEvent = { _id: string; at: string; level: "info" | "warning" | "error"; text: string; blog?: string };

export type AddJobs = {
  ids?: string[]; next?: number; all?: boolean; action?: string; preset?: PresetId; options?: Options; paragraph?: string; priority?: number; startNow?: boolean;
};

export type Overview = {
  articles: { total: number; public: number; publicWithIssues?: number; archived: number };
  editorial: { drafts: number; approved: number; pendingReview: number; duplicates: number; mergeOpportunities: number };
  people: { authors: number; members: number };
  engagement: { views: number; likes: number; comments: number; allViews: number };
  top: { _id: string; slug: string; title: string; views: number }[];
  improvedPerDay: { day: string; count: number }[];
  events: StudioEvent[];
};
export type AuthorRow = {
  id: string; name: string; userName: string; articles: number; public: number; archived: number; drafts: number; awaitingAuthor: number;
  views: number; likes: number; comments: number; first: string; latest: string;
};
type AuthorArticle = { _id: string; slug: string; title: string; statusGroup: StatusGroup; editorial: EditorialStatus; draft: "DRAFT" | "APPROVED" | null; views: number; createdAt: string };
export type AuthorDetail = AuthorRow & {
  bio: string; joined: string | null; role: string; months: { month: string; count: number }[];
  pending: (AuthorArticle & { note: string })[]; articlesList: AuthorArticle[];
  history: { _id: string; blog: string; version: number; state: string; source: string; title: string; createdAt: string }[];
};
export type HealthItem = { _id: string; slug: string; title: string; detail?: string };
export type SiteHealth = {
  publicArticles: number; checks: { key: string; label: string; items: HealthItem[] }[];
  redirects: { total: number; working: number; list: { from: string; to: string; ok: boolean }[] };
  emptyCategories: string[]; categories: { name: string; count: number }[]; unanalysed: number;
};
export type LiveHealth = { checkedAt: string; site: string; checks: { label: string; ok: boolean; detail: string }[] };

export type PublishCandidate = { blog: string; version: number; title: string; slug: string; author: string; statusGroup: StatusGroup; approvedAt: string | null; note: string };
export type PublishRecord = { _id: string; state: string; reason: string; createdAt: string; total: number; done: number; undone: number; failed: { slug: string; error: string }[] };
export type PublishItem = { blog: string; slug: string; url: string; oldTitle: string; title: string; author: string; from: StatusGroup; version?: number; errors: string[]; warnings: string[]; words: number };
export type PublishPreview = { batchId: string | null; items: PublishItem[]; ready: number; blocked: number; authors: string[]; publicBefore: number; publicAfter: number };
export type PublishProgress = { total: number; left: number; done: number; failed: { slug: string; error: string }[] };

export type ReviewGroup = "ready" | "partial" | "technical" | "author" | "overlap" | "approved";
export type ReviewRow = { _id: string; slug: string; title: string; category: string; statusGroup: StatusGroup; editorial: EditorialStatus; note: string; at: string | null; draft: "DRAFT" | "APPROVED" | null; readAt: string | null; scheduledAt: string | null; views: number; priority: number; questions: number; evidence: number; highStakes: boolean; sources: number; visuals: number; isNew: boolean };
export type ReviewNeed = "questions" | "evidence" | "clear" | "priority" | "new";
export type ReviewList = { group: ReviewGroup; counts: Record<ReviewGroup, number>; needs: Record<ReviewNeed, number>; categories: { name: string; count: number }[]; ids: string[]; total: number; page: number; pages: number; rows: ReviewRow[] };
export type Decision = "TECHNICAL" | "AUTHOR" | "DUPLICATE" | "MERGE" | "PARTIAL" | "READY" | "UNSUITABLE" | "PENDING";

export type BlogBulkAction = "PRIORITY" | "PRESET" | "EXCLUDE" | "INCLUDE" | "REVIEW" | "APPROVE";
export type BlogBulk = { action: BlogBulkAction; ids: string[]; value?: number | string; checklist?: string[]; note?: string };
export type BlogBulkPreview = { changes: number; sample: string[]; skipped: { slug: string; title: string; why: string }[]; skippedTotal: number; checklist?: Record<string, string> };

export type Slot = { _id: string; blog: string; plan: string; at: string; state: "SCHEDULED" | "PUBLISHING" | "PUBLISHED" | "FAILED" | "CANCELLED"; title: string; slug: string; category: string; author: string; error: string; batch: string | null; finishedAt: string | null; missed: boolean };
export type ApprovedBlog = { blog: string; version: number; title: string; slug: string; category: string; author: string; statusGroup: StatusGroup; views: number; approvedAt: string | null; redirectTo: string };
export type Planner = { settings: PublishingSettings; today: string; publicBlogs: number; slots: Slot[]; unscheduled: ApprovedBlog[]; history: Slot[] };
export type PlanConfig = Pick<PublishingSettings, "perDay" | "maxPerDay" | "times" | "weekdays" | "minGap" | "spreadCategories" | "spreadAuthors">;
export type PlanItem = ApprovedBlog & { at: string };
export type Proposal = { items: PlanItem[]; unplaced: number; available: number; days: number; from: string | null; to: string | null; config: PlanConfig };

export type Analytics = {
  days: { day: string; done: number; target: number | null; approved: number; published: number }[]; outcomes: { name: string; count: number }[];
  presets: { preset: PresetId; count: number; minutes: number | null }[]; categories: { name: string; total: number; assessed: number }[];
  runs: { total: number; finished: number; failed: number; drafts: number; minutes: number; reasons: { name: string; count: number }[] };
  usage: { days: number; runs: number; countedRuns: number; calls: number; bytesOut: number; bytesIn: number; checks: number; retriedBlogs: number; retriedRuns: number; seconds: number; firebaseUsd: number; assumptions: string; unknown: string[] };
};
export type Check = { label: string; ok: boolean | null; detail: string };

const ROOT = "/api/admin/editorial";
const LONG = { timeout: 120_000 };
type Message = { message: string };
// `signal` lets React Query stop a request whose answer nobody needs any more.
const get = <T,>(path: string, params?: object, signal?: AbortSignal) => api.get<T>(ROOT + path, { params, signal }).then((r) => r.data);
const post = <T = Message,>(path: string, body: object = {}) => api.post<T>(ROOT + path, body, LONG).then((r) => r.data);

export const editorialApi = {
  live: (signal?: AbortSignal) => get<Live>("/live", undefined, signal),
  state: (signal?: AbortSignal) => get<StudioState>("/state", undefined, signal),
  analytics: (days: number, signal?: AbortSignal) => get<Analytics>("/analytics", { days }, signal),
  saveSettings: (body: Partial<StudioSettings>) => api.patch<Message>(`${ROOT}/settings`, body).then((r) => r.data),
  savePreset: (body: { name: string; preset: PresetId; options: Options }) => api.post<Message>(`${ROOT}/presets`, body).then((r) => r.data),
  deletePreset: (id: string) => api.delete<Message>(`${ROOT}/presets/${id}`).then((r) => r.data),
  connect: (preset: PresetId, body: { url: string; token: string; label?: string; model?: string; effort?: string }) =>
    api.put<Message>(`${ROOT}/connection/${preset}`, body).then((r) => r.data),
  disconnect: (preset: PresetId) => api.delete<Message>(`${ROOT}/connection/${preset}`).then((r) => r.data),
  check: (preset: PresetId) => post<{ checks: Check[] }>(`/connection/${preset}/check`),
  testRun: (preset: PresetId) => post(`/connection/${preset}/check`, { start: true }),
  control: (action: "start" | "resume" | "pause" | "pauseAfterBatch" | "stopRun" | "endRun" | "recover" | "retryFailed" | "cancelPending", body: CampaignInput = {}) => post(`/control/${action}`, body),
  run: (body: { preset?: PresetId; count?: number; ids?: string[] }) => post("/run", body),
  batchPreview: (body: BatchRequest, signal?: AbortSignal) => api.post<BatchPreview>(`${ROOT}/batches/preview`, body, { ...LONG, signal }).then((r) => r.data),
  startBatch: (body: BatchRequest & { confirm: number }) => post<Message & { batch: string; total: number }>("/batches", body),
  batches: (signal?: AbortSignal) => get<{ batches: Batch[] }>("/batches", undefined, signal),
  batch: (id: string, signal?: AbortSignal) => get<BatchDetail>(`/batches/${id}`, undefined, signal),
  batchAction: ({ id, action }: { id: string; action: "pause" | "resume" | "cancel" | "retry" }) => post(`/batches/${id}/${action}`),
  campaignPreview: (body: CampaignInput, signal?: AbortSignal) => api.post<CampaignPreview>(`${ROOT}/campaign/preview`, body, { ...LONG, signal }).then((r) => r.data),

  topics: (params: { group?: string; page?: number }, signal?: AbortSignal) => get<TopicList>("/topics", params, signal),
  createTopic: (body: { origin: "OWN" | "NOTES"; title: string; brief: Partial<TopicBrief> }) => post<Message & { _id: string; overlap: Topic["overlap"] }>("/topics", body),
  searchTopics: (brief: Partial<TopicBrief>) => post("/topics/search", { brief }),
  updateTopic: ({ id, ...body }: { id: string; title?: string; brief?: Partial<TopicBrief>; answers?: string }) => api.patch<Message>(`${ROOT}/topics/${id}`, body).then((r) => r.data),
  topicAction: ({ id, action, into }: { id: string; action: "shortlist" | "dismiss" | "merge"; into?: string }) => post(`/topics/${id}/${action}`, { into }),
  draftTopics: (body: { ids: string[]; preset?: PresetId; sameAnyway?: boolean }) => post("/topics/draft", { ...body, confirm: body.ids.length }),
  retryRun: (id: string) => post(`/runs/${id}/retry`),

  jobs: (params: { state?: string; blog?: string; page?: number }, signal?: AbortSignal) => get<{ jobs: Job[]; total: number; page: number; pages: number }>("/jobs", params, signal),
  bulkJobs: (body: { action: "cancel" | "retry" | "priority" | "preset"; ids: string[]; value?: number | string }) => post("/jobs/bulk", body),
  addJobs: (body: AddJobs) => api.post<Message & { added: number; skipped: { slug: string; why: string }[] }>(`${ROOT}/jobs`, body, LONG).then((r) => r.data),
  updateJob: (id: string, body: { action?: "cancel" | "retry"; priority?: number }) => api.patch<Message>(`${ROOT}/jobs/${id}`, body).then((r) => r.data),
  runs: (params: { state?: string; preset?: string; trigger?: string; page?: number }, signal?: AbortSignal) => get<{ runs: Run[]; total: number; page: number; pages: number }>("/runs", params, signal),
  runDetail: (id: string) => get<RunDetail>(`/runs/${id}`),
  events: (params: { level?: string; page?: number }, signal?: AbortSignal) => get<{ events: StudioEvent[]; total: number; page: number; pages: number }>("/events", params, signal),

  review: (params: { group?: string; search?: string; page?: number; need?: string; category?: string; sort?: string }, signal?: AbortSignal) => get<ReviewList>("/review", params, signal),
  decide: (id: string, body: { decision: Decision; note?: string; mergeWith?: string }) => post(`/review/${id}/decide`, body),
  markRead: (rid: string, read: boolean) => post(`/revisions/${rid}/read`, { read }),
  bulkPreview: (body: BlogBulk) => post<BlogBulkPreview>("/articles/bulk", body),
  bulkApply: (body: BlogBulk, confirm: number) => post<Message & { changed: number; failed: { title: string; why: string }[] }>("/articles/bulk", { ...body, dryRun: false, confirm }),

  planner: (signal?: AbortSignal) => get<Planner>("/planner", undefined, signal),
  savePlanner: (body: Partial<PlanConfig>) => api.patch<Message>(`${ROOT}/planner/settings`, body).then((r) => r.data),
  setLock: (locked: boolean, confirm?: string) => post("/planner/lock", { locked, confirm }),
  setPublishing: (on: boolean) => post("/planner/automation", { on }),
  propose: (body: Partial<PlanConfig> & { startDate: string; count?: number; ids?: string[] }) => post<Proposal>("/planner/propose", body),
  confirmPlan: (items: { blog: string; at: string }[]) => post<Message & { planned: number }>("/planner/confirm", { items, confirm: items.length }),
  movePlan: (body: { ids?: string[]; plan?: string; at?: string; days?: number }) => post("/planner/move", body),
  cancelPlan: (body: { ids?: string[]; plan?: string }) => post("/planner/cancel", body),
  setStatus: (id: string, status: EditorialStatus, note = "") => api.patch<Message>(`${ROOT}/articles/${id}/status`, { status, note }).then((r) => r.data),

  overview: () => get<Overview>("/overview"),
  authors: () => get<AuthorRow[]>("/authors"),
  author: (id: string) => get<AuthorDetail>(`/authors/${id}`),
  siteHealth: () => get<SiteHealth>("/site-health"),
  liveHealth: () => api.post<LiveHealth>(`${ROOT}/site-health/live`, {}, LONG).then((r) => r.data),

  publishList: () => get<{ maxBatch: number; candidates: PublishCandidate[]; history: PublishRecord[] }>("/publish"),
  publishPreview: (ids: string[], reason: string) => api.post<PublishPreview>(`${ROOT}/publish/preview`, { ids, reason }, LONG).then((r) => r.data),
  publishApply: (id: string, confirm: number) => api.post<PublishProgress>(`${ROOT}/publish/${id}/apply`, { confirm }, LONG).then((r) => r.data),
  publishUndo: (id: string) => api.post<{ left: number; undone: number; failed: { slug: string; error: string }[] }>(`${ROOT}/publish/${id}/undo`, {}, LONG).then((r) => r.data),
};

// Unlike the rest of the site's dates, everything the queue records is real UTC. The studio
// always shows Indian time, because the time slots are Indian time.
const stamp = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
export const formatTime = (iso?: string | null) => (iso ? stamp.format(new Date(iso)) : "Never");
/** The studio's address for a section, for example studioHref("library", "status=ARCHIVED"). */
export const studioHref = (tab: string, query = "") => `/admin/ai-editorial?tab=${tab}${query ? `&${query}` : ""}`;
const dateOnly = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
export const formatDay = (iso?: string | null) => (iso ? dateOnly.format(new Date(iso)) : "Not set");
export function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min${m < 10 ? ` ${s % 60} s` : ""}` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
export function timeAgo(iso?: string | null): string {
  if (!iso) return "Never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  return m < 1440 ? `${Math.round(m / 60)} h ago` : formatTime(iso);
}
