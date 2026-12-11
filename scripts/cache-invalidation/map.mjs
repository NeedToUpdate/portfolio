// Pure mapping logic for scripts/invalidate-cloudfront.mjs: route
// topology, file classification, and path building. No git, AWS, or
// dependency-cruiser calls here — everything the classifier needs comes
// in through a context object, so tests/cache-invalidation.test.ts can
// exercise every rule directly.

import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

import {
  AGENT_ONLY_DOCS,
  ARTICLE_COLLECTIONS,
  FIXED_PAGES,
  mdTwin,
} from "../../lib/collections.mjs";
import { HASHED_IMAGE_RE } from "../../lib/fingerprint.mjs";

export const SKIP_MARKER = "[skip-invalidate]";

// Every text route the site currently serves, excluding anything under
// /images/* or /_next/image* — those are handled separately (and often
// need nothing at all, see HASHED_IMAGE_RE below).
// The fixed pages and their twins come from lib/collections.mjs.
const FIXED_MD_PATHS = [...FIXED_PAGES.map(mdTwin), ...AGENT_ONLY_DOCS].sort();

export const TEXT_FIXED_PATHS = [
  ...[...FIXED_PAGES].sort(),
  "/robots.txt",
  "/sitemap.xml",
  "/opengraph-image",
  "/llms.txt",
  // Agent surface: fixed markdown-mirror documents and the well-known
  // discovery files (see lib/agent-markdown.ts and app/.well-known/).
  ...FIXED_MD_PATHS,
  "/.well-known/api-catalog",
  "/.well-known/agent-skills/index.json",
  "/.well-known/agent-skills/using-this-site/SKILL.md",
];

// previewImage source files get copied to a sha256-hashed twin
// by scripts/build-image-assets.mjs (see lib/images.ts). The hashed
// file is the only one ever linked to, so a new hash is a brand new
// URL — nothing to invalidate. This matches that naming scheme.
export { HASHED_IMAGE_RE };

// Hand-versioned static assets (favicon-v2.ico, apple-touch-icon-v2.png,
// ...): editing one bumps the suffix and produces a new filename/URL on
// purpose (see the comment in app/layout.tsx), so it never needs
// invalidating either.
export const VERSIONED_ASSET_RE = /-v\d+\.[a-z0-9]+$/i;

// Build-level files that can change the bytes of any rendered page but
// sit outside every page's import graph. They refresh all text routes —
// never image variants, which only actual image bytes can change.
// lib/isr-cache-handler.js is here rather than left to the graph: no
// route imports it, but it writes the payloads pages are served from.
const BROAD_CONFIG_FILES = new Set([
  "next.config.js",
  "postcss.config.js",
  "tailwind.config.js",
  "tsconfig.json",
  "package.json",
  "package-lock.json",
  "lib/isr-cache-handler.js",
  // Root-level Next.js convention files: they ride along with (or run
  // in front of) every page, so they touch every text route.
  "instrumentation.ts",
  "instrumentation-client.ts",
  "proxy.ts",
]);

// Repo plumbing that never changes a served byte. Kept explicit so the
// report can distinguish "known no-op" from "unrecognized file" — both
// invalidate nothing, but the latter deserves a warning.
const TOOLING_RE =
  /^(\.github\/|scripts\/|tests\/|serverless-resources\/|backup\/|docs\/)|^(serverless(\.[a-z]+)?\.yml|jest\.config\.js|jest\.setup\.js|\.eslintrc\.json|\.gitignore|\.env\.example|README\.md|next-env\.d\.ts)$/;

const SOURCE_EXT_RE = /\.(tsx?|jsx?|mjs|cjs|css)$/;

/** A file the import graph is expected to cover. */
export function isSourceFile(file) {
  return /^(app|components|lib|styles)\//.test(file) && SOURCE_EXT_RE.test(file);
}

