import { api } from "./client";
import type { Receipt } from "./moderation";

export type CommentReply = {
  _id: string;
  replyCommentContent: string;
  isAdmin?: boolean;
  replyCommentUser: {
    email: string | null;
    userName: string | null;
    profilePicture?: string;
  };
  commentLikes: string[];
  createdAt: string;
};

export type CommentItem = {
  _id: string;
  content: string;
  userName: string | null;
  profilePicture?: string;
  isAdmin?: boolean;
  commentLikes: string[];
  createdAt: string;
  commentReplies: CommentReply[];
};

export type LikeToggleResponse = {
  liked: boolean;
  likeCount: number;
};

export const interactionsApi = {
  toggleLike: (blogId: string, userId: string) =>
    api.post<LikeToggleResponse>(`/api/blogs/${blogId}/like`, {}, { params: { userId } }),

  getLikeStatus: (blogId: string, userId?: string) =>
    api.get<LikeToggleResponse>(`/api/blogs/${blogId}/likecheck`, { params: userId ? { userId } : {} }),

  saveBlog: (userId: string, payload: { title: string; slug: string; category: string; tags: string[] }) =>
    api.patch<{ message: string }>("/api/users/addtosavedblogs", payload, { params: { userId } }),

  unsaveBlog: (userId: string, slug: string) =>
    api.delete<{ message: string }>(`/api/users/removefromsavedblogs/${slug}`, { params: { userId } }),

  getSavedSlugs: (userId: string) =>
    api.get<{ slug: string }[]>("/api/users/savedblogs", { params: { userId } }),

  // Comments
  getComments: (slug: string) =>
    api.get<CommentItem[]>(`/api/blogs/${slug}/comments`),

  // userId must be in BOTH body (controller reads req.body.userId) AND
  // query params (authenticate middleware reads req.query.userId)
  postComment: (slug: string, userId: string, content: string) =>
    api.post<Receipt>(`/api/blogs/${slug}/comments`, { content, userId }, { params: { userId } }),

  postReply: (slug: string, userId: string, repliedToCommentId: string, replyCommentContent: string) =>
    api.post<Receipt>(`/api/blogs/${slug}/comments/reply`, { repliedToCommentId, replyCommentContent }, { params: { userId } }),

  toggleCommentLike: (slug: string, commentId: string, userId: string) =>
    api.post<{ liked: boolean; likeCount: number }>(`/api/blogs/${slug}/comments/${commentId}/like`, {}, { params: { userId } }),

  toggleReplyLike: (slug: string, commentId: string, replyId: string, userId: string) =>
    api.post<{ liked: boolean; likeCount: number }>(`/api/blogs/${slug}/comments/${commentId}/replies/${replyId}/like`, {}, { params: { userId } }),
};
