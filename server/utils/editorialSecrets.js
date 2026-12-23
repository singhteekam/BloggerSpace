// Start tokens for the cloud tasks are encrypted in the database with a key that exists
// only in the server's settings (EDITORIAL_TOKEN_KEY, 64 hex characters).
const crypto = require("crypto");

const key = () => {
  const hex = process.env.EDITORIAL_TOKEN_KEY ?? "";
  return /^[0-9a-f]{64}$/i.test(hex) ? Buffer.from(hex, "hex") : null;
};
const ready = () => key() !== null;

function seal(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}
function open(sealed) {
  const [iv, tag, body] = String(sealed).split(".").map((p) => Buffer.from(p, "base64url"));
  const d = crypto.createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}

const newTicket = () => crypto.randomBytes(32).toString("base64url");
const hashTicket = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");

module.exports = { ready, seal, open, newTicket, hashTicket };
