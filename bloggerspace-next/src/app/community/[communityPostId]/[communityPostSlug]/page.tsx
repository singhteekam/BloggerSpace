import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import type { CommunityPost } from "@/lib/api/community";
import { getOrNull, pathParam } from "@/lib/api/public-fetch";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { htmlToText } from "@/lib/utils/html";
import { CommunityPostView } from "./post-view";

type Props = { params: Promise<{ communityPostId: string; communityPostSlug: string }> };

// Never cached: replies must show up at once. The two calls below (metadata and
// page) share one request.
function fetchPost(slug: string) {
  return getOrNull<CommunityPost>(`/api/community/post/${pathParam(slug)}`, { noStore: true });
}

const postPath = (post: CommunityPost) =>
  `/community/${encodeURIComponent(post.communityPostId)}/${encodeURIComponent(post.communityPostSlug)}`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { communityPostSlug } = await params;
  const post = await fetchPost(communityPostSlug);
  if (!post) return { title: "Post not found" };
  return pageMetadata({
    title: post.communityPostTopic,
    description:
      htmlToText(post.communityPostContent ?? "", 160) || "A discussion in the BloggerSpace community.",
    path: postPath(post),
    type: "article",
  });
}

export default async function CommunityPostPage({ params }: Props) {
  const { communityPostId, communityPostSlug } = await params;
  const post = await fetchPost(communityPostSlug);
  if (!post) notFound();

  // Only the slug identifies a post, so any id would show it. Keep one address.
  if (pathParam(communityPostId) !== encodeURIComponent(post.communityPostId)) {
    permanentRedirect(postPath(post));
  }

  return <CommunityPostView initialPost={post} />;
}
