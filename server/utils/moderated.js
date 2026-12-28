const logger = require("./Logging/logs");
const { BlogLifecycleError } = require("./blogLifecycle");

// Wraps a handler: refusals from the review service and the publishing lock keep their status and
// their readable message, everything else is a plain 500 without details.
const moderated = (handler) => async (req, res) => {
  try {
    await handler(req, res);
  } catch (e) {
    if (res.headersSent) return;
    if (e?.name === "ModerationError" || e instanceof BlogLifecycleError) return res.status(e.statusCode).json({ error: e.code, message: e.message });
    if (e?.name === "CastError") return res.status(400).json({ message: "Invalid address." });
    if (e?.name === "VersionError") return res.status(409).json({ message: "This was changed in the meantime. Try again." });
    logger.error("moderation: " + (e?.message || e));
    res.status(500).json({ message: "Something went wrong. Please try again." });
  }
};

module.exports = { moderated };
