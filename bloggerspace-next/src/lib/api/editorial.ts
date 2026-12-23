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
  action: string; preset: string; aiModel: string; effort: string; outcome: string; seoTitle: string; metaDescription: string;
  internalLinks: string[]; changes: { what: string; why: string }[]; checks: { what: string; result: string; method: "RUN" | "DOCS" | "NOT_RUN" }[];
  sources: { title: string; url: string }[]; quality: { aspect: string; note: string }[];
  concerns: string[]; authorQuestions: string[]; mergeWith: string; warnings: string[];
};

export type Preset = {
  id: PresetId; label: string; model: string; effort: string; use: string; workload: string;
  billed: boolean; connected: boolean; available: boolean; addedAt: string | null; lastOkAt: string | null; lastError: string; averageMinutes: number | null;
};
export type SavedPreset = { id: string; name: string; preset: PresetId; options: Options };
export type StudioSettings = {
  state: "PAUSED" | "RUNNING" | "COMPLETED"; stateNote: string; preset: PresetId; options: Options; batchSize: number; autoTarget: boolean; dailyTarget: number;
  order: "VIEWS" | "NEWEST" | "IMPROVE_FIRST"; timezone: string; hours: { from: number; to: number }; weekends: boolean; campaignDays: number; savedPresets: SavedPreset[];
};
export type StudioState = {
  settings: StudioSettings; presets: Preset[]; ready: boolean;
  status: "WORKING" | "PAUSED" | "COMPLETED" | "WAITING" | "IDLE"; waitUntil: string | null; insideHours: boolean;
  worker: { health: "ONLINE" | "STARTING" | "NEVER_RUN" | "LAST_RUN_FAILED" | "READY"; lastContactAt: string | null; schedulerAt: string | null; lastError: string };
  run: { _id: string; preset: PresetId; trigger: string; startedAt: string; jobLimit: number; claimed: number; done: number; failed: number; sessionUrl: string; stopRequested: boolean } | null;
  current: { _id: string; blog: string; title: string; action: string; stage: string; startedAt: string } | null;
  queue: { queued: number; running: number; failed: number };
  progress: Record<"total" | "remaining" | "improved" | "partlyImproved" | "duplicates" | "mergeCandidates" | "needsAuthor" | "technicalReview" | "unsuitable" | "failed" | "approved" | "assessed", number>;
  campaign: { startedAt: string | null; day: number; daysLeft: number; dailyTarget: number; doneToday: number; percent: number; ratePerDay: number | null; projectedDays: number | null };
  averageMinutes: number | null; lastSuccessAt: string | null; eligible: number;
  choices: Record<"actions" | "style" | "language" | "length" | "audience" | "flags", Record<string, string>>;
};
export type Job = {
  _id: string; blog: string; slug: string; title: string; action: string; actionLabel: string; preset: PresetId; source: "MANUAL" | "CAMPAIGN"; priority: number;
  state: "QUEUED" | "IN_PROGRESS" | "DONE" | "FAILED" | "CANCELLED"; attempts: number; stage: string; outcome?: string; error: string; notBefore: string;
  createdAt: string; startedAt?: string; finishedAt?: string;
};
export type Run = {
  _id: string; preset: PresetId; trigger: "MANUAL" | "SCHEDULE"; state: "STARTING" | "RUNNING" | "FINISHED" | "FAILED"; jobLimit: number; done: number; failed: number;
  sessionUrl: string; error: string; summary: string; startedAt: string; finishedAt?: string;
};
export type StudioEvent = { _id: string; at: string; level: "info" | "warning" | "error"; text: string; blog?: string };

export type AddJobs = {
  ids?: string[]; next?: number; all?: boolean; action?: string; preset?: PresetId; options?: Options; paragraph?: string; priority?: number; startNow?: boolean;
};

export type Overview = {
  articles: { total: number; public: number; archived: number };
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

const ROOT = "/api/admin/editorial";
const LONG = { timeout: 120_000 };
type Message = { message: string };
const get = <T,>(path: string, params?: object) => api.get<T>(ROOT + path, { params }).then((r) => r.data);

export const editorialApi = {
  state: () => get<StudioState>("/state"),
  saveSettings: (body: Partial<StudioSettings>) => api.patch<Message>(`${ROOT}/settings`, body).then((r) => r.data),
  savePreset: (body: { name: string; preset: PresetId; options: Options }) => api.post<Message>(`${ROOT}/presets`, body).then((r) => r.data),
  deletePreset: (id: string) => api.delete<Message>(`${ROOT}/presets/${id}`).then((r) => r.data),
  connect: (preset: PresetId, body: { url: string; token: string; label?: string; model?: string; effort?: string }) =>
    api.put<Message>(`${ROOT}/connection/${preset}`, body).then((r) => r.data),
  disconnect: (preset: PresetId) => api.delete<Message>(`${ROOT}/connection/${preset}`).then((r) => r.data),
  control: (action: "start" | "resume" | "pause" | "stopRun" | "retryFailed" | "cancelPending") => api.post<Message>(`${ROOT}/control/${action}`, {}, LONG).then((r) => r.data),
  run: (body: { preset?: PresetId; count?: number }) => api.post<Message>(`${ROOT}/run`, body, LONG).then((r) => r.data),

  jobs: (params: { state?: string; blog?: string; page?: number }) => get<{ jobs: Job[]; total: number; page: number; pages: number }>("/jobs", params),
  addJobs: (body: AddJobs) => api.post<Message & { added: number; skipped: { slug: string; why: string }[] }>(`${ROOT}/jobs`, body, LONG).then((r) => r.data),
  updateJob: (id: string, body: { action?: "cancel" | "retry"; priority?: number }) => api.patch<Message>(`${ROOT}/jobs/${id}`, body).then((r) => r.data),
  runs: () => get<Run[]>("/runs"),
  events: () => get<StudioEvent[]>("/events"),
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

// Unlike the rest of the site's dates, everything the queue records is real UTC.
const stamp = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export const formatTime = (iso?: string | null) => (iso ? stamp.format(new Date(iso)) : "Never");
export function timeAgo(iso?: string | null): string {
  if (!iso) return "Never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  return m < 1440 ? `${Math.round(m / 60)} h ago` : formatTime(iso);
}
