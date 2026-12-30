import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

function load(path) {
  const source = readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("exports", "require", js)(exports,createRequire(import.meta.url));
  return exports;
}

const { adminNav, activeItem, breadcrumb } = load("components/admin/shell/nav.ts");
const { rowsForExport, parseReport, totals } = load("app/admin/affiliates/report-data.ts");

test("one menu destination per workspace, old subpages still have their parent", () => {
  const links = adminNav.flatMap(g => g.items).map(i => i.href);
  assert.equal(new Set(links.map(l => l.split("?")[0])).size, links.length);
  assert.equal(links.filter(l=>l.includes("/moderation")).length,1);
  assert.ok(links.includes("/admin/affiliates"));
  for (const target of ["/admin/reviews", "/admin/moderation/links", "/admin/manage/community"]) {
    assert.equal(activeItem(target).href, "/admin/moderation");
  }
  assert.equal(activeItem("/admin/publish").href, "/admin/ai-editorial");
  assert.equal(breadcrumb("/admin/manage/maintenance").at(-1).label, "Reviewer migration");
  assert.equal(activeItem("/admin/analytics-other"),undefined);
});

const head = rowsForExport([])[0].join(",")+"\n";
const read = s => parseReport(head+s,["book"],"2026-12-30");
const row = "book,2026-01-01,5,1,20.05,0.10";
test("a quoted CSV exported for the current filter can be re-imported without losing paise", () => {
  const rows = read(row+"\nbook,2026-02-01,9,0,0,4.5");
  assert.deepEqual(totals(rows),{clicks:14,orders:1,confirmed:2005,pending:460});
  const csv = "\ufeff"+rowsForExport(rows).map(cols=>cols.map(c=>'"'+c+'"').join(",")).join("\r\n");
  assert.deepEqual(parseReport(csv,["book"],"2026-12-30"),rows);
});
test("reject ambiguous, invalid and duplicate daily entries", () => {
  for (const bad of [row+"\n"+row,row.replace("book","unknown"),row.replace("20.05","=1+1"),
    row.replace("20.05","2.333"),row.replace("01-01","02-31"),row.replace("2026","2027")]) {
    assert.throws(()=>read(bad));
  }
});
