// AdSense identity must be the same everywhere. No build needed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const PUBLISHER = "8423788364292375";

test("ads.txt declares exactly our publisher as DIRECT", () => {
  const lines = readFileSync("public/ads.txt", "utf8").split(/\r?\n/).filter(Boolean);
  assert.deepEqual(lines, [`google.com, pub-${PUBLISHER}, DIRECT, f08c47fec0942fa0`]);
});

test("ads.txt is tracked in lower case", () => {
  // Windows and macOS hide a wrong case; the Linux host answers 404 for it.
  const tracked = execFileSync("git", ["ls-files", "public"], { encoding: "utf8" }).split(/\r?\n/);
  assert.deepEqual(tracked.filter((f) => /ads\.txt$/i.test(f)), ["public/ads.txt"]);
});

test("the source holds one publisher ID, written once", () => {
  const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "src"], { encoding: "utf8" })
    .split(/\r?\n/)
    .filter((f) => /\.tsx?$/.test(f));
  const found = [];
  for (const file of files) {
    let text;
    try { text = readFileSync(file, "utf8"); } catch { continue; } // deleted, not yet committed
    for (const [id] of text.matchAll(/pub-\d{10,}/g)) found.push(`${file}: ${id}`);
  }
  assert.deepEqual(found, [`src/lib/constants/adsense.ts: pub-${PUBLISHER}`]);
});