// Derives the served path of an ordinary (non-dynamic) app route file,
// e.g. "app/about/page.tsx" -> "/about", "app/page.tsx" -> "/". Returns
// null for dynamic segments ([slug]) — those need slug enumeration and
// are handled as their own roots below, not generically.
export function staticRoutePath(file) {
  const m = file.match(/^app\/(?:(.+)\/)?(page|route)\.(tsx?|jsx?)$/);
  if (!m) return null;
  const seg = m[1];
  if (seg && /[[\]]/.test(seg)) return null;
  return seg ? `/${seg}` : "/";
}

export function isPageFile(file) {
  return /\/page\.(tsx?|jsx?)$/.test(file) || file === "app/page.tsx";
}

export function listSlugs(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /\.mdx?$/.test(f))
    .map((f) => f.replace(/\.mdx?$/, ""));
}

/**
 * Returns the public detail route introduced by a newly added content file.
 * IndexNow announces these; the invalidator purges them through
 * newPagePaths below.
 */
export function addedContentDetailPath(file, status) {
  if (status !== "A") return null;
  const match = matchCollectionFile(file);
  return match ? `${match.collection.route}/${match.slug}` : null;
}

/**
 * Pages that did not exist before this diff: new content detail pages, new
 * static routes, and every slug under a new collection route. No page was
 * cached at these URLs, but a 404 may be: every response is cached for a
 * day, including the 404 served to anyone who asked for the URL before it
 * existed. The slug of an unpublished article is no secret (the repo and
 * its branch names are public), so the invalidator purges each of these
 * exact paths. A path a deleted file used to serve (a route replaced by a
 * new file at the same URL) is left out: its own rule already evicts it.
 */
export function newPagePaths(changed, ctx) {
  const added = new Set();
  const servedBefore = new Set();
  for (const { file, status } of changed) {
    if (status === "D") {
      withTwins(classifyChange(file, status, ctx).paths).forEach((p) => servedBefore.add(p));
      continue;
    }
    if (status !== "A") continue;
    const detail = addedContentDetailPath(file, status);
    if (detail) withTwins([detail]).forEach((p) => added.add(p));
    if (!isPageFile(file)) continue;
    const served = staticRoutePath(file);
    if (served !== null) withTwins([served]).forEach((p) => added.add(p));
    const dynamic = file.match(/^app\/(.+)\/\[slug\]\/page\.(tsx?|jsx?)$/);
    const c = dynamic && ARTICLE_COLLECTIONS.find((c) => c.route === `/${dynamic[1]}`);
    if (c) withTwins(slugsOf(ctx, c.key).map((s) => `${c.route}/${s}`)).forEach((p) => added.add(p));
  }
  return [...added].filter((p) => !servedBefore.has(p));
}

/** The collection and slug of a content file with its own detail page. */
function matchCollectionFile(file) {
  for (const collection of ARTICLE_COLLECTIONS) {
    const prefix = `content/${collection.key}/`;
    if (!file.startsWith(prefix)) continue;
    const m = file.slice(prefix.length).match(/^([^/]+)\.mdx?$/);
    if (m) return { collection, slug: m[1] };
  }
  return null;
}

/** Slugs on disk for every collection, keyed by collection. */
export function slugsFromDisk(contentDir = "content") {
  return Object.fromEntries(
    ARTICLE_COLLECTIONS.map((c) => [c.key, listSlugs(`${contentDir}/${c.key}`)]),
  );
}

function slugsOf(ctx, key) {
  return ctx.slugs?.[key] ?? [];
}

/** Each listed page followed by its markdown twin. */
function withTwins(paths) {
  return paths.flatMap((p) => [p, mdTwin(p)]);
}

// Every text route, with each collection slug enumerated from the
// checked-out content directories rather than an "/insights/*"-style
// wildcard. This is what a "global" change (layout, broad config, ...)
// touches. Images are never in it.
export function fullTextPathList(ctx) {
  return [
    ...TEXT_FIXED_PATHS,
    ...ARTICLE_COLLECTIONS.flatMap((c) =>
      withTwins(slugsOf(ctx, c.key).map((s) => `${c.route}/${s}`)),
    ),
  ];
}

