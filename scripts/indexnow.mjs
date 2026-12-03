// Tells IndexNow search engines (Bing and others, not Google) which pages changed.
//
//   node scripts/indexnow.mjs --all                 every page in the live sitemap
//   node scripts/indexnow.mjs --commit <sha>        pages whose files that commit changed
//   node scripts/indexnow.mjs /wizard /about        specific pages
//   add --dry-run to print the list without sending it
//
// Only URLs that are in the live sitemap are ever sent.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

const SITE = "https://www.thegiftwhisperer.gifts";
const HOST = new URL(SITE).host;

// The key is public on purpose: serving it at /<key>.txt proves we own the site.
const keyFile = readdirSync("public").find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) throw new Error("No IndexNow key file in public/");
const key = readFileSync(`public/${keyFile}`, "utf8").trim();

/** The page a source file renders, or nothing if the file isn't a single page's content. */
function pathsForFile(status, file) {
  const guide = file.match(/^lib\/gift-guides\/([a-z0-9-]+)\.ts$/);
  if (guide && !["index", "types", "rich-text"].includes(guide[1])) {
    const page = `/gifts-for/${guide[1]}`;
    return status === "A" ? [page, "/gifts-for"] : [page];
  }
  if (file === "app/page.tsx" || file === "app/home-client.tsx") return ["/"];
  const route = file.match(/^app\/((?:[a-z0-9-]+\/)*[a-z0-9-]+)\/[a-z0-9-]+\.tsx$/);
  return route ? [`/${route[1]}`] : [];
}

function pathsForCommit(sha) {
  const diff = execFileSync("git", ["diff", "--name-status", "--no-renames", `${sha}^`, sha], {
    encoding: "utf8",
  });
  return diff
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => {
      const [status, file] = line.split("\t");
      return pathsForFile(status, file);
    });
}

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const rest = args.filter((a) => a !== "--dry-run");

const sitemap = await fetch(`${SITE}/sitemap.xml`);
if (!sitemap.ok) throw new Error(`Sitemap returned ${sitemap.status}`);
const live = [...(await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);

let wanted;
if (rest[0] === "--all") wanted = live;
else if (rest[0] === "--commit" && rest[1]) wanted = pathsForCommit(rest[1]).map((p) => SITE + p);
else if (rest.length && rest.every((a) => a.startsWith("/"))) wanted = rest.map((p) => SITE + p);
else throw new Error("Usage: indexnow.mjs --all | --commit <sha> | /path ... [--dry-run]");

// The sitemap writes the homepage as "<site>/", so compare without trailing slashes.
const bare = (u) => u.replace(/\/$/, "");
const wantedSet = new Set(wanted.map(bare));
const urlList = live.filter((u) => wantedSet.has(bare(u)));

if (urlList.length === 0) {
  console.log("No sitemap pages to send.");
} else if (dryRun) {
  console.log(`Would send ${urlList.length} URL(s):\n${urlList.join("\n")}`);
} else {
  const keyLocation = `${SITE}/${keyFile}`;
  const served = await fetch(keyLocation);
  if (!served.ok || (await served.text()).trim() !== key) {
    throw new Error(`Key file is not being served at ${keyLocation}`);
  }
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: HOST, key, keyLocation, urlList }),
  });
  console.log(`IndexNow answered ${res.status} for ${urlList.length} URL(s):\n${urlList.join("\n")}`);
  if (res.status !== 200 && res.status !== 202) {
    console.error(await res.text());
    process.exit(1);
  }
}
