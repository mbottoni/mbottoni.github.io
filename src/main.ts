import * as async from "std/async/mod.ts";
import * as fs from "std/fs/mod.ts";
import * as templates from "./templates.ts";
import * as djot from "./djot.ts";
import { HtmlString } from "./templates.ts";
import { resolveTheme, themes, type ThemeConfig } from "./themes.ts";
import { projects } from "./projects.ts";
import { elsewhere, reading } from "./reading.ts";
import { resolveTags, tagSlug } from "./tags.ts";
import { resolveSeries, type SeriesMembership, validateSeries } from "./series.ts";
import { resolveRef } from "./refs.ts";
import { resolvePrereqs, validatePrereqs } from "./prereqs.ts";

async function main() {
  const params = {
    update: false,
    spell: false,
    profile: false,
    filter: "",
  };

  const subcommand = Deno.args[0];

  let i = 1;
  for (; i < Deno.args.length; i++) {
    switch (Deno.args[i]) {
      case "--update": {
        params.update = true;
        break;
      }
      case "--spell": {
        params.spell = true;
        break;
      }
      case "--profile": {
        params.profile = true;
        break;
      }
      case "--filter": {
        params.filter = Deno.args[i + 1] ?? "";
        i++;
        break;
      }
      default:
        fatal(`unexpected argument: ${Deno.args[i]}`);
    }
  }

  if (subcommand === "build") {
    await build(params);
  } else if (subcommand === "watch") {
    await watch(params);
  } else {
    fatal("subcommand required");
  }
}

function fatal(message: string) {
  console.error(message);
  Deno.exit(1);
}

async function watch(params: { filter: string }) {
  let signal = async.deferred();
  (async () => {
    let build_id = 0;
    while (await signal) {
      signal = async.deferred();
      console.log(`rebuild #${build_id}`);
      build_id += 1;
      await build({
        update: true,
        spell: false,
        profile: false,
        filter: params.filter,
      });
    }
  })();

  signal.resolve(true);

  const rebuild_debounced = async.debounce(
    () => signal.resolve(true),
    16,
  );

  for await (const event of Deno.watchFs("./content", { recursive: true })) {
    if (event.kind == "access") continue;
    await rebuild_debounced();
  }
  signal.resolve(false);
}

class Ctx {
  constructor(
    public read_ms: number = 0,
    public parse_ms: number = 0,
    public render_ms: number = 0,
    public collect_ms: number = 0,
    public total_ms: number = 0,
  ) {}
}

