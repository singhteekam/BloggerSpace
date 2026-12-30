// Compact references only. An empty string switches back to the automatic cover.
// Only accept the address format produced by BloggerSpace's authenticated uploader.
const illustrations = new Set("form interview bars tabs badges wheel dolls phone crane train shelf bug planes doors ticket tank heart belt drawers scissors notes plugs fridge balloon parcel counter pipes uturn puzzle funnel keys keytag bridge metronome receipts books pagetree cards mountains bowl plant notebook terminal vinyl camera study chat".split(" "));
for (let n = 1; n <= 103; n++) illustrations.add("topic-" + n);
const palettes = new Set(["teal", "sun", "coral", "sky", "sage", "sand", "plum", "ink"]);
const image = /^https:\/\/res\.cloudinary\.com\/[A-Za-z0-9_-]+\/image\/upload\/(?:v[0-9]+\/)?bloggerspace\/content\/[\w-]{1,128}\.(?:png|jpe?g|webp|avif|gif)$/;
function validCover(value) {
  if (value === "" || value === undefined) return true;
  if (typeof value !== "string" || value.length > 320) return false;
  if (image.test(value)) return true;
  const parts = value.split(":");
  return parts.length === 2 && illustrations.has(parts[0]) && palettes.has(parts[1]);
}

function checkCover(req, res) {
  if (validCover(req.body.cover)) return true;
  res.status(400).json({ error: "invalid_cover", message: "Pick an illustration or upload the cover again." });
  return false;
}

module.exports = { validCover, checkCover };
