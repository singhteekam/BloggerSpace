const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { models, rows, seed, start, tokenFor } = require("./helpers/harness");

let api, s, auth;
before(async () => {
  api = await start();
});
after(() => api.close());
beforeEach(() => {
  process.env.AFFILIATE_PUBLIC_READS = "true";
  s = seed();
  auth = tokenFor(s.admin, "Admin");
  s.blog({ slug: "one" });
  s.blog({ slug: "two", category: "Career" });
});
const path = "/api/admin/affiliates";
const link = {
  code: "book",
  provider: "Amazon India",
  title: "Reader guide",
  description: "A practical handbook",
  url: "https://www.amazon.in/dp/test?tag=sample-21",
  slugs: ["one"],
  categories: [],
  expires: "",
  image: "",
  enabled: true,
};
const body = { enabled: true, products: [link], revision: 0 };
const save = (data, suffix = "") => api.call("PUT", path + suffix, { auth, body: data });
const read = async (slug = "one") => (await api.call("GET", "/api/blogs/" + slug)).json.blog;
test("private by default, admin only, lock prevents new placements but permits drafts and withdrawal", async () => {
  for (const route of [path, path + "/reports"]) {
    assert.ok((await api.call("GET", route)).status >= 400);
    assert.ok((await api.call("PUT", route, { auth: tokenFor(s.author, "User"), body })).status >= 400);
  }
  assert.equal((await api.call("GET", path, { auth })).json.enabled, false);
  assert.equal((await read()).resources, undefined);
  const state = rows(models.EditorialSettings)[0].publishing;
  state.locked = true;
  assert.equal((await save(body)).status, 423);
  assert.equal((await save({ ...body, enabled: false })).status, 200);
  assert.equal((await read()).resources, undefined);
  state.locked = false;
  assert.equal((await save({ ...body, revision: 1 })).status, 200);
  state.locked = true;
  assert.equal((await save({ ...body, revision: 2, products: [{ ...link, title: "Revised" }] })).status, 423);
  assert.equal((await save({ ...body, revision: 2, enabled: false })).status, 200);
  assert.equal((await read()).resources, undefined);
});
test("public cards limited to two, match by slug first, hide expired links and internal fields", async () => {
  const byTopic = (code) => ({ ...link, code, url: link.url + code, slugs: [], categories: ["JavaScript"] });
  assert.equal(
    (
      await save({
        ...body,
        products: [{ ...byTopic("old"), expires: "2001-01-01" }, byTopic("aa"), byTopic("bb"), link],
      })
    ).status,
    200,
  );
  const cards = (await read()).resources;
  assert.deepEqual(
    cards.map((c) => c.url),
    [link.url, link.url + "aa"],
  );
  assert.deepEqual(Object.keys(cards[0]).sort(), ["description", "image", "provider", "title", "url"]);
  assert.equal((await read("two")).resources, undefined);
  assert.equal((await save(body)).status, 409);
});
test("reject unsafe links, untrusted images, empty targets and duplicate placements", async () => {
  for (const diff of [
    { url: "https://amazon.in.fake.example/?tag=x" },
    { url: "javascript:alert(1)" },
    { url: "https://amazon.in" },
    { image: "https://example.org/me.gif" },
    { slugs: [] },
    { expires: "2026-02-31" },
  ]) {
    assert.equal((await save({ ...body, products: [{ ...link, ...diff }] })).status, 400);
  }
  assert.equal((await save({ ...body, products: [link, link] })).status, 400);
});
test("partner totals stay private, re-import replaces by code and day, failures are atomic", async () => {
  await save(body);
  const item = { code: "book", date: "2025-01-31", clicks: 40, orders: 1, confirmedPaise: 1111, pendingPaise: 15 };
  const record = (revision, ...rows) => save({ revision, rows }, "/reports");
  assert.equal((await record(0, item)).status, 200);
  assert.equal((await record(0, item)).status, 409);
  for (const diff of [{ code: "unlisted" }, { date: "tomorrow" }, { clicks: 0.3 }, { pendingPaise: -1 }]) {
    assert.equal((await record(1, { ...item, ...diff })).status, 400);
  }
  assert.equal((await record(1, item, item)).status, 400);
  const reports = (await record(1, { ...item, orders: 2 })).json.reports;
  assert.deepEqual(reports, [{ ...item, orders: 2 }]);
  assert.equal((await api.call("GET", path, { auth })).json.reports, undefined);
  assert.equal(JSON.stringify(await read()).includes("confirmedPaise"), false);
});
test("default deployment does no extra catalogue lookups on public blog requests", async () => {
  delete process.env.AFFILIATE_PUBLIC_READS;
  assert.equal((await save(body)).status, 423);
  const model = models.AffiliateCatalogue,
    find = model.findOne;
  let reads = 0;
  model.findOne = (...args) => {
    reads++;
    return find(...args);
  };
  try {
    assert.equal((await read()).slug, "one");
    assert.equal(reads, 0);
  } finally {
    model.findOne = find;
  }
});