// Everything the markdown mirror route serves: the twin of each page
// plus the agent-only /md/capabilities document (lib/agent-markdown.ts).
export function mdMirrorPathList(ctx) {
  return [
    ...FIXED_MD_PATHS,
    ...ARTICLE_COLLECTIONS.flatMap((c) =>
      slugsOf(ctx, c.key).map((s) => mdTwin(`${c.route}/${s}`)),
    ),
  ];
}

/**
 * The optimizer variant paths for one public image, e.g.
 * "/images/portrait.webp" -> its /_next/image entries and nothing else.
 * Next's default loader builds "/_next/image?url=<encodeURIComponent(src)>
 * &w=..&q=..", with url always first, so a trailing wildcard after the
 * encoded source covers every width/quality variant of exactly this
 * image. The unencoded twin is cheap insurance against CloudFront
 * normalizing the invalidation path before matching — both entries stay
 * scoped to this one source file either way.
 */
export function optimizerVariantPaths(urlPath) {
  return [
    `/_next/image?url=${encodeURIComponent(urlPath)}*`,
    `/_next/image?url=${urlPath}*`,
  ];
}

/**
 * The prefetch payload paths for the HTML pages in a path list. The App
 * Router fetches a linked page's data as "<page>?_rsc=<hash>", and the
 * app cache policy keys on _rsc (and on no other query string), so
 * CloudFront caches those apart from "<page>". AWS purges a query-string
 * variant only when the invalidation path covers it, so each page also
 * gets "<page>?*": the trailing wildcard matches that page's query
 * strings and nothing else.
 * Without it, a deploy leaves the old build's payloads in the cache, and
 * prefetched links preload fonts the new build no longer has.
 * Markdown twins, text files, and images have no prefetch payloads.
 */
export function rscPrefetchPaths(paths) {
  const isArticle = (p) =>
    ARTICLE_COLLECTIONS.some(({ route }) => {
      const slug = p.startsWith(`${route}/`) ? p.slice(route.length + 1) : "";
      return slug !== "" && !/[/?*]/.test(slug);
    });
  return paths.filter((p) => FIXED_PAGES.includes(p) || isArticle(p)).map((p) => `${p}?*`);
}

/**
 * CloudFront rejects an invalidation that would put more than 15
 * wildcard paths in progress at once (TooManyInvalidationsInProgress),
 * and a full-site deploy carries one "<page>?*" per page. Splits the
 * paths into requests of at most `maxWildcards` wildcard paths each,
 * meant to run one after another, each waiting for the last to finish.
 * Plain paths ride in the first request.
 */
export function batchInvalidationPaths(paths, maxWildcards = 15) {
  const plain = paths.filter((p) => !p.endsWith("*"));
  const wild = paths.filter((p) => p.endsWith("*"));
  const batches = [];
  for (let i = 0; i < wild.length; i += maxWildcards) batches.push(wild.slice(i, i + maxWildcards));
  if (batches.length === 0) batches.push([]);
  batches[0] = [...plain, ...batches[0]];
  return batches.filter((b) => b.length > 0);
}

// Parses `git diff --name-status`, expanding renames/copies (R100/C100)
// into a synthetic delete of the old path plus an add of the new one so
// each path gets classified under its own status.
export function parseNameStatus(output) {
  const entries = [];
  for (const line of output.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const [statusRaw, ...rest] = line.split("\t");
    const status = statusRaw[0];
    if ((status === "R" || status === "C") && rest.length === 2) {
      entries.push({ file: rest[0], status: "D" });
      entries.push({ file: rest[1], status: "A" });
    } else {
      entries.push({ file: rest[0], status });
    }
  }
  return entries;
}

/**
 * Walks app/ and returns the graph roots: every file that owns a URL,
 * mapped to the path(s) it serves. Dynamic segments expand from the
 * content slugs in `ctx`; the root layout and not-found page count as
 * owning every text route. Any app special file this doesn't recognize
 * (a future template.tsx, a new [param] route) maps to all text routes,
 * so being generic can only over-refresh, never miss.
 *
 * @returns {{ file: string, paths: string[] }[]}
 */