async function build(params: {
  update: boolean;
  spell: boolean;
  profile: boolean;
  filter: string;
}) {
  const t = performance.now();

  const ctx = new Ctx();
  if (params.update) {
    await Deno.mkdir("./out/res", { recursive: true });
  } else {
    await fs.emptyDir("./out/res");
  }

  const posts = await collect_posts(ctx, params.filter);
  const themeGroups = themes.map((theme) => ({
    theme,
    posts: posts.filter((post) => post.theme.key === theme.key),
  })).filter((group) => group.posts.length > 0);

  await update_file(
    "out/res/index.html",
    templates.post_list(themeGroups, posts).value,
  );
  for (const group of themeGroups) {
    await update_file(
      `out/res${group.theme.path}`,
      templates.theme_page(group.theme, group.posts).value,
    );
  }
  await update_file("out/res/feed.xml", templates.feed(posts).value);

  // Projects: render a detail page for each project that has a
  // content/projects/<slug>.dj file; the index links to those when present.
  const projectDetails = new Set<string>();
  for (const project of projects) {
    let text: string | undefined;
    try {
      text = await Deno.readTextFile(`content/projects/${project.slug}.dj`);
    } catch {
      continue;
    }
    const parsed = djot.parse(text);
    const body = djot.render(parsed.doc, {}, parsed.math);
    await update_file(
      `out/res/projects/${project.slug}.html`,
      templates.project_detail_page(project, body).value,
    );
    projectDetails.add(project.slug);
  }
  await update_file(
    "out/res/projects.html",
    templates.projects_page(projects, projectDetails).value,
  );
  await update_file(
    "out/res/reading.html",
    templates.reading_page(
      resolve_reading(posts, projectDetails, params.filter === ""),
      elsewhere,
    ).value,
  );
  // /links.html was replaced by /reading.html; keep old links working.
  await update_file(
    "out/res/links.html",
    templates.redirect_page("/links.html", "/reading.html").value,
  );
  await update_file("out/res/archive.html", templates.archive_page(posts).value);

  // Tags: an index plus one page per tag
  const tagMap = new Map<string, Post[]>();
  for (const post of posts) {
    for (const tag of post.tags) {
      const list = tagMap.get(tag) ?? [];
      list.push(post);
      tagMap.set(tag, list);
    }
  }
  const tagCounts = [...tagMap.entries()].map(([tag, ps]) => ({
    tag,
    count: ps.length,
  }));
  await update_file(
    "out/res/tags.html",
    templates.tags_index_page(tagCounts).value,
  );
  for (const [tag, ps] of tagMap) {
    await update_file(
      `out/res/tags/${tagSlug(tag)}.html`,
      templates.tag_page(tag, ps).value,
    );
  }

  // Arcade: every picker card needs its game script, or the card is dead.
  for (const game of templates.arcade_games) {
    if (!await fs.exists(`content/arcade/${game.id}.js`)) {
      fatal(
        `arcade: '${game.id}' is listed in src/templates.ts but ` +
          `content/arcade/${game.id}.js does not exist`,
      );
    }
  }
  await update_file("out/res/arcade.html", templates.arcade_page().value);

  // Client-side search index + page
  await update_file("out/res/search.html", templates.search_page().value);
  const search_index = posts.map((post) => ({
    title: post.title,
    summary: post.summary,
    url: post.path,
    date: post.date.toISOString().slice(0, 10),
    tags: post.tags,
  }));
  await update_file("out/res/search.json", JSON.stringify(search_index));

  // Concept map: the page renders a no-JS edge list; content/js/map.js
  // fetches the JSON payload and draws the interactive graph.
  const map = compute_map(posts);
  await update_file("out/res/map.html", templates.map_page(map).value);
  await update_file("out/res/map.json", JSON.stringify(map));
  const nav = compute_nav(posts);
  for (const post of posts) {
    await update_file(
      `out/res${post.path}`,
      templates.post(post, params.spell, nav.get(post.path)!, posts).value,
    );
  }

  const pages = ["about", "resume", "style", "repositories"];
  for (const page of pages) {
    const text = await Deno.readTextFile(`content/${page}.dj`);
    const parsed = djot.parse(text);
    const html = djot.render(parsed.doc, {}, parsed.math);
    await update_file(`out/res/${page}.html`, templates.page(page, html).value);
  }

  const paths = [
    "favicon.svg",
    "favicon.png",
    "resume.pdf",
    "css/*",
    "assets/*",
    "assets/resilient-parsing/*",
    "arcade/*",
    "widgets/*",
    "js/*",
  ];
  for (const path of paths) {
    await update_path(path);
  }

  ctx.total_ms = performance.now() - t;
  console.log(`${ctx.total_ms}ms`);
  if (params.profile) console.log(JSON.stringify(ctx));
}

async function update_file(path: string, content: Uint8Array | string) {
  if (!content) return;
  await fs.ensureFile(path);
  await fs.ensureDir("./build");
  const temp = await Deno.makeTempFile({ dir: "./build" });
  if (content instanceof Uint8Array) {
    await Deno.writeFile(temp, content);
  } else {
    await Deno.writeTextFile(temp, content);
  }
  await Deno.rename(temp, path);
}

async function update_path(path: string) {
  if (path.endsWith("*")) {
    const dir = path.replace("*", "");
    const futs = [];
    for await (const entry of Deno.readDir(`content/${dir}`)) {
      if (entry.isFile) {
        futs.push(update_path(`${dir}/${entry.name}`));
      } else if (entry.isDirectory) {
        futs.push(update_path(`${dir}/${entry.name}/*`));
      }
    }
    await Promise.all(futs);
  } else {
    await update_file(
      `out/res/${path}`,
      await Deno.readFile(`content/${path}`),
    );
  }
}

export type Post = {
  year: number;
  month: number;
  day: number;
  slug: string;
  date: Date;
  title: string;
  path: string;
  src: string;
  content: HtmlString;
  summary: string;
  theme: ThemeConfig;
  tags: string[];
  readingTime: number;
  image?: string;
  widgets: string[];
  series?: SeriesMembership;
  runnable: boolean;
};

// Cross-post navigation computed once all posts are known: chronological
// neighbours, the neighbours within the same theme, tag-similar posts, and
// the prerequisite edges from src/prereqs.ts.
export type PostNav = {
  newer?: Post;
  older?: Post;
  themeNewer?: Post;
  themeOlder?: Post;
  related: Post[];
  before: Post[];
  after: Post[];
};

const post_stem = (p: Post) =>
  `${p.year}-${pad(p.month)}-${pad(p.day)}-${p.slug}`;

