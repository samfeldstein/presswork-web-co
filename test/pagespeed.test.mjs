import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildArgs, findPages } from "../pagespeed.mjs";

const pages = ["/", "/about/", "/pricing/"];

test("defaults: the live site, every page, the beacon allowed, saved to .pagespeed", () => {
  assert.deepEqual(buildArgs([], pages), ["--url", "https://presswork.dev", "--pages", "/,/about/,/pricing/", "--allow", "static.cloudflareinsights.com,cloudflareinsights.com", "--save", ".pagespeed"]);
});

test("old flags map to the shared ones", () => {
  const a = buildArgs(["https://preview.example/", "--page=/about/", "--runs=5", "--allow=fonts.example", "--json"], pages);
  assert.deepEqual(a, ["--url", "https://preview.example", "--pages", "/about/", "--allow", "static.cloudflareinsights.com,cloudflareinsights.com,fonts.example", "--save", ".pagespeed", "--runs", "5", "--json"]);
});

test("other --name=value flags pass through, split on the first =", () => {
  const a = buildArgs(["--min=seo=0", "--strategy=desktop", "--save=out"], pages);
  assert.equal(a[a.indexOf("--save") + 1], "out");
  assert.equal(a[a.indexOf("--min") + 1], "seo=0");
  assert.equal(a[a.indexOf("--strategy") + 1], "desktop");
});

test("-h and --help pass through, not as the base URL", () => {
  for (const h of ["-h", "--help"]) assert.equal(buildArgs([h], pages).at(-1), h);
  assert.equal(buildArgs(["-h"], pages)[1], "https://presswork.dev");
});

test("bad arguments are refused", () => {
  assert.throws(() => buildArgs(["--strategy", "desktop"], pages), /--name=value/);
  assert.throws(() => buildArgs(["https://a.example", "https://b.example"], pages), /one base URL/);
  assert.throws(() => buildArgs(["--url=https://a.example"], pages), /base URL/);
});

test("findPages lists folders with an index.html, skipping asset folders", () => {
  const root = mkdtempSync(join(tmpdir(), "pages-"));
  try {
    for (const d of ["", "about", "pricing", "css", "img/x"]) {
      mkdirSync(join(root, d), { recursive: true });
      writeFileSync(join(root, d, "index.html"), "");
    }
    mkdirSync(join(root, "empty"));
    assert.deepEqual(findPages(root), ["/", "/about/", "/pricing/"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
