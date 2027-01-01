// The gift guides' card photos, kept in public/guide-photos/<Pixabay ID>.webp.
//
// After adding or changing an `imageId` in lib/gift-guides/, run:
//   node --env-file=.env.local scripts/guide-photos.mjs
// It downloads the photos we don't have yet, shrinks them to card size, deletes
// ones no guide uses, and rewrites docs/guide-photo-sources.md. Pixabay allows
// using its photos this way, but not linking to its copies permanently.
//
// `--check` (run before every build) only confirms every pick has its photo.
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";

const GUIDES = "lib/gift-guides";
const PHOTOS = "public/guide-photos";
const SOURCES = "docs/guide-photo-sources.md";
const SIZE = 192; // Cards show 64px, so this stays sharp on 3x phone screens.
const PAUSE_MS = 800; // Pixabay allows 100 lookups a minute.

const needed = new Set();
for (const file of await readdir(GUIDES)) {
  const text = await readFile(`${GUIDES}/${file}`, "utf8");
  for (const [, id] of text.matchAll(/\bimageId: (\d+)/g)) needed.add(id);
}
await mkdir(PHOTOS, { recursive: true });
const have = new Set((await readdir(PHOTOS)).map((file) => file.replace(/\.webp$/, "")));
const missing = [...needed].filter((id) => !have.has(id));

if (process.argv.includes("--check")) {
  if (missing.length) {
    console.error(`Missing guide photos: ${missing.join(", ")}. Run scripts/guide-photos.mjs (see its first lines).`);
    process.exit(1);
  }
  console.log(`[guide-photos] all ${needed.size} photos are in place.`);
  process.exit(0);
}

const key = process.env.PIXABAY_API_KEY;
if (!key) throw new Error("PIXABAY_API_KEY is not set");
const { default: sharp } = await import("sharp");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (res.ok) return res;
    // Never print the URL: it has the key in it.
    if (res.status !== 429 || attempt === 4) throw new Error(`HTTP ${res.status}`);
    await wait(attempt * 15_000);
  }
}

const sources = new Map();
try {
  for (const [, id, url] of (await readFile(SOURCES, "utf8")).matchAll(/^- `(\d+)\.webp`: (\S+)$/gm)) sources.set(id, url);
} catch {
  // First run.
}

const failed = [];
for (const id of missing) {
  try {
    const found = await (await get(`https://pixabay.com/api/?key=${key}&id=${id}&image_type=photo&safesearch=true`)).json();
    const photo = found.hits?.[0];
    if (!photo) throw new Error("no longer on Pixabay");
    const original = Buffer.from(await (await get(photo.webformatURL)).arrayBuffer());
    const small = await sharp(original).resize(SIZE, SIZE, { fit: "cover" }).webp({ quality: 75 }).toBuffer();
    await writeFile(`${PHOTOS}/${id}.webp`, small);
    sources.set(id, photo.pageURL);
  } catch (error) {
    failed.push(`${id} (${error.message})`);
  }
  await wait(PAUSE_MS);
}

for (const id of have) {
  if (!needed.has(id)) await rm(`${PHOTOS}/${id}.webp`);
}
const lines = [...sources]
  .filter(([id]) => needed.has(id))
  .sort(([a], [b]) => a - b)
  .map(([id, url]) => `- \`${id}.webp\`: ${url}`);
await writeFile(
  SOURCES,
  `# Guide photo sources\n\nPhotos on the gift guide cards, from Pixabay (Pixabay Content License), resized. Written by \`scripts/guide-photos.mjs\`.\n\n${lines.join("\n")}\n`
);
console.log(`Downloaded ${missing.length - failed.length}, failed ${failed.length}.`);
if (failed.length) {
  console.error(failed.join("\n"));
  process.exit(1);
}
