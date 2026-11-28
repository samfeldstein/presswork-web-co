import { readdirSync, statSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const SHARED = process.env.PAGESPEED_LIVE ?? join(homedir(), ".claude/skills/static-site-stack/scripts/pagespeed-live.mjs");
// The beacon script loads from static.cloudflareinsights.com and reports to
// cloudflareinsights.com; the weekly run's sites.json allows both too.
const BEACON = ["static.cloudflareinsights.com", "cloudflareinsights.com"];

export function findPages(root = "site") {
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

export function buildArgs(argv, pages) {
  let base = null;
  const out = [];
  const allow = [...BEACON];
  let save = ".pagespeed";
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
  const url = (base ?? "https://presswork.dev").replace(/\/$/, "");
  return ["--url", url, "--pages", pages.join(","), "--allow", allow.join(","), "--save", save, ...out];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let args;
  try {
    args = buildArgs(process.argv.slice(2), findPages());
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
