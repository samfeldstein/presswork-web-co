import { readdirSync, statSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const SHARED = process.env.PAGESPEED_LIVE ?? join(homedir(), ".claude/skills/static-site-stack/scripts/pagespeed-live.mjs");
// The beacon script loads from static.cloudflareinsights.com and reports to
// cloudflareinsights.com; the weekly run's sites.json allows both too.
const BEACON = ["static.cloudflareinsights.com", "cloudflareinsights.com"];
const ROOT = dirname(fileURLToPath(import.meta.url));
const SITE = join(ROOT, "site");
// The live site, the Worker's workers.dev address, and its version, alias,
// and branch preview URLs (<prefix>-presswork.<subdomain>.workers.dev).
const OWN = new Set(["presswork.dev"]);
const WORKER = /^([a-z0-9][a-z0-9-]*-)?presswork\.[a-z0-9-]+\.workers\.dev$/;

export function findPages(root = SITE) {
  const pages = [];
  const walk = (dir, url) => {
    if (existsSync(join(dir, "index.html"))) pages.push(url);
    for (const name of readdirSync(dir)) {
      if (statSync(join(dir, name)).isDirectory() && !["css", "js", "fonts", "img"].includes(name)) walk(join(dir, name), `${url}${name}/`);
    }
  };
  walk(root, "/");
  return pages.sort();
}

export function checkBase(base) {
  let u;
  try {
    u = new URL(base);
  } catch {
    throw new Error(`${base} isn't a URL`);
  }
  const host = u.hostname.toLowerCase();
  if (!OWN.has(host) && !WORKER.test(host)) {
    throw new Error(`${host} isn't Presswork's site or one of its previews. For another site, run the shared script directly (the audit's speed command):\n  node ${SHARED} --url https://${host} --details\nFor a before-and-after baseline, add the audit's --pages, --runs 5, and --save flags.`);
  }
  if (u.protocol !== "https:") throw new Error(`${base}: use https`);
  if (u.port || u.username || u.password) throw new Error(`${base}: no port or user name`);
  if (u.pathname !== "/" || u.search || u.hash || /[?#]/.test(base)) throw new Error(`${base}: give the site's origin and pick pages with --page=/path/`);
  return u.origin;
}

export function buildArgs(argv, getPages) {
  let base = null;
  let pages = null;
  const out = [];
  const allow = [...BEACON];
  let save = join(ROOT, ".pagespeed");
  for (const arg of argv) {
    if (["--json", "--details", "--help", "-h"].includes(arg)) { out.push(arg); continue; }
    if (!arg.startsWith("--")) {
      if (base) throw new Error(`one base URL only: ${arg}`);
      base = arg;
      continue;
    }
    const eq = arg.indexOf("=");
    if (eq < 0) throw new Error(`write flags as --name=value: ${arg}`);
    const name = arg.slice(2, eq);
    const value = arg.slice(eq + 1);
    if (name === "page") pages = [value];
    else if (name === "allow") allow.push(...value.split(",").filter(Boolean));
    else if (name === "save") save = value;
    else if (name === "url" || name === "pages") throw new Error(`use a base URL and --page=/path/ instead of --${name}`);
    else out.push(`--${name}`, value);
  }
  const url = base ? checkBase(base) : "https://presswork.dev";
  return ["--url", url, "--pages", (pages ?? getPages()).join(","), "--allow", allow.join(","), "--save", save, ...out];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let args;
  try {
    args = buildArgs(process.argv.slice(2), findPages);
  } catch (e) {
    console.error(`pagespeed: ${e.message}`);
    process.exit(2);
  }
  if (!existsSync(SHARED)) {
    console.error(`pagespeed: the shared script isn't at ${SHARED} (set PAGESPEED_LIVE to its path)`);
    process.exit(2);
  }
  const child = spawnSync(process.execPath, [SHARED, ...args], { stdio: "inherit" });
  process.exit(child.status ?? 3);
}
