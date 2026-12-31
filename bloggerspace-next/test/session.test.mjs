// A login that has run out must not move a reader away from a public page. No server needed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/auth/session-policy.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { sessionDecision } = await import(`data:text/javascript,${encodeURIComponent(js)}`);
const decide = (change = {}) => sessionDecision({ sentToken: "old", currentToken: "old", page: "/blogs/a-blog", method: "get", ...change });

test("a public page stays where it is", () => {
  for (const page of ["/", "/blogs", "/blogs/a-blog", "/user/asha", "/community", "/community/1/a-question", "/about", "/gems", "/reviews"]) {
    assert.equal(decide({ page }), "stay", page); // what the page asks on its own
    assert.equal(decide({ page, method: "post", background: true }), "stay", page); // reading history
    assert.equal(decide({ page, method: "post" }), "ask", page); // like, comment, save
  }
});

test("member pages keep sending people to sign in", () => {
  for (const page of ["/bloggerspace/newblog", "/bloggerspace/saved", "/admin/dashboard", "/reviewer/dashboard", "/login", "/blogsettings", "/community-admin"]) {
    assert.equal(decide({ page }), "sign-in-page", page);
  }
});

test("an answer to an earlier login changes nothing", () => {
  assert.equal(decide({ currentToken: "new", page: "/admin/dashboard" }), "ignore");
  assert.equal(decide({ currentToken: null }), "ignore");
  assert.equal(decide({ sentToken: undefined }), "ignore");
});