export function compute_nav(posts: Post[]): Map<string, PostNav> {
  // `posts` is sorted newest first.
  const nav = new Map<string, PostNav>();
  const edges = resolvePrereqs(posts, post_stem, (p) => p.slug);
  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    const sameTheme = posts.filter((p) => p.theme.key === post.theme.key);
    const j = sameTheme.indexOf(post);
    const tags = new Set(post.tags);
    const related = posts
      .filter((p) => p !== post)
      .map((p) => {
        const shared = p.tags.filter((t) => tags.has(t)).length;
        // Shared tags dominate; same theme is a tiebreaker so posts with no
        // tags still get sensible suggestions.
        const score = shared * 10 + (p.theme.key === post.theme.key ? 1 : 0);
        return { p, score };
      })
      .filter((it) => it.score > 0)
      .sort((a, b) =>
        b.score - a.score || b.p.date.getTime() - a.p.date.getTime()
      )
      .slice(0, 3)
      .map((it) => it.p);
    nav.set(post.path, {
      newer: posts[i - 1],
      older: posts[i + 1],
      themeNewer: sameTheme[j - 1],
      themeOlder: sameTheme[j + 1],
      related,
      before: edges.filter(([, b]) => b === post).map(([a]) => a),
      after: edges.filter(([a]) => a === post).map(([, b]) => b),
    });
  }
  return nav;
}

// Concept map payload (/map.json). Nodes are posts; edges are typed so the
// page can weight them: explicit prerequisites, consecutive series parts, and
// pairs of otherwise-unlinked posts that share a tag.
export type MapNode = {
  id: string;
  title: string;
  url: string;
  theme: string;
  tags: string[];
  date: string;
  readingTime: number;
};

export type MapEdge = {
  source: string;
  target: string;
  type: "prereq" | "series" | "tag";
  tags?: string[];
};

export type MapData = {
  themes: { key: string; title: string; path: string }[];
  nodes: MapNode[];
  edges: MapEdge[];
};

export function compute_map(posts: Post[]): MapData {
  // Oldest first, so ids and fallback lists read in publication order.
  const ordered = [...posts].reverse();
  const nodes = ordered.map((p) => ({
    id: post_stem(p),
    title: p.title,
    url: p.path,
    theme: p.theme.key,
    tags: p.tags,
    date: p.date.toISOString().slice(0, 10),
    readingTime: p.readingTime,
  }));

  const edges: MapEdge[] = [];
  const linked = new Set<string>();
  const pair = (a: Post, b: Post) => [post_stem(a), post_stem(b)].sort().join(" ");
  for (const [a, b] of resolvePrereqs(ordered, post_stem, (p) => p.slug)) {
    edges.push({ source: post_stem(a), target: post_stem(b), type: "prereq" });
    linked.add(pair(a, b));
  }
  const seriesParts = new Map<string, Post[]>();
  for (const p of ordered) {
    if (!p.series) continue;
    const list = seriesParts.get(p.series.series.key) ?? [];
    list.push(p);
    seriesParts.set(p.series.series.key, list);
  }
  for (const parts of seriesParts.values()) {
    parts.sort((a, b) => a.series!.index - b.series!.index);
    for (let i = 1; i < parts.length; i++) {
      if (linked.has(pair(parts[i - 1], parts[i]))) continue;
      edges.push({
        source: post_stem(parts[i - 1]),
        target: post_stem(parts[i]),
        type: "series",
      });
      linked.add(pair(parts[i - 1], parts[i]));
    }
  }
  for (let i = 0; i < ordered.length; i++) {
    for (let j = i + 1; j < ordered.length; j++) {
      const [a, b] = [ordered[i], ordered[j]];
      if (linked.has(pair(a, b))) continue;
      const shared = a.tags.filter((t) => b.tags.includes(t));
      if (shared.length === 0) continue;
      edges.push({
        source: post_stem(a),
        target: post_stem(b),
        type: "tag",
        tags: shared,
      });
    }
  }

  return {
    themes: themes.map((t) => ({ key: t.key, title: t.title, path: t.path })),
    nodes,
    edges,
  };
}

