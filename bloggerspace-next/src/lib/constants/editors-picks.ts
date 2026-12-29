/**
 * Chosen by hand for the homepage. `note` is a short summary of our own; without one the card
 * shows no text. A blog that is archived disappears from here by itself.
 */
type Pick = { slug: string; note?: string };

/** The first one that is public is the large card. */
export const FEATURED: Pick[] = [
  { slug: "difference-between-kadans-algorithm-and-sliding-window-algorithm", note: "Best days in a row, or the best three days? One set of shop figures shows when each method gives the right answer, and where a loss breaks the usual solution." },
  { slug: "interview-experience-tcs-entry-level-job-for-engineer-first-job-experience-100-genuine-feedback", note: "Mohit Sharma on the TCS technical, managerial and HR rounds, and the questions that came up." },
  { slug: "q27-nodejsyour-api-gets-spammed-with-retries-after-a-failure-how-do-you-implement-idempotency-in-nodejs", note: "The network drops after “Pay”. How the server can recognise the second try." },
  { slug: "how-to-switch-between-two-github-accounts-in-vs-code-in-easiest-way", note: "Being signed in and signing your commits are two different things. Set up both once." },
];

export const EDITORS_PICKS: Pick[] = [
  { slug: "q68-what-are-indexes-in-mongodb-and-how-do-they-affect-performance" },
  { slug: "q306-100-outputbased-coding-scenarios-involving-settimeout-promises-asyncawait-and-the-event-loop" },
  { slug: "q22-nodejs-your-node-app-crashes-on-high-memory-usage-but-only-in-production-what-steps-do-you-take-to-diagnose-this" },
  { slug: "q246-how-does-mongodb-schema-design-affect-performance" },
];
