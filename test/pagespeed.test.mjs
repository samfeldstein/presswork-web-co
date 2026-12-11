import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { buildArgs, findPages, checkBase, SHARED } from "../pagespeed.mjs";

const SAVE = join(import.meta.dirname, "..", ".pagespeed");

const pages = () => ["/", "/about/", "/pricing/"];

test("defaults: the live site, every page, the beacon allowed, saved to the repo's .pagespeed", () => {
  assert.deepEqual(buildArgs([], pages), ["--url", "https://presswork.dev", "--pages", "/,/about/,/pricing/", "--allow", "static.cloudflareinsights.com,cloudflareinsights.com", "--save", SAVE]);
});

test("old flags map to the shared ones", () => {
  const a = buildArgs(["https://staging-presswork.example.workers.dev/", "--page=/about/", "--runs=5", "--allow=fonts.example", "--json"], pages);
  assert.deepEqual(a, ["--url", "https://staging-presswork.example.workers.dev", "--pages", "/about/", "--allow", "static.cloudflareinsights.com,cloudflareinsights.com,fonts.example", "--save", SAVE, "--runs", "5", "--json"]);
});

test("other --name=value flags pass through, split on the first =", () => {
  const a = buildArgs(["--min=seo=0", "--strategy=desktop", "--save=out"], pages);
  assert.equal(a[a.indexOf("--save") + 1], "out");
  assert.equal(a[a.indexOf("--min") + 1], "seo=0");
  assert.equal(a[a.indexOf("--strategy") + 1], "desktop");
});

test("the base URL goes on as its lowercase origin", () => {
  assert.equal(buildArgs(["https://PRESSWORK.DEV/"], pages)[1], "https://presswork.dev");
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

test("Presswork's site and its previews are accepted", () => {
  for (const ok of ["https://presswork.dev", "https://presswork.dev/", "https://PRESSWORK.DEV", "https://presswork.example.workers.dev",
    "https://3f2a9c1b-presswork.example.workers.dev/", "https://staging-presswork.example.workers.dev", "https://content-update-presswork.example.workers.dev"]) {
    assert.doesNotThrow(() => checkBase(ok), ok);
  }
});

test("other sites are refused with the audit's command", () => {
  for (const other of ["https://client.example", "https://presswork.dev.evil.example", "https://evilpresswork.example.workers.dev",
    "https://-presswork.example.workers.dev", "https://x-presswork.example.workers.dev.evil.example", "https://www.presswork.dev", "https://reports.presswork.dev", "https://presswork.example.workers.dev.evil.example", "https://presswork.workers.dev"]) {
    assert.throws(() => checkBase(other), (e) => e.message.includes("isn't Presswork's site") && e.message.includes(`node ${SHARED} --url https://${new URL(other).hostname} --details`) && /--runs 5, and --save/.test(e.message), other);
  }
  const e = (() => { try { buildArgs(["https://client.example", "--page=/x/", "--runs=5"], () => assert.fail("pages read")); } catch (err) { return err; } })();
  assert.doesNotMatch(e.message, /about|cloudflareinsights|--runs 5 --save \//);
});

test("another site with http, a port, or a path still gets the refusal, as https", () => {
  for (const other of ["http://client.example", "https://client.example:8443", "https://client.example/about/"]) {
    assert.throws(() => checkBase(other), (e) => e.message.includes(`--url https://client.example --details`), other);
  }
});

test("bad Presswork URLs get their own message", () => {
  assert.throws(() => checkBase("not a url"), /isn't a URL/);
  assert.throws(() => checkBase("http://presswork.dev"), /use https/);
  assert.throws(() => checkBase("ftp://presswork.dev"), /use https/);
  assert.throws(() => checkBase("https://presswork.dev:8443"), /no port/);
  assert.throws(() => checkBase("https://user@presswork.dev"), /no port or user/);
  for (const p of ["https://presswork.dev/about/", "https://presswork.dev/?x=1", "https://presswork.dev/#top", "https://presswork.dev/?", "https://presswork.dev#"]) assert.throws(() => checkBase(p), /--page=\/path\//, p);
});

test("the CLI refuses another site from any folder, before reading site/", () => {
  const dir = mkdtempSync(join(tmpdir(), "psi-cwd-"));
  try {
    const r = spawnSync(process.execPath, [join(import.meta.dirname, "..", "pagespeed.mjs"), "https://client.example"], { cwd: dir, encoding: "utf8", env: { ...process.env, PAGESPEED_LIVE: "/nonexistent/pagespeed-live.mjs" } });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^pagespeed: client\.example isn't Presswork's site/);
    assert.match(r.stderr, /node \/nonexistent\/pagespeed-live\.mjs --url https:\/\/client\.example --details/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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

test("findPages defaults to the repo's site/ from any folder", () => {
  assert.ok(findPages().includes("/"));
});
