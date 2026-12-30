/**
 * Chosen by hand for the homepage. `note` is a short summary of our own; without one the card
 * shows no text. A blog that is archived disappears from here by itself.
 */
type Pick = { slug: string; note?: string };

/** Rotate the current cover stories once per day. Only slugs in the public feed qualify. */
export const COVER_STORIES: Pick[] = [
  { slug: "react-usestate-mistakes-state-not-updating", note: "You click once, update the counter three times and only see it go up by one. Follow the value through a render to see why." },
  { slug: "nextjs-canonical-url-inherited-from-layout", note: "A single tag in a shared layout can point every blog back to the homepage. Here’s where to look in the HTML and how to fix it." },
  { slug: "nodejs-async-error-handling-express-mistakes", note: "The request hangs, the server stops or the client gets a false success. Trace the error from the promise back to the route." },
];

/** Supporting blogs and a fallback when none of the cover stories are public. */
export const FEATURED: Pick[] = [
  { slug: "q60-a-user-submits-a-form-but-the-data-isnt-appearing-in-the-database-walk-me-through-how-you-would-debug-this-from-the-frontend-to-the-backend", note: "The page reports success and nothing is there. Cut the road from the button to the database in half, and look in the middle first." },
  { slug: "difference-between-kadans-algorithm-and-sliding-window-algorithm", note: "Best days in a row, or the best three days? One set of shop figures shows when each method gives the right answer, and where a loss breaks the usual solution." },
  { slug: "q236-if-data-is-stored-in-sessionstorage-will-it-stay-or-be-destroyed-when-we-duplicate-a-tab", note: "Duplicate a checkout tab and both windows show the same cart. Change one of them, and the other keeps its old value." },
  { slug: "q27-nodejsyour-api-gets-spammed-with-retries-after-a-failure-how-do-you-implement-idempotency-in-nodejs", note: "The network drops after “Pay”. How the server can recognise the second try." },
  { slug: "how-to-switch-between-two-github-accounts-in-vs-code-in-easiest-way", note: "Being signed in and signing your commits are two different things. Set up both once." },
  { slug: "q235-explain-about-storage-system-in-browser", note: "The theme should follow a reader into every tab. A half-written reply should not. It depends on who needs the data, and for how long." },
];

/** A contributor’s own experience, alongside the lead story. */
export const BESIDE: Pick[] = [{ slug: "interview-experience-tcs-entry-level-job-for-engineer-first-job-experience-100-genuine-feedback" }];

export const EDITORS_PICKS: Pick[] = [
  { slug: "q306-100-outputbased-coding-scenarios-involving-settimeout-promises-asyncawait-and-the-event-loop" },
  { slug: "q68-what-are-indexes-in-mongodb-and-how-do-they-affect-performance" },
  { slug: "q22-nodejs-your-node-app-crashes-on-high-memory-usage-but-only-in-production-what-steps-do-you-take-to-diagnose-this" },
  { slug: "q26-nodejs-you-discover-duplicate-background-jobs-being-triggered-how-would-you-prevent-this-in-a-node-queue-system-like-bull-or-agenda" },
];
