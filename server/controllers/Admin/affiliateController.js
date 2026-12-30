const Catalogue = require("../../models/AffiliateCatalogue");
const {
  publicReads,
  cleanCatalogue,
  mergeReports,
  changes,
  affectedSlugs,
  invalidate,
} = require("../../services/affiliates");
const { assertPublishingOpen } = require("../../utils/publishingLock");
const { sendLifecycleError } = require("../../utils/blogLifecycle");

const read = async (id) =>
  (await Catalogue.findOne({ _id: id }).lean()) ??
  (id === "links" ? { revision: 0, enabled: false, products: [] } : { revision: 0, reports: [] });
const conflict = (res) =>
  res.status(409).json({ message: "This data changed elsewhere. Refresh before saving again." });

function handle(id, write) {
  return async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    try {
      const previous = await read(id);
      const response = (data) => res.json(id === "links" ? { ...data, publicReads: publicReads() } : data);
      if (!write) return response(previous);
      const revision = previous.revision;
      if (req.body?.revision !== revision) return conflict(res);
      let update,
        slugs = [];
      if (id === "links") {
        update = cleanCatalogue(req.body, previous);
        const diff = changes(previous, update);
        if (diff.needsUnlock && !publicReads())
          return res.status(423).json({ message: "Public partner links are disabled on this server." });
        if (diff.needsUnlock) await assertPublishingOpen();
        slugs = await affectedSlugs(diff.affected);
      } else {
        update = { reports: mergeReports(req.body.rows, previous.reports, (await read("links")).products) };
      }
      const result = await Catalogue.findOneAndUpdate(
        { _id: id, revision },
        { $set: update, $inc: { revision: 1 } },
        { upsert: revision === 0, new: true },
      ).lean();
      if (!result) return conflict(res);
      invalidate(slugs);
      return response(result);
    } catch (err) {
      if (sendLifecycleError(err, res)) return;
      if (err.code === 11000) return conflict(res);
      res.status(500).json({ message: "Could not access affiliate settings. Please retry." });
    }
  };
}
module.exports = {
  list: handle("links", false), save: handle("links", true),
  reports: handle("reports", false), record: handle("reports", true),
};
