// The global publishing lock. While it is on, nothing new becomes public: no draft, no
// restored article, no member submission, no planned entry. It is on unless the owner has
// switched it off by hand, and nothing in the project ever switches it off by itself.
// Taking something out of public view, undoing a publication and going back to an earlier
// text of a public article stay possible.
const isLocked = (settings) => settings?.publishing?.locked !== false;

async function assertPublishingOpen() {
  // Loaded here, because the Blog model needs this file.
  const settings = await require("../models/EditorialSettings").findOne({ key: "main" }).lean();
  if (!isLocked(settings)) return;
  const { BlogLifecycleError } = require("./blogLifecycle");
  throw new BlogLifecycleError(423, "publishing_locked", "Publishing is locked, so nothing was made public. You can unlock it in the Publishing Planner.");
}

module.exports = { isLocked, assertPublishingOpen };
