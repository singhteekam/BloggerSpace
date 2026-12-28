/** Parts of the review inbox. `view` fixes what is shown, otherwise the admin picks it. */
export const SECTIONS = {
  all: { title: "Unified inbox", kind: "", view: "" },
  community: { title: "Community posts", kind: "post,reply", view: "" },
  comments: { title: "Comments and replies", kind: "comment,commentReply", view: "" },
  reviews: { title: "Website reviews", kind: "review", view: "" },
  reported: { title: "Reported content", kind: "", view: "reported" },
  links: { title: "Suspicious links", kind: "", view: "links" },
} as const;
export type SectionKey = keyof typeof SECTIONS;
