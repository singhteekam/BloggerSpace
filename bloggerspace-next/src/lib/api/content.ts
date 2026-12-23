import { isAxiosError } from "axios";
import { api } from "./client";
import type { AiReport, EditorialStatus } from "./editorial";
import type { ContentOrigin } from "@/types/blog";

// Typed client for /api/admin/content (server/routes/Admin/contentRoute.js).

export type Classification = "KEEP" | "IMPROVE" | "MERGE" | "HOLD" | "REVIEW";
export type StatusGroup = "PUBLISHED" | "ARCHIVED" | "DRAFT" | "IN_REVIEW" | "DISCARDED";
export type LabelSource = "RULE" | "ASSISTANT" | "ADMIN" | null;
export type Issue = { code: string; severity: "high" | "medium" | "low"; count: number; detail: string };
export type Similar = { slug: string; title: string; kind: "TEXT" | "TOPIC"; score: number };

export type ArticleRow = {
  _id: string; blogId: number; slug: string; title: string; category: string; author: string;
  status: string; statusGroup: StatusGroup; createdAt: string; lastUpdatedAt: string; views: number;
  contentOrigin: ContentOrigin | null;
  classification: Classification; classificationSource: LabelSource; classificationReason: string;
  recommendedAction: string; mergeInto: string;
  score: number | null; scorePoints: number; scoreAssessed: number;
  words: number | null; codeBlocks: number | null; issues: Issue[]; similar: Similar[]; duplicate: boolean;
  analyzedAt: string | null; reviewedAt: string | null; improvedAt: string | null; approved: boolean;
  draft: "DRAFT" | "APPROVED" | null;
  readAt: string | null; excluded: boolean; priority: number; preset: string; scheduledAt: string | null;
  editorial: EditorialStatus; editorialNote: string; editorialAt: string | null; authorId: string;
};

export type Summary = {
  cards: Record<
    "total" | "published" | "archived" | "drafts" | "keep" | "improve" | "duplicates" | "pendingReview" | "approved" | "improved" | "openIssues",
    number
  >;
  classifications: Record<Classification, { total: number; published: number }>;
  issues: { code: string; articles: number }[];
  categories: { name: string; count: number }[];
  authors: { name: string; count: number }[];
  tags: { name: string; count: number }[];
  unanalysed: number; unlabelled: number; privateDrafts: number;
  dimensions: { key: string; label: string; max: number }[];
};

export type Filters = {
  search?: string; status?: string; classification?: string; category?: string; author?: string; tag?: string;
  issue?: string; flag?: string; editorial?: string; wordsMin?: string; wordsMax?: string; viewsMin?: string; viewsMax?: string; since?: string; until?: string;
  sort?: string; dir?: string; page?: number; limit?: number;
};

export type ScorePart = {
  key: string; label: string; max: number; points: number | null; reason: string;
  source: "REVIEWER" | "MEASURED" | "NEEDS_REVIEW";
};
export type RevisionState = "DRAFT" | "APPROVED" | "PUBLISHED" | "SUPERSEDED" | "SNAPSHOT";
export type RevisionMeta = {
  _id: string; version: number; state: RevisionState;
  source: "ORIGINAL" | "EXTERNAL_EDIT" | "EDITOR" | "IMPORT" | "ROLLBACK" | "AI_WORKER";
  title: string; ai: AiReport | null; note: string; aiAssisted: boolean; readAt: string | null; createdAt: string; createdBy: string; publishedAt: string | null;
  approval: { by: string; at: string; note: string } | null; isLive: boolean; stale: boolean;
};

export type ArticleDetail = {
  article: {
    _id: string; blogId: number; slug: string; title: string; category: string; tags: string[]; status: string;
    createdAt: string; lastUpdatedAt: string; views: number; author: { fullName: string; userName: string } | null;
    contentOrigin: ContentOrigin | null; archive: { reason?: string; archivedAt?: string; redirectTo?: string } | null;
    html: string; previewHtml: string; contentHash: string; sharesAddressWith: string | null;
  };
  review: {
    classification: Classification; source: LabelSource; reason: string; recommendedAction: string; mergeInto: string;
    notes: { text: string; byName: string; at: string }[]; reviewedAt: string | null;
    score: { parts: ScorePart[]; points: number; assessed: number; total: number | null };
    approval: { by: string; at: string; note: string; current: boolean } | null;
    editorial: { status: EditorialStatus; at?: string; note?: string; mergeWith?: string };
  };
  signals: { words: number; codeBlocks: number; issues: Issue[]; similar: Similar[]; unavailableLinks: string[] };
  draft: (RevisionMeta & { html: string; category: string; tags: string[] }) | null;
  revisions: RevisionMeta[];
  latestVersion: number;
  checklist: Record<string, string>;
};

type Change = { name: string; before: number; after: number };
type Slim = { _id: string; slug: string; title: string; classification: Classification; views: number };
export type BulkPreview = {
  bulkId: string; action: "ARCHIVE" | "RESTORE"; reason: string; skipped: number;
  report: {
    selected: number; publicBefore: number; publicAfter: number; unanalysedRemaining: number;
    needsReview: { total: number; sample: Slim[] };
    brokenLinks: { articles: number; links: number; sample: { slug: string; title: string; broken: number; total: number }[] };
    categories: Change[]; emptyCategories: string[]; authors: Change[]; emptyProfiles: string[];
    navigation: { page: string; before: string; after: string }[];
    sitemap: { before: number; after: number };
    redirects: { from: string; to: string }[];
    views: { selected: number; total: number };
  };
};
/** An exact archive list made outside the site. The server refuses it unless it covers every public article. */
export type ArchivePlan = { archive: { id: string; slug: string; newSlug?: string; redirectTo?: string }[]; keep: { id: string; slug: string }[] };
export type BulkProgress = { total: number; left: number; done: number; failed: { slug: string; error: string }[] };
export type BulkRecord = { _id: string; action: "ARCHIVE" | "RESTORE"; state: string; reason: string; createdAt: string; total: number; done: number; failed: number };

