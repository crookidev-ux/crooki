// Daily check of the published shop (.github/workflows/velocidad.yml): GitHub
// emails when it fails. Usage: node scripts/check-live.mjs [url]
const SITE = process.argv[2] ?? "https://www.crookibakebar.com";
const PAGES = ["/", "/menu", "/merch", "/navidad", "/legal", "/en", "/en/menu"];
const MAX_MS = 1500;
const MAX_IMAGE_KB = 250; // the admin caps new photos at 200 KB; a few older ones sit just above
const problems = [];
const images = new Set();

for (const path of PAGES) {
  // First visit may regenerate the page; the second one must come from cache.
  await fetch(SITE + path).then((r) => r.text());
  const start = performance.now();
  const res = await fetch(SITE + path);
  const ms = Math.round(performance.now() - start);
  const cache = res.headers.get("x-vercel-cache") ?? res.headers.get("x-nextjs-cache");
  const html = await res.text();
  console.log(path, res.status, cache, `${ms} ms`);
  // /navidad is a 404 while the season is hidden.
  if (!res.ok && !(path === "/navidad" && res.status === 404)) problems.push(`${path} responde ${res.status}`);
  if (!["HIT", "STALE", "PRERENDER"].includes(cache)) problems.push(`${path} no sale de la caché (${cache})`);
  if (ms > MAX_MS) problems.push(`${path} tardó ${ms} ms`);
  for (const [url] of html.matchAll(/https:\/\/[\w.-]+\/storage\/v1\/object\/public\/[\w./%-]+\.(?:webp|jpe?g|png)/g)) images.add(url);
}

const weights = await Promise.all(
  [...images].map(async (url) => ({ url, kb: Math.round((await (await fetch(url)).arrayBuffer()).byteLength / 1024) })),
);
console.log(`${weights.length} fotos, la más pesada ${Math.max(0, ...weights.map((w) => w.kb))} KB`);
for (const { url, kb } of weights) if (kb > MAX_IMAGE_KB) problems.push(`foto de ${kb} KB: ${url} (node scripts/compress-product-images.mjs)`);

if (problems.length) {
  console.error(`\nLa tienda está lenta:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
