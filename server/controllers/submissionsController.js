// Members: their own submissions and reports. Admins: the review inbox.
const m = require("../services/moderation");
const mail = require("../services/moderationMail");
const { moderated } = require("../utils/moderated");

const page = (req) => Math.min(1000, Math.max(1, parseInt(req.query.page, 10) || 1));
const target = (b = {}) => ({ kind: b.kind, itemId: b.itemId, container: b.container, parentItem: b.parentItem });

exports.mine = moderated(async (req, res) => res.json(await m.mine(req.query.userId, page(req))));
exports.edit = moderated(async (req, res) => res.json(await m.propose(req.query.userId, req.params.id, req.body.revision, req.body)));
exports.withdraw = moderated(async (req, res) => res.json(await m.withdraw(req.query.userId, req.params.id, req.body.revision)));
exports.report = moderated(async (req, res) => res.json(await m.report(req.query.userId, target(req.body), req.body.reason)));
// The start of an edit of a text that was public before reviews existed.
exports.open = moderated(async (req, res) => {
  const s = await m.adopt(target(req.body));
  if (String(s.author) !== String(req.query.userId)) return res.status(404).json({ message: "Not found." });
  res.json({ id: s._id, status: s.status, revision: s.revision });
});

exports.counts = moderated(async (_req, res) => {
  const [c, log] = await Promise.all([m.counts(), mail.mailLog({ state: "FAILED" })]);
  res.json({ ...c, failedMail: log.failed, mailConfigured: log.configured });
});
exports.list = moderated(async (req, res) => res.json(await m.list({ view: String(req.query.view || "waiting"), kind: String(req.query.kind || ""), q: String(req.query.q || ""), page: page(req) })));
exports.detail = moderated(async (req, res) => res.json(await m.detail(req.params.id)));
exports.decide = moderated(async (req, res) => {
  const s = await m.decide(req.query.userId, req.params.id, req.body);
  res.json({ id: s._id, status: s.status, revision: s.revision });
});
// Hides something directly from the public page or the check of existing content.
exports.hide = moderated(async (req, res) => {
  const s = await m.adopt(target(req.body));
  const next = await m.decide(req.query.userId, s._id, { action: "hide", revision: s.revision, note: req.body.note });
  res.json({ id: next._id, status: next.status });
});
exports.scan = moderated(async (_req, res) => res.json(await m.scan()));
exports.mail = moderated(async (req, res) => res.json(await mail.mailLog({ state: String(req.query.state || ""), page: page(req) })));
exports.retryMail = moderated(async (req, res) => ((await mail.retry(req.params.id)) ? res.json({ ok: true }) : res.status(404).json({ message: "This email is not marked as failed any more." })));