async function collect_posts(ctx: Ctx, filter: string): Promise<Post[]> {
  const start = performance.now();
  const posts = [];
  for await (
    const entry of fs.walk("./content/posts", { includeDirs: false })
  ) {
    if (!entry.name.endsWith(".dj")) continue;
    if (filter !== "") {
      if (entry.name.indexOf(filter) === -1) continue;
    }
    const [, y, m, d, slug] = entry.name.match(
      /^(\d\d\d\d)-(\d\d)-(\d\d)-(.*)\.dj$/,
    )!;
    const [year, month, day] = [y, m, d].map((it) => parseInt(it, 10));
    const date = new Date(Date.UTC(year, month - 1, day));

    let t = performance.now();
    const text = await Deno.readTextFile(entry.path);
    ctx.read_ms += performance.now() - t;

    t = performance.now();
    const parsed = djot.parse(text);
    ctx.parse_ms += performance.now() - t;

    t = performance.now();
    const render_ctx = {
      date,
      summary: undefined,
      title: undefined,
      widgets: new Set<string>(),
      runnable: false,
      citations: [] as string[],
    };
    const html = djot.render(parsed.doc, render_ctx, parsed.math);
    ctx.render_ms += performance.now() - t;

    // Fail loudly rather than shipping a post with a dead widget mount.
    const widgets = [...render_ctx.widgets].sort();
    for (const widget of widgets) {
      if (!await fs.exists(`content/widgets/${widget}.js`)) {
        fatal(
          `${entry.name}: embeds '::: widget-${widget}' but ` +
            `content/widgets/${widget}.js does not exist`,
        );
      }
    }

    // Likewise for a citation with no bibliography entry.
    for (const key of render_ctx.citations) {
      if (!resolveRef(key)) {
        fatal(
          `${entry.name}: cites '[@${key}]' but src/refs.ts has no entry '${key}'`,
        );
      }
    }

    const hero = extract_first_image(text);
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    const readingTime = Math.max(1, Math.round(words / 200));

    posts.push({
      year,
      month,
      day,
      slug,
      date,
      title: render_ctx.title!,
      content: html,
      summary: render_ctx.summary!,
      path: `/${y}/${m}/${d}/${slug}.html`,
      src: `/content/posts/${y}-${m}-${d}-${slug}.dj`,
      theme: resolveTheme(slug),
      tags: resolveTags(slug),
      readingTime,
      image: hero,
      widgets,
      series: resolveSeries(`${y}-${m}-${d}-${slug}`, slug),
      runnable: render_ctx.runnable,
    });
  }
  posts.sort((l, r) => l.path < r.path ? 1 : -1);
  if (filter === "") {
    const stems = posts.map(post_stem);
    const slugs = posts.map((p) => p.slug);
    validateSeries(stems, slugs);
    validatePrereqs(stems, slugs);
  }
  ctx.collect_ms = performance.now() - start;
  return posts;
}

const pad = (n: number) => String(n).padStart(2, "0");

// Attach "On this site" links to each reading-list paper. With `strict` (a
// full build) an unknown or ambiguous post ref, or an unknown project slug,
// fails the build; a filtered build only sees some posts, so it skips them.
function resolve_reading(
  posts: Post[],
  projectDetails: Set<string>,
  strict: boolean,
): templates.ReadingEntry[] {
  const bySlug = new Map<string, Post[]>();
  for (const p of posts) {
    const k = p.slug.toLowerCase();
    bySlug.set(k, [...(bySlug.get(k) ?? []), p]);
  }
  const byStem = new Map(posts.map((p) => [post_stem(p).toLowerCase(), p]));
  return reading.map((item) => {
    const links: { href: string; label: string }[] = [];
    for (const ref of item.posts ?? []) {
      const k = ref.toLowerCase();
      const stem = byStem.get(k);
      const hits = stem ? [stem] : bySlug.get(k) ?? [];
      if (hits.length === 1) {
        links.push({ href: hits[0].path, label: hits[0].title });
      } else if (strict) {
        fatal(
          hits.length === 0
            ? `src/reading.ts: ${item.arxiv} links unknown post '${ref}'`
            : `src/reading.ts: ${item.arxiv} links ambiguous slug '${ref}', use the full YYYY-MM-DD-slug stem`,
        );
      }
    }
    for (const slug of item.projects ?? []) {
      const project = projects.find((p) => p.slug === slug);
      if (!project) {
        fatal(`src/reading.ts: ${item.arxiv} links unknown project '${slug}'`);
      }
      links.push({
        href: projectDetails.has(slug)
          ? templates.projectDetailPath(slug)
          : project!.url,
        label: `${project!.title} (project)`,
      });
    }
    return { ...item, links };
  });
}

function extract_first_image(source: string): string | undefined {
  const markdown_image = source.match(/!\[[^\]]*\]\(([^\s)]+)(?:\s"[^"]*")?\)/);
  if (markdown_image) return markdown_image[1];
  return undefined;
}

if (import.meta.main) await main();