/** The collection whose dynamic detail page this file is, if any. */
function detailPageCollection(file, appDir) {
  return ARTICLE_COLLECTIONS.find((c) => file === `${appDir}${c.route}/[slug]/page.tsx`);
}

const ROOT_CONVENTION_FILES = ["layout.tsx", "not-found.tsx", "error.tsx", "global-error.tsx"];

export function discoverRoots(ctx, appDir = "app") {
  const roots = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      const file = full.replace(/\\/g, "/");
      if (!/\.(tsx?|jsx?)$/.test(entry.name)) continue;

      // Root convention files: every page's HTML references their chunks,
      // so editing one changes every text route.
      if (ROOT_CONVENTION_FILES.some((name) => file === `${appDir}/${name}`)) {
        roots.push({ file, paths: fullTextPathList(ctx) });
      } else if (file === `${appDir}/sitemap.ts`) {
        roots.push({ file, paths: ["/sitemap.xml"] });
      } else if (file === `${appDir}/md/[[...slug]]/route.ts`) {
        roots.push({ file, paths: mdMirrorPathList(ctx) });
      } else if (file === `${appDir}/opengraph-image.tsx`) {
        roots.push({ file, paths: ["/opengraph-image"] });
      } else if (detailPageCollection(file, appDir)) {
        const c = detailPageCollection(file, appDir);
        roots.push({
          file,
          paths: [
            ...slugsOf(ctx, c.key).map((s) => `${c.route}/${s}`),
            c.route,
            ...c.listedOn,
            "/sitemap.xml",
          ],
        });
      } else {
        const servedPath = staticRoutePath(file);
        if (servedPath !== null) {
          roots.push({ file, paths: [servedPath] });
        } else if (/\/(page|route)\.(tsx?|jsx?)$/.test(file)) {
          // A dynamic route this function doesn't know — refresh broadly.
          roots.push({ file, paths: fullTextPathList(ctx) });
        }
        // Non-route .tsx under app/ (helpers, co-located components) are
        // ordinary graph nodes, not roots.
      }
    }
  };
  walk(appDir);
  return roots;
}

/**
 * Classifies one changed file straight to the paths it invalidates.
 * `status` is git's A/M/D for that path. `ctx` carries the content slugs
 * and the inverted import graph (`fileToPaths`, a Map of source file ->
 * Set of route paths — see graph.mjs).
 *
 * Returns { bucket, paths, warn? }: `bucket` names the matched rule for
 * the report, `warn` marks files that deserve a visible heads-up
 * (unrecognized, or source no route reaches). Unrecognized files
 * invalidate nothing — a purge of everything wouldn't make an unknown
 * file's effect any more known, it would just evict hundreds of good
 * cache entries.
 */
