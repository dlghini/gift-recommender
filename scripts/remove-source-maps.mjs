// Runs after `npm run build` (the "postbuild" script). Deletes any source map left
// in .next/static, the folder Vercel serves to visitors, so the site's original
// code is never public. PostHog's build step already uploads and deletes the maps
// (see next.config.ts); this is the second check in case that step leaves any.
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";

const root = join(process.cwd(), ".next", "static");

async function findMaps(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const found = await Promise.all(
    entries.map((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return findMaps(path);
      return entry.name.endsWith(".map") ? [path] : [];
    })
  );
  return found.flat();
}

const maps = await findMaps(root);
await Promise.all(maps.map((file) => rm(file, { force: true })));
console.log(
  maps.length
    ? `remove-source-maps: deleted ${maps.length} source map(s) from .next/static`
    : "remove-source-maps: no source maps in .next/static"
);
