// Runs after `next build` (see package.json), so Vercel refuses to publish a
// version that would make the shop slow again:
//  1. every public page must be pre-generated, not rendered on each visit;
//  2. every image the code uses must be light (nothing resizes them for us).
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const PAGES = ["", "/menu", "/merch", "/navidad", "/legal"];
const MAX_IMAGE_KB = 150;
const problems = [];

const { routes } = JSON.parse(readFileSync(".next/prerender-manifest.json", "utf8"));
for (const locale of ["es", "en"]) {
  for (const page of PAGES) {
    const route = `/${locale}${page}`;
    if (!routes[route]) problems.push(`${route} se arma en cada visita (¿cookies(), headers() o searchParams en la página, el layout o sus datos?)`);
  }
}

const sources = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx?|css)$/.test(f));
const images = new Set(
  sources.flatMap((f) => [...readFileSync(join("src", f), "utf8").matchAll(/\/[\w./-]+\.(?:png|jpe?g|webp|avif|gif|svg)\b/g)].map((m) => m[0])),
);
for (const image of images) {
  const file = join("public", image);
  if (!existsSync(file)) continue;
  const kb = Math.round(statSync(file).size / 1024);
  if (kb > MAX_IMAGE_KB) problems.push(`public${image} pesa ${kb} KB (máximo ${MAX_IMAGE_KB})`);
}

if (problems.length) {
  console.error(`\nControl de velocidad: NO PASA\n- ${problems.join("\n- ")}\n`);
  process.exit(1);
}
console.log(`Control de velocidad: ${PAGES.length * 2} páginas en caché, ${images.size} imágenes revisadas.`);