export function classifyChange(file, status, ctx) {

  // Content rules carry each page's markdown twin (/md/...) alongside it,
  // and /llms.txt wherever the changed collection is listed there. Which
  // other pages list a collection comes from lib/collections.mjs.
  const entry = matchCollectionFile(file);
  if (entry) {
    const { collection: c, slug } = entry;
    return {
      bucket: c.key === "insights" ? "insight" : c.key,
      slug,
      // A brand-new slug's own paths come from newPagePaths instead.
      paths: [
        ...(status === "A" ? [] : withTwins([`${c.route}/${slug}`])),
        ...withTwins([c.route, ...c.listedOn]),
        ...c.agentDocs,
        "/sitemap.xml",
        "/llms.txt",
      ],
    };
  }
  if (file.startsWith("content/projects/"))
    return { bucket: "projects", paths: ["/projects", "/md/projects", "/sitemap.xml"] };
  if (file.startsWith("content/career/"))
    return { bucket: "career", paths: ["/about", "/md/about"] };
  if (file.startsWith("content/skills/"))
    return { bucket: "skills", paths: ["/about", "/md/about", "/md/capabilities"] };
  // home.md feeds the home page, the about capabilities strip, and the
  // work intro (getWorkIntro renders on /work too), plus their twins.
  if (file === "content/home.md")
    return { bucket: "home", paths: ["/", "/md", "/about", "/work", "/md/work"] };
  // agent.md feeds every agent-facing surface: llms.txt, the
  // capabilities document, and the published skill (whose digest in
  // index.json changes with it).
  if (file === "content/agent.md")
    return {
      bucket: "agent-guide",
      paths: [
        "/llms.txt",
        "/md/capabilities",
        "/.well-known/agent-skills/index.json",
        "/.well-known/agent-skills/using-this-site/SKILL.md",
      ],
    };
  // Index-page copy: content/pages/<page>.md feeds /<page> and its twin.
  const page = file.match(/^content\/pages\/([a-z-]+)\.md$/);
  if (page && FIXED_PAGES.includes(`/${page[1]}`))
    return { bucket: "page-copy", paths: withTwins([`/${page[1]}`]) };
  if (file.startsWith("content/"))
    return { bucket: "content-unmapped", paths: [], warn: true };

  if (file.startsWith("public/images/")) {
    const name = path.basename(file);
    if (HASHED_IMAGE_RE.test(name)) {
      return { bucket: "image-hashed", paths: [] }; // self-busting twin
    }
    const urlPath = `/${file.slice("public/".length)}`;
    // A new image has never been served, so nothing is cached under its
    // URL. A deleted one is no longer linked, so its optimizer variants
    // are never requested again; only the file itself needs purging.
    // Only an image edited in place needs its variant wildcards, which
    // keeps a deploy that adds many images under CloudFront's limit on
    // in-flight wildcard invalidations.
    if (status === "A") return { bucket: "image-added", paths: [] };
    if (status === "D") return { bucket: "image-deleted", paths: [urlPath] };
    return {
      bucket: "image-direct",
      paths: [urlPath, ...optimizerVariantPaths(urlPath)],
    };
  }

  if (file.startsWith("public/")) {
    const name = path.basename(file);
    if (VERSIONED_ASSET_RE.test(name)) {
      return { bucket: "asset-versioned", paths: [] }; // self-busting
    }
    return { bucket: "static-root", paths: [`/${file.slice("public/".length)}`] };
  }

  if (BROAD_CONFIG_FILES.has(file)) {
    return { bucket: "broad-config", paths: fullTextPathList(ctx) };
  }

  // app/robots.ts was replaced by app/robots.txt/route.ts. The new route
  // arrives as an "A" (never-cached, purges nothing), but its URL was
  // already cached by the metadata route it replaces, so the old file's
  // deletion must evict it.
  if (file === "app/robots.ts" && status === "D")
    return { bucket: "deleted-route", paths: ["/robots.txt"] };

  if (isSourceFile(file)) {
    const servedPath = staticRoutePath(file);
    if (servedPath !== null && status === "A") {
      // Brand new route: no page was ever cached at this path. New pages
      // need their sitemap entry refreshed, and newPagePaths covers a 404
      // cached at the page's own URL; new non-page routes (API-shaped
      // route.ts) need neither.
      return isPageFile(file)
        ? { bucket: "new-route", paths: ["/sitemap.xml"] }
        : { bucket: "new-route", paths: [] };
    }
    if (servedPath !== null && status === "D") {
      // Deleted route: evict the dead URL so it 404s instead of serving
      // a stale cached copy.
      return { bucket: "deleted-route", paths: [servedPath, "/sitemap.xml"] };
    }
    const reached = ctx.fileToPaths.get(file);
    if (reached && reached.size > 0) {
      return { bucket: "code", paths: [...reached] };
    }
    // No route reaches it: an orphan, a deleted component (its importers
    // changed in the same push), or tooling that lives under lib/.
    return { bucket: "code-unreached", paths: [], warn: status !== "D" };
  }

  if (TOOLING_RE.test(file)) return { bucket: "tooling", paths: [] };

  return { bucket: "unknown", paths: [], warn: true };
}