export type ImportResult = {
  slug: string; title: string; file: string; isNew: boolean; errors: string[]; warnings: string[];
  words: number; codeBlocks: number; saved: boolean; version?: number; blogRef?: string;
};
export type ImportReport = { dryRun: boolean; results: ImportResult[]; ready: number; rejected: number; saved: number };
export type ImportPayload = { articles?: unknown[]; files?: { name: string; text: string }[] };
export type LabelReport = { accepted: number; counts: Record<string, number>; skipped: { slug: string; why: string }[]; skippedTotal: number };

export type ReviewUpdate = {
  classification?: Classification; reason?: string; mergeInto?: string; note?: string; approve?: boolean;
  scores?: Record<string, { points: number | null; reason: string }>;
};
export type DraftPayload = {
  title: string; category: string; tags: string[]; html: string; note: string; aiAssisted: boolean; baseHash: string; latestVersion: number;
};

const ROOT = "/api/admin/content";
const LONG = { timeout: 120_000 };
type Message = { message: string };

export const contentApi = {
  summary: () => api.get<Summary>(`${ROOT}/summary`).then((r) => r.data),
  articles: (params: Filters, signal?: AbortSignal) =>
    api.get<{ articles: ArticleRow[]; total: number; page: number; pages: number }>(`${ROOT}/articles`, { params, signal }).then((r) => r.data),
  matchingIds: (params: Filters) =>
    api.get<{ ids: string[]; published: number; archived: number }>(`${ROOT}/articles/ids`, { params }).then((r) => r.data),
  inventory: (params: Filters & { format: "csv" | "json" }) =>
    api.get<Blob>(`${ROOT}/inventory`, { params, responseType: "blob", ...LONG }).then((r) => r.data),
  inventoryOf: (ids: string[], format: "csv" | "json") =>
    api.post<Blob>(`${ROOT}/inventory`, { ids }, { params: { format }, responseType: "blob", ...LONG }).then((r) => r.data),
  detail: (id: string) => api.get<ArticleDetail>(`${ROOT}/articles/${id}`).then((r) => r.data),
  revision: (rid: string) =>
    api.get<{ version: number; title: string; html: string }>(`${ROOT}/revisions/${rid}`).then((r) => r.data),

  analyse: (after?: string) =>
    api.post<{ analysed: number; next: string | null }>(`${ROOT}/analyse`, { after }, LONG).then((r) => r.data),
  compareAll: () => api.post<Message>(`${ROOT}/analyse/compare`, {}, LONG).then((r) => r.data),
  importLabels: (labels: unknown[], dryRun: boolean) =>
    api.post<LabelReport>(`${ROOT}/labels/import`, { labels, dryRun }, LONG).then((r) => r.data),

  updateReview: (id: string, body: ReviewUpdate) => api.patch<Message>(`${ROOT}/articles/${id}/review`, body).then((r) => r.data),
  separateAddress: (id: string, slug: string) => api.patch<Message>(`${ROOT}/articles/${id}/address`, { slug }).then((r) => r.data),
  saveDraft: (id: string, body: DraftPayload) =>
    api.post<Message & { version: number; warnings: string[] }>(`${ROOT}/articles/${id}/drafts`, body).then((r) => r.data),
  approve: (rid: string, body: { checklist: string[]; note: string }) =>
    api.post<Message>(`${ROOT}/revisions/${rid}/approve`, body).then((r) => r.data),
  publish: (rid: string, restore: boolean) => api.post<Message>(`${ROOT}/revisions/${rid}/publish`, { restore }).then((r) => r.data),
  rollback: (rid: string, note: string) => api.post<Message>(`${ROOT}/revisions/${rid}/rollback`, { note }).then((r) => r.data),
  discardDraft: (rid: string, note = "") => api.post<Message>(`${ROOT}/revisions/${rid}/discard`, { note }).then((r) => r.data),

  bulkPreview: (body: { action: "ARCHIVE" | "RESTORE"; ids?: string[]; undoOf?: string; plan?: ArchivePlan; reason: string }) =>
    api.post<BulkPreview>(`${ROOT}/bulk/preview`, body, LONG).then((r) => r.data),
  bulkApply: (id: string, confirm: number) => api.post<BulkProgress>(`${ROOT}/bulk/${id}/apply`, { confirm }, LONG).then((r) => r.data),
  bulkHistory: () => api.get<BulkRecord[]>(`${ROOT}/bulk`).then((r) => r.data),

  exportArticles: (ids: string[]) => api.post<{ articles: unknown[] }>(`${ROOT}/export`, { ids }, LONG).then((r) => r.data),
  importArticles: (body: ImportPayload, dryRun: boolean) =>
    api.post<ImportReport>(`${ROOT}/import`, { ...body, dryRun }, LONG).then((r) => r.data),
};

export function apiMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  return (isAxiosError(error) && (error.response?.data as Partial<Message> | undefined)?.message) || fallback;
}

export function downloadFile(name: string, data: Blob | string, type = "application/json") {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
