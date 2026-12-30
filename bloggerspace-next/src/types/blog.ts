export type BlogAuthor = {
  _id: string;
  fullName: string;
  userName?: string;
  email?: string;
  profilePicture?: string;
};

export type BlogReply = {
  _id: string;
  replyCommentContent: string;
  replyCommentUser: BlogAuthor;
  commentLikes: string[];
  createdAt: string;
};

export type BlogComment = {
  _id: string;
  content: string;
  user: BlogAuthor;
  commentLikes: string[];
  commentReplies: BlogReply[];
  createdAt: string;
};

export type ReviewFeedback = {
  ReviewerId?: string;
  ReviewerEmail?: string;
  Feedback: string;
  LastUpdated?: string;
};

export type ReviewRecord = {
  ReviewedBy?: {
    Id?: string;
    Email?: string;
    Role?: string;
  };
  Rating?: number;
  Remarks?: string;
  statusTransition?: string;
  LastUpdatedAt?: string;
};

export type ContentOrigin = "AI_GENERATED" | "AI_ASSISTED";

export type AiUse = "" | "NONE" | "LANGUAGE" | "RESEARCH" | "DRAFTING";
/** What an author tells the reviewers. Never public. */
export type SubmissionNotes = { contribution: string; notes: string; experience: string; sources: string; verified: string; aiUse: AiUse };

export type Blog = {
  resources?: { title: string; description: string; image: string; url: string; provider: string }[];
  _id: string;
  blogId: number;
  slug: string;
  title: string;
  category: string;
  cover?: string;
  tags: string[];
  content: string;
  authorDetails: BlogAuthor;
  status: string;
  blogViews: number;
  blogLikes: { userId: string; likedTime: string }[];
  comments: BlogComment[];
  createdAt: string;
  lastUpdatedAt: string;
  /** How AI was used, when known. Unset = not recorded (NOT "written by hand"). */
  contentOrigin?: ContentOrigin;
  feedbackToAuthor?: ReviewFeedback[];
  reviewedBy?: ReviewRecord[];
  gems?: {
    awarded: boolean;
    authorGems: number;
    reviewerGems?: number;
    reviewerUserId?: string;
    reviewerAwards?: { userId: string; gems: number }[];
  };
};

export type BlogListResponse = {
  blogs: Blog[];
  total: number;
  page: number;
  pages: number;
};
