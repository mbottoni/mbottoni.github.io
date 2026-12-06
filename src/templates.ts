// deno-lint-ignore-file no-explicit-any
import { MapData, Post, PostNav } from "./main.ts";
import { comments } from "./comments.ts";
import { type ThemeConfig } from "./themes.ts";
import { type Project } from "./projects.ts";
import { type ElsewhereLink, type ReadingItem } from "./reading.ts";
import { tagPath } from "./tags.ts";

const site_url = "https://mbottoni.github.io";
const author = "Maruan Bakri Ottoni";
const avatar = "https://avatars.githubusercontent.com/u/37229305?v=4";

const socials = [
  { icon: "github", href: "https://github.com/mbottoni", label: "GitHub" },
  { icon: "email", href: "mailto:maruanbakriottoni@gmail.com", label: "Email" },
  { icon: "rss", href: "/feed.xml", label: "RSS" },
];

type NavLink = { href: string; label: string };
type NavMenu = {
  label: string;
  items: { href: string; label: string; note: string }[];
};

// Live sites built by the git-scraping repos (scheduled GitHub Actions that
// commit official open data as it changes), each served from its own Pages.
const data_menu: NavMenu = {
  label: "Data sites",
  items: [
    {
      href: "https://mbottoni.github.io/political-eye/",
      label: "Political Eye",
      note: "Brazilian politics and public money",
    },
    {
      href: "https://mbottoni.github.io/b3-radar/",
      label: "B3 Radar",
      note: "Daily screen of Brazilian stocks",
    },
  ],
};

const nav_links: (NavLink | NavMenu)[] = [
  { href: "/", label: "Blog" },
  { href: "/projects.html", label: "Projects" },
  { href: "/archive.html", label: "Archive" },
  { href: "/map.html", label: "Map" },
  { href: "/about.html", label: "About" },
  { href: "/resume.pdf", label: "Resume" },
  { href: "/reading.html", label: "Reading" },
  { href: "/arcade.html", label: "Arcade" },
  data_menu,
];

const moon_svg =
  `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`;
const search_svg =
  `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 4 4"/></svg>`;

function nav_menu(m: NavMenu): HtmlString {
  return html`<details class="nav-menu">
          <summary aria-label="${m.label}" title="${m.label}"></summary>
          <div class="nav-menu-list">${
    m.items.map((i) =>
      html`<a href="${i.href}"><span class="nav-menu-label">${i.label} <span aria-hidden="true">↗</span></span><span class="nav-menu-note">${i.note}</span></a>`
    )
  }</div>
        </details>`;
}

export const base = (
  { content, src, title, path, description, extra_css, body_end, image }: {
    content: HtmlString;
    src: string;
    title: string;
    description: string;
    path: string;
    extra_css?: string;
    body_end?: HtmlString;
    image?: string;
  },
): HtmlString =>
  html`
<!DOCTYPE html>
<html lang='en-US'>
<head>
  <meta charset='utf-8'>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <meta name="author" content="${author}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${site_url}${path}">
  <meta property="og:image" content="${image ?? avatar}">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="${title}">
  <meta name="twitter:description" content="${description}">
  <meta name="twitter:image" content="${image ?? avatar}">
  <link rel="icon" href="/favicon.png" type="image/png">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="canonical" href="${site_url}${path}">
  <link rel="alternate" type="application/rss+xml" title="mbottoni" href="${site_url}/feed.xml">
  <script>
    (function () {
      try {
        var t = localStorage.getItem("theme");
        if (!t) t = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
        document.documentElement.setAttribute("data-theme", t);
      } catch (e) {}
    })();
  </script>
  <style>
  @font-face {
    font-family: 'Open Sans'; src: url('/css/OpenSans-300-Normal.woff2') format('woff2');
    font-weight: 300; font-style: normal; font-display: swap;
  }
  @font-face {
    font-family: 'JetBrains Mono'; src: url('/css/JetBrainsMono-400-Normal.woff2') format('woff2');
    font-weight: 400; font-style: normal; font-display: swap;
  }
  @font-face {
    font-family: 'JetBrains Mono'; src: url('/css/JetBrainsMono-700-Normal.woff2') format('woff2');
    font-weight: 700; font-style: normal; font-display: swap;
  }
  @font-face {
    font-family: 'EB Garamond'; src: url('/css/EBGaramond-400-Normal.woff2') format('woff2');
    font-weight: 400; font-style: normal; font-display: swap;
  }
  @font-face {
    font-family: 'EB Garamond'; src: url('/css/EBGaramond-400-Italic.woff2') format('woff2');
    font-weight: 400; font-style: italic; font-display: swap;
  }
  @font-face {
    font-family: 'EB Garamond'; src: url('/css/EBGaramond-700-Normal.woff2') format('woff2');
    font-weight: 700; font-style: normal; font-display: swap;
  }
  @font-face {
    font-family: 'EB Garamond'; src: url('/css/EBGaramond-700-Italic.woff2') format('woff2');
    font-weight: 700; font-style: italic; font-display: swap;
  }
  </style>

  <link rel="stylesheet" href="/css/main.css">
  ${extra_css ? html`<link rel="stylesheet" href="/css/${extra_css}">` : ""}
  <link rel="stylesheet" href="/css/katex/katex.min.css">
</head>

<body>
  <header class="site-header">
    <nav class="navbar">
      <a class="brand" href="/">mbottoni</a>
      <button type="button" class="nav-burger" aria-label="Toggle navigation" aria-expanded="false" aria-controls="nav-links">
        <span class="bar"></span><span class="bar"></span><span class="bar"></span>
      </button>
      <div class="nav-links" id="nav-links">
        ${
    nav_links.map((l) =>
      "items" in l ? nav_menu(l) : html`<a href="${l.href}"${
        l.href === path || (l.href === "/" && path === "")
          ? html` class="active"`
          : ""
      }>${l.label}</a>`
    )
  }
        <a class="nav-icon" href="/search.html" aria-label="Search">${
    new HtmlString(search_svg)
  }</a>
        <button class="nav-icon theme-toggle" type="button" aria-label="Toggle dark mode">${
    new HtmlString(moon_svg)
  }</button>
      </div>
    </nav>
  </header>

  <main>
  ${content}
  </main>

  <footer class="site-footer">
    <p>
      <a href="https://github.com/mbottoni/mbottoni.github.io/edit/master${src}">
        <svg class="icon"><use href="/assets/icons.svg#edit"/></svg>
        Fix typo
      </a>
      <a href="/feed.xml">
        <svg class="icon"><use href="/assets/icons.svg#rss"/></svg>
        Subscribe
      </a>
      <a href="mailto:maruanbakriottoni@gmail.com">
        <svg class="icon"><use href="/assets/icons.svg#email"/></svg>
        Get in touch
      </a>
      <a href="https://github.com/mbottoni">
        <svg class="icon"><use href="/assets/icons.svg#github"/></svg>
        mbottoni
      </a>
    </p>
  </footer>
  <script defer src="/css/katex/katex.min.js"></script>
  <script defer src="/css/katex/contrib/auto-render.min.js"></script>
  <script type="module">
    import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs';
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    mermaid.initialize({ startOnLoad: true, theme: dark ? 'dark' : 'default' });
  </script>
  <script>
    (function () {
      var btn = document.querySelector(".theme-toggle");
      if (btn) {
        btn.addEventListener("click", function () {
          var next = document.documentElement.getAttribute("data-theme") === "dark"
            ? "light" : "dark";
          document.documentElement.setAttribute("data-theme", next);
          try { localStorage.setItem("theme", next); } catch (e) {}
        });
      }

      // Mobile nav toggle (JS-driven: reliable on iOS, unlike a hidden checkbox)
      var burger = document.querySelector(".nav-burger");
      var navbar = document.querySelector(".navbar");
      if (burger && navbar) {
        burger.addEventListener("click", function () {
          var open = navbar.classList.toggle("nav-open");
          burger.setAttribute("aria-expanded", open ? "true" : "false");
        });
      }

      // Nav dropdowns are <details>: they open without JS; this closes them
      // on an outside click or Escape.
      var menus = document.querySelectorAll(".nav-menu");
      document.addEventListener("click", function (e) {
        menus.forEach(function (m) {
          if (m.open && !m.contains(e.target)) m.open = false;
        });
      });
      document.addEventListener("keydown", function (e) {
        if (e.key !== "Escape") return;
        menus.forEach(function (m) {
          if (!m.open) return;
          m.open = false;
          m.querySelector("summary").focus();
        });
      });
    })();

    function unwrapPlainSpans(root) {
      for (const span of root.querySelectorAll("span")) {
        if (!(span instanceof HTMLElement)) continue;
        // Widgets build their own DOM and style their spans.
        if (span.closest(".widget")) continue;
        if (span.attributes.length === 0 && span.childElementCount === 0) {
          span.replaceWith(document.createTextNode(span.textContent || ""));
        }
      }
      root.normalize();
    }

    function addCopyButtons() {
      document.querySelectorAll('figure.code-block').forEach(block => {
        if (block.querySelector('.copy-button')) return;
        const button = document.createElement('button');
        button.className = 'copy-button';
        button.textContent = 'Copy';
        button.addEventListener('click', () => {
          const code = block.querySelector('code')?.innerText || '';
          navigator.clipboard.writeText(code).then(() => {
            button.textContent = 'Copied!';
            setTimeout(() => button.textContent = 'Copy', 2000);
          });
        });
        block.appendChild(button);
      });
    }

    document.addEventListener("DOMContentLoaded", () => {
      unwrapPlainSpans(document.querySelector("main") || document.body);
      addCopyButtons();
      let attempts = 0;
      const maxAttempts = 40;
      const renderMath = () => {
        if (typeof renderMathInElement === "function") {
          try {
            renderMathInElement(document.body, {
              delimiters: [
                { left: "$$", right: "$$", display: true },
                { left: "$", right: "$", display: false },
                { left: "\\\\(", right: "\\\\)", display: false },
                { left: "\\\\[", right: "\\\\]", display: true },
              ],
              throwOnError: false,
              ignoredTags: [
                "script", "noscript", "style", "textarea",
                "pre", "code", "option"
              ],
              ignoredClasses: ["code-block", "hljs"],
            });
          } catch (e) {
            console.error("Math rendering error:", e);
          }
        } else if (attempts < maxAttempts) {
          attempts += 1;
          setTimeout(renderMath, 75);
        }
      };
      renderMath();
    });
  </script>
  ${body_end ?? ""}
</body>

</html>
`;

const blurb =
  "Notes on machine learning, math, and elegant ideas by Maruan Bakri Ottoni.";

export type ThemeGroup = {
  theme: ThemeConfig;
  posts: Post[];
};

export function page(name: string, content: HtmlString) {
  return base({
    path: `/${name}.html`,
    title: "mbottoni",
    description: blurb,
    src: `/content/${name}.dj`,
    extra_css: name === "resume" ? "resume.css" : undefined,
    content,
  });
}

function tag_pills(tags: string[], link = true): HtmlString {
  if (tags.length === 0) return new HtmlString("");
  return html`<div class="tag-row">${
    tags.map((t) =>
      link
        ? html`<a class="tag" href="${tagPath(t)}">#${t}</a>`
        : html`<span class="tag">${t}</span>`
    )
  }</div>`;
}

export const post_list = (
  groups: ThemeGroup[],
  posts: Post[],
): HtmlString => {
  const cards = groups.map((group) => {
    const latest = group.posts[0];
    return html`
      <article class="theme-card">
        <div>
          <h2><a href="${group.theme.path}">${group.theme.title}</a></h2>
          <p>${group.theme.description}</p>
        </div>
        <p class="theme-meta">
          ${group.posts.length} post${group.posts.length === 1 ? "" : "s"}
          · Latest: ${time(latest.date)}
        </p>
      </article>
    `;
  });

  const recent = posts.slice(0, 5).map((post) =>
    html`<li><a href="${post.path}">${post.title}</a> <span class="muted">${
      time(post.date)
    }</span></li>`
  );

  return base({
    path: "",
    title: "mbottoni",
    description: blurb,
    src: "/src/templates.ts",
    content: html`
      <section class="hero">
        <img class="hero-ava" src="${avatar}" alt="${author}" width="120" height="120">
        <div class="hero-body">
          <h1>Maruan Bakri Ottoni</h1>
          <p>Data scientist who loves math and elegant ideas. I write about machine
          learning, generative models, and the foundations underneath them.</p>
          <p class="hero-socials">${
      socials.map((s) =>
        html`<a href="${s.href}" aria-label="${s.label}"><svg class="icon"><use href="/assets/icons.svg#${s.icon}"/></svg></a>`
      )
    }</div>
      </section>

      <section class="home-section">
        <h2>Topics</h2>
        <div class="theme-grid">
          ${cards}
        </div>
      </section>

      <section class="home-section">
        <h2>Recent posts</h2>
        <ul class="recent-list">
          ${recent}
        </ul>
        <p><a href="/archive.html">See all posts →</a></p>
      </section>
    `,
  });
};

export function projectDetailPath(slug: string): string {
  return `/projects/${slug}.html`;
}

function project_media(p: Project): HtmlString {
  const initials = p.title.slice(0, 2).toUpperCase();
  if (p.gif) return html`<img src="${p.gif}" alt="${p.title} demo" loading="lazy">`;
  if (p.image) return html`<img src="${p.image}" alt="${p.title}" loading="lazy">`;
  return html`<span class="project-monogram">${initials}</span>`;
}

export const projects_page = (
  projects: Project[],
  detailSlugs: Set<string>,
): HtmlString => {
  const cards = projects.map((p) => {
    const target = detailSlugs.has(p.slug) ? projectDetailPath(p.slug) : p.url;
    const more = detailSlugs.has(p.slug)
      ? html`<a class="project-more" href="${target}">Details →</a>`
      : html`<a class="project-more" href="${p.url}">View on GitHub →</a>`;
    return html`
      <article class="project-card">
        <a class="project-media" href="${target}">${project_media(p)}</a>
        <div class="project-body">
          <h3><a href="${target}">${p.title}</a>${
      p.year ? html` <span class="muted">${p.year}</span>` : ""
    }</h3>
          <p>${p.description}</p>
          ${tag_pills(p.tags, false)}
          ${more}
        </div>
      </article>
    `;
  });
  return base({
    path: "/projects.html",
    title: "Projects — mbottoni",
    description: "Open source projects and experiments.",
    src: "/src/projects.ts",
    content: html`
      <section class="theme-page">
        <header>
          <h1>Projects</h1>
          <p>A sample of my open source projects and experiments. More on
          <a href="https://github.com/mbottoni">GitHub</a>.</p>
        </header>
        <div class="project-grid">${cards}</div>
      </section>
    `,
  });
};

export const project_detail_page = (
  p: Project,
  body: HtmlString,
): HtmlString => {
  return base({
    path: projectDetailPath(p.slug),
    title: `${p.title} — mbottoni`,
    description: p.description,
    src: `/content/projects/${p.slug}.dj`,
    image: p.gif ?? p.image,
    content: html`
      <article class="project-detail">
        <p class="back-link"><a href="/projects.html">← All projects</a></p>
        <header class="project-detail-header">
          <h1>${p.title}${
      p.year ? html` <span class="muted">${p.year}</span>` : ""
    }</h1>
          ${tag_pills(p.tags, false)}
          <p class="project-actions">
            <a class="button" href="${p.url}">
              <svg class="icon"><use href="/assets/icons.svg#github"/></svg>
              View on GitHub
            </a>
            ${
      p.demo
        ? html`<a class="button button--ghost" href="${p.demo}">${
          p.demoLabel ?? "Live demo"
        } ↗</a>`
        : ""
    }
          </p>
        </header>
        ${
      p.gif
        ? html`<figure class="project-figure"><img src="${p.gif}" alt="${p.title} demo">${
          p.gifCaption
            ? html`<figcaption>${p.gifCaption}</figcaption>`
            : ""
        }</figure>`
        : ""
    }
        ${body}
      </article>
    `,
  });
};

export type ReadingEntry = ReadingItem & {
  links: { href: string; label: string }[];
};

export const reading_page = (
  items: ReadingEntry[],
  elsewhere: ElsewhereLink[],
): HtmlString => {
  const list = items.map((it) =>
    html`
        <li class="reading-item">
          <a class="reading-title" href="https://arxiv.org/abs/${it.arxiv}">${it.title}</a>
          <div class="reading-meta">${it.authors} · ${it.year} · arXiv:${it.arxiv}</div>
          <p class="reading-note">${it.note}</p>${
      it.links.length > 0
        ? html`
          <p class="reading-links">On this site: ${
          it.links.map((l, i) =>
            html`${i > 0 ? " · " : ""}<a href="${l.href}">${l.label}</a>`
          )
        }</p>`
        : ""
    }
        </li>`
  );
  const others = elsewhere.map((l) =>
    html`<li><a href="${l.href}">${l.label}</a> <span class="muted">${l.note}</span></li>`
  );
  return base({
    path: "/reading.html",
    title: "Reading — mbottoni",
    description:
      "Papers I keep coming back to, from machine learning theory to diffusion, graphs and information theory.",
    src: "/src/reading.ts",
    content: html`
      <section class="theme-page">
        <header>
          <h1>Reading</h1>
          <p>Papers I keep coming back to, roughly in order of how much time I
          have spent with them. Where I wrote about one, the post is linked
          underneath.</p>
        </header>
        <ul class="reading-list">${list}
        </ul>
        <section class="reading-elsewhere">
          <h2>Elsewhere</h2>
          <ul>${others}</ul>
        </section>
      </section>
    `,
  });
};

// A moved page: keeps old links working on a static host with no redirects.
export const redirect_page = (from: string, to: string): HtmlString =>
  html`<!DOCTYPE html>
<html lang='en-US'>
<head>
  <meta charset='utf-8'>
  <title>Moved to ${to}</title>
  <meta http-equiv="refresh" content="0; url=${to}">
  <link rel="canonical" href="${site_url}${to}">
  <meta name="robots" content="noindex">
</head>
<body>
  <p>${from} has moved to <a href="${to}">${to}</a>.</p>
</body>
</html>
`;

export const archive_page = (posts: Post[]): HtmlString => {
  const byYear = new Map<number, Post[]>();
  for (const post of posts) {
    const list = byYear.get(post.year) ?? [];
    list.push(post);
    byYear.set(post.year, list);
  }
  const years = [...byYear.keys()].sort((a, b) => b - a);
  const sections = years.map((year) =>
    html`
      <section class="archive-year">
        <h2>${year}</h2>
        <ul class="archive-list">
          ${
      byYear.get(year)!.map((post) =>
        html`<li>
              <span class="muted">${time(post.date)}</span>
              <a href="${post.path}">${post.title}</a>
              <a class="archive-theme" href="${post.theme.path}">${post.theme.title}</a>
            </li>`
      )
    }
        </ul>
      </section>
    `
  );
  return base({
    path: "/archive.html",
    title: "Archive — mbottoni",
    description: "All posts, by year.",
    src: "/src/templates.ts",
    content: html`
      <section class="theme-page">
        <header>
          <h1>Archive</h1>
          <p>${posts.length} posts. <a href="/tags.html">Browse by tag →</a></p>
        </header>
        ${sections}
      </section>
    `,
  });
};

export const tags_index_page = (
  tags: { tag: string; count: number }[],
): HtmlString => {
  const sorted = [...tags].sort((a, b) =>
    b.count - a.count || a.tag.localeCompare(b.tag)
  );
  return base({
    path: "/tags.html",
    title: "Tags — mbottoni",
    description: "Browse posts by tag.",
    src: "/src/tags.ts",
    content: html`
      <section class="theme-page">
        <header><h1>Tags</h1></header>
        <div class="tag-cloud">
          ${
      sorted.map((t) =>
        html`<a class="tag" href="${tagPath(t.tag)}">#${t.tag} <span class="muted">${t.count}</span></a>`
      )
    }
        </div>
      </section>
    `,
  });
};

export const tag_page = (tag: string, posts: Post[]): HtmlString => {
  const items = posts.map((post) =>
    html`<li class="post-card">
      <div class="post-card__body">
        <h3>${time(post.date)} · <a href="${post.path}">${post.title}</a></h3>
        <p>${post.summary}</p>
      </div>
    </li>`
  );
  return base({
    path: tagPath(tag),
    title: `#${tag} — mbottoni`,
    description: `Posts tagged ${tag}.`,
    src: "/src/tags.ts",
    content: html`
      <section class="theme-page">
        <header>
          <h1>#${tag}</h1>
          <p>${posts.length} post${posts.length === 1 ? "" : "s"} · <a href="/tags.html">all tags</a></p>
        </header>
        <ul class="post-list">${items}</ul>
      </section>
    `,
  });
};

// Arcade games, one picker card each on /arcade.html. `id` is the URL hash
// (/arcade.html#<id>) and the script name: content/arcade/<id>.js is loaded
// on demand by content/arcade/arcade.js and must call Arcade.register(id, …).
// `best` is the localStorage key holding the best score; `icon` is the inside
// of a 48x48 SVG drawn in the accent colour.
export const arcade_games: {
  id: string;
  title: string;
  tagline: string;
  best: string;
  icon: string;
}[] = [
  {
    id: "gradient-descent",
    title: "Gradient Descent",
    tagline: "Ride the loss landscape downhill and outrun the wall.",
    best: "gd-best",
    icon:
      `<path d="M3 15c9 0 10 19 19 19s10-12 23-4"/><circle cx="11" cy="14" r="4" fill="currentColor" stroke="none"/>`,
  },
  {
    id: "decision-boundary",
    title: "Decision Boundary",
    tagline: "Split two classes with one straight line, against the clock.",
    best: "arcade-best-decision-boundary",
    icon:
      `<path d="M9 43 39 5"/><g fill="currentColor" stroke="none"><circle cx="10" cy="12" r="3.2"/><circle cx="19" cy="20" r="3.2"/><circle cx="8" cy="26" r="3.2"/></g><path d="M34 26h6v6h-6zM28 36h6v6h-6zM38 14h6v6h-6z"/>`,
  },
  {
    id: "kalman",
    title: "Beat the Kalman Filter",
    tagline: "Track a hidden target through noisy measurements.",
    best: "arcade-best-kalman",
    icon:
      `<path d="M4 34c8-18 14 6 22-8s10-12 18-14"/><g fill="currentColor" stroke="none"><circle cx="8" cy="22" r="1.9"/><circle cx="14" cy="36" r="1.9"/><circle cx="21" cy="20" r="1.9"/><circle cx="27" cy="33" r="1.9"/><circle cx="33" cy="9" r="1.9"/><circle cx="38" cy="24" r="1.9"/><circle cx="43" cy="6" r="1.9"/></g>`,
  },
  {
    id: "bandit",
    title: "Explore / Exploit",
    tagline: "Out-earn three bandit algorithms on the same slot machines.",
    best: "arcade-best-bandit",
    icon:
      `<path d="M10 42V26M24 42V10M38 42V20"/><g fill="currentColor" stroke="none"><circle cx="10" cy="22" r="4"/><circle cx="24" cy="7" r="4"/><circle cx="38" cy="16" r="4"/></g><path d="M4 42h40"/>`,
  },
];

export const arcade_page = (): HtmlString => {
  const cards = arcade_games.map((g) =>
    html`
          <button type="button" class="arcade-card" data-game="${g.id}" data-best-key="${g.best}" aria-pressed="false">
            <svg class="arcade-card__icon" viewBox="0 0 48 48" aria-hidden="true">${
      new HtmlString(g.icon)
    }</svg>
            <span class="arcade-card__title">${g.title}</span>
            <span class="arcade-card__tag">${g.tagline}</span>
            <span class="arcade-card__best"></span>
          </button>`
  );
  return base({
    path: "/arcade.html",
    title: "Arcade — mbottoni",
    description:
      "Small browser games built on machine learning ideas: gradient descent, decision boundaries, Kalman filtering and bandits.",
    src: "/content/arcade/arcade.js",
    extra_css: "arcade.css",
    content: html`
      <section class="theme-page arcade">
        <header>
          <h1>Arcade</h1>
          <p>Small games built on ideas from the blog.</p>
        </header>
        <div class="arcade-shell">
          <div class="arcade-picker" role="group" aria-label="Games">${cards}
          </div>
          <div class="arcade-stage" data-state="loading">
            <div class="arcade-bar">
              <span class="arcade-bar__title"></span>
              <span class="arcade-bar__best">best <b>0</b></span>
              <span class="arcade-bar__actions">
                <button type="button" class="widget-btn" data-act="pause" disabled>Pause</button>
                <button type="button" class="widget-btn" data-act="restart" disabled>Restart</button>
                <button type="button" class="widget-btn" data-act="sound" aria-pressed="false">Sound off</button>
              </span>
            </div>
            <div class="arcade-screen">
              <canvas class="arcade-canvas" tabindex="-1" aria-label="Game screen"></canvas>
              <div class="arcade-overlay"></div>
            </div>
            <p class="arcade-help"></p>
          </div>
        </div>
        <noscript><p class="muted">The arcade needs JavaScript.</p></noscript>
      </section>
    `,
    body_end: new HtmlString(`<script defer src="/arcade/arcade.js"></script>`),
  });
};

export const search_page = (): HtmlString => {
  return base({
    path: "/search.html",
    title: "Search — mbottoni",
    description: "Search the blog.",
    src: "/src/templates.ts",
    content: html`
      <section class="theme-page">
        <header><h1>Search</h1></header>
        <input id="search-input" class="search-input" type="search"
          placeholder="Search posts…" autocomplete="off" autofocus>
        <ul id="search-results" class="post-list"></ul>
        <p id="search-empty" class="muted" hidden>No matches.</p>
      </section>
    `,
    body_end: new HtmlString(`<script>
(function () {
  var input = document.getElementById("search-input");
  var results = document.getElementById("search-results");
  var empty = document.getElementById("search-empty");
  var data = [];
  fetch("/search.json").then(function (r) { return r.json(); }).then(function (d) {
    data = d; render(input.value);
  });
  function score(item, terms) {
    var hay = (item.title + " " + item.summary + " " + (item.tags || []).join(" ")).toLowerCase();
    var s = 0;
    for (var i = 0; i < terms.length; i++) {
      var idx = hay.indexOf(terms[i]);
      if (idx === -1) return 0;
      s += item.title.toLowerCase().indexOf(terms[i]) !== -1 ? 3 : 1;
    }
    return s;
  }
  function render(q) {
    q = (q || "").trim().toLowerCase();
    results.innerHTML = "";
    if (!q) { empty.hidden = true; return; }
    var terms = q.split(/\\s+/);
    var matches = data.map(function (it) { return { it: it, s: score(it, terms) }; })
      .filter(function (m) { return m.s > 0; })
      .sort(function (a, b) { return b.s - a.s; })
      .slice(0, 30);
    empty.hidden = matches.length !== 0;
    matches.forEach(function (m) {
      var li = document.createElement("li");
      li.className = "post-card";
      var tags = (m.it.tags || []).map(function (t) { return "#" + t; }).join(" ");
      li.innerHTML = '<div class="post-card__body"><h3><span class="muted">' +
        m.it.date + '</span> · <a href="' + m.it.url + '">' + m.it.title +
        '</a></h3><p>' + (m.it.summary || "") + '</p><div class="tag-row muted">' +
        tags + '</div></div>';
      results.appendChild(li);
    });
  }
  input.addEventListener("input", function () { render(input.value); });
})();
</script>`),
  });
};

export const map_page = (map: MapData): HtmlString => {
  const byId = new Map(map.nodes.map((n) => [n.id, n]));
  const prereqs = map.edges.filter((e) => e.type === "prereq");
  // No-JS view of the same graph: each post with the posts to read first, in
  // publication order. With JS the page is only the graph.
  const reading = map.nodes
    .map((n) => ({
      node: n,
      first: prereqs.filter((e) => e.target === n.id).map((e) => byId.get(e.source)!),
    }))
    .filter((it) => it.first.length > 0);
  const count = (type: string) => map.edges.filter((e) => e.type === type).length;
  const in_theme = (key: string) => map.nodes.filter((n) => n.theme === key).length;
  const icon = (d: string) =>
    new HtmlString(
      `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`,
    );
  return base({
    path: "/map.html",
    title: "Concept map — mbottoni",
    description: "An interactive map of how the posts on this blog build on each other.",
    src: "/src/prereqs.ts",
    content: html`
      <section class="map-page">
        <div class="map-bar">
          <h1>Concept map</h1>
          <p class="map-count muted">${map.nodes.length} posts · ${count("prereq")} prerequisite links</p>
          <div class="map-themes" role="group" aria-label="Highlight a theme" hidden>${
      map.themes.map((t) =>
        html`<button type="button" class="map-chip" data-theme-key="${t.key}" aria-pressed="false"><span class="map-swatch map-swatch--${t.key}"></span><span class="map-chip__label">${t.title}</span><span class="map-chip__n">${in_theme(t.key)}</span></button>`
      )
    }</div>
        </div>
        <figure class="map-stage" hidden>
          <canvas class="map-tint" aria-hidden="true"></canvas>
          <svg class="map-svg" role="group" aria-label="Concept map. Each node is a post; arrows point from a post to the posts that build on it."></svg>
          <input class="map-search" type="search" placeholder="Find a post or #tag" aria-label="Find a post or #tag" autocomplete="off" spellcheck="false">
          <div class="map-legend">
            <span class="map-legend__item"><span class="map-key map-key--prereq"></span>builds on</span>
            <span class="map-legend__item"><span class="map-key map-key--series"></span>same series</span>
            <button type="button" class="map-legend__item map-legend__toggle" data-edge="tag" aria-pressed="false"><span class="map-key map-key--tag"></span>shared tags <span class="map-legend__n">${count("tag")}</span></button>
          </div>
          <div class="map-zoom">
            <button type="button" class="map-tool" data-zoom="in" aria-label="Zoom in" title="Zoom in">${icon("M8 3v10M3 8h10")}</button>
            <button type="button" class="map-tool" data-zoom="out" aria-label="Zoom out" title="Zoom out">${icon("M3 8h10")}</button>
            <button type="button" class="map-tool" data-zoom="reset" aria-label="Reset the map" title="Reset the map">${icon("M2.5 6V2.5H6M13.5 10v3.5H10M2.5 10v3.5H6M13.5 6V2.5H10")}</button>
            <button type="button" class="map-tool" data-zoom="full" aria-label="Full screen" title="Full screen" hidden>${icon("M6 2.5H2.5V6M10 13.5h3.5V10M2.5 2.5l4 4M13.5 13.5l-4-4")}</button>
          </div>
          <div class="map-tip" hidden></div>
          <aside class="map-panel" aria-label="Selected post" hidden></aside>
          <p class="map-hint" aria-hidden="true"></p>
        </figure>
        <noscript>
          <div class="map-fallback">
            <p class="muted">The interactive map needs JavaScript. These are the same reading paths as a list:
            every post with a suggested prerequisite, oldest first.</p>
            <ul class="related-list">
              ${
      reading.map((it) =>
        html`<li>
                <a href="${it.node.url}">${it.node.title}</a>
                <span class="muted">read first: ${
          it.first.map((f, i) => html`${i ? ", " : ""}<a href="${f.url}">${f.title}</a>`)
        }</span>
              </li>`
      )
    }
            </ul>
          </div>
        </noscript>
      </section>
    `,
    body_end: new HtmlString(`<script defer src="/js/map.js"></script>`),
  });
};

function toc_from_content(content: HtmlString): HtmlString {
  const re =
    /<h([23])\b[^>]*>\s*<a href="#([^"]+)">([\s\S]*?)<\/a>(?:<a class="heading-anchor"[^>]*>#<\/a>)?\s*<\/h\1>/g;
  const entries: { level: number; id: string; text: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(content.value)) !== null) {
    const text = m[3].replace(/<[^>]+>/g, "").trim();
    if (text) entries.push({ level: Number(m[1]), id: m[2], text });
  }
  if (entries.length < 2) return new HtmlString("");
  const items = entries.map((e) =>
    // `text` is already-rendered heading HTML with the tags stripped, so it
    // may hold entities like &rsquo; that must not be escaped again.
    html`<li class="toc-l${e.level}"><a href="#${e.id}">${
      new HtmlString(e.text)
    }</a></li>`
  );
  return html`
    <details class="toc" open>
      <summary>Contents</summary>
      <ul>${items}</ul>
    </details>
  `;
}

function post_nav(nav: PostNav): HtmlString {
  const link = (p: Post | undefined, label: string, cls: string) =>
    p
      ? html`<a class="post-nav__link ${cls}" href="${p.path}">
          <span class="post-nav__label">${label}</span>
          <span class="post-nav__title">${p.title}</span>
        </a>`
      : html`<span class="post-nav__link ${cls} post-nav__link--empty"></span>`;
  const chrono = nav.newer || nav.older
    ? html`<nav class="post-nav" aria-label="Chronological">
        ${link(nav.older, "← Older", "post-nav__prev")}
        ${link(nav.newer, "Newer →", "post-nav__next")}
      </nav>`
    : "";
  const inTheme = nav.themeNewer || nav.themeOlder
    ? html`<nav class="post-nav post-nav--theme" aria-label="Same theme">
        ${link(nav.themeOlder, "← Older in theme", "post-nav__prev")}
        ${link(nav.themeNewer, "Newer in theme →", "post-nav__next")}
      </nav>`
    : "";
  const related = nav.related.length
    ? html`<section class="related">
        <h2>Related posts</h2>
        <ul class="related-list">
          ${nav.related.map((p) =>
            html`<li>
              <a href="${p.path}">${p.title}</a>
              <span class="muted">${time(p.date)} · ${p.theme.title}</span>
            </li>`
          )}
        </ul>
      </section>`
    : "";
  return html`${prereq_line(nav.after, "Read next")}${related}${chrono}${inTheme}`;
}

// One-line list of prerequisite neighbours from src/prereqs.ts; renders
// nothing when the post has none in that direction.
function prereq_line(posts: Post[], label: string): HtmlString {
  if (posts.length === 0) return new HtmlString("");
  return html`<p class="prereq-line">
      <span class="prereq-line__label">${label}</span>
      ${
    posts.map((p, i) =>
      html`${
        i ? new HtmlString(`<span class="prereq-line__sep" aria-hidden="true">·</span>`) : ""
      }<a href="${p.path}">${p.title}</a>`
    )
  }
    </p>`;
}

// Reading progress bar + table-of-contents scroll-spy. Inlined only on post
// pages; both degrade to nothing without JS.
const post_scripts = `<script>
(function () {
  var bar = document.querySelector(".reading-progress__bar");
  var article = document.querySelector("article");
  if (bar && article) {
    var update = function () {
      var top = article.offsetTop;
      var h = article.offsetHeight - window.innerHeight;
      var p = h > 0 ? (window.scrollY - top) / h : 1;
      bar.style.transform = "scaleX(" + Math.min(1, Math.max(0, p)) + ")";
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
  }

  var toc = document.querySelector(".toc");
  if (!toc || !("IntersectionObserver" in window)) return;
  var links = {};
  toc.querySelectorAll("a[href^='#']").forEach(function (a) {
    links[decodeURIComponent(a.getAttribute("href").slice(1))] = a;
  });
  var ids = Object.keys(links);
  if (!ids.length) return;
  var visible = {};
  var setActive = function () {
    var first = null;
    for (var i = 0; i < ids.length; i++) {
      if (visible[ids[i]]) { first = ids[i]; break; }
    }
    ids.forEach(function (id) {
      links[id].classList.toggle("active", id === first);
    });
  };
  var obs = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { visible[e.target.id] = e.isIntersecting; });
    setActive();
  }, { rootMargin: "-10% 0px -70% 0px", threshold: 0 });
  ids.forEach(function (id) {
    var el = document.getElementById(id);
    if (el) obs.observe(el);
  });
})();
</script>`;

function series_box(post: Post, all: Post[]): HtmlString {
  const m = post.series;
  if (!m) return new HtmlString("");
  const parts = all
    .filter((p) => p.series?.series.key === m.series.key)
    .sort((a, b) => a.series!.index - b.series!.index);
  const items = parts.map((p) =>
    p === post
      ? html`<li class="series-box__current" aria-current="page">${p.title}</li>`
      : html`<li><a href="${p.path}">${p.title}</a></li>`
  );
  return html`
    <aside class="series-box">
      <div class="series-box__head">
        <span class="series-box__label">Series</span>
        <span class="series-box__title">${m.series.title}</span>
        <span class="muted">Part ${m.index + 1} of ${parts.length}</span>
      </div>
      ${m.series.description ? html`<p class="muted">${m.series.description}</p>` : ""}
      <ol class="series-box__list">${items}</ol>
    </aside>
  `;
}

function comments_section(post: Post): HtmlString {
  if (!comments.enabled || comments.exclude.has(post.slug.toLowerCase())) {
    return new HtmlString("");
  }
  // Giscus picks the discussion by pathname; theme is synced to the site's
  // dark-mode toggle via postMessage below.
  return html`
    <section class="comments" id="comments">
      <h2>Comments</h2>
      <div class="giscus"></div>
      <noscript><p class="muted">Comments are powered by <a href="https://giscus.app">giscus</a> and need JavaScript.</p></noscript>
    </section>
    <script>
    (function () {
      // Inject giscus with the theme the site is actually using (the toggle
      // persists in localStorage), rather than the OS preference.
      var siteTheme = function () {
        var t = document.documentElement.getAttribute("data-theme");
        if (t) return t === "dark" ? "dark" : "light";
        return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark" : "light";
      };
      var s = document.createElement("script");
      s.src = "https://giscus.app/client.js";
      var attrs = {
        "data-repo": "${comments.repo}",
        "data-repo-id": "${comments.repoId}",
        "data-category": "${comments.category}",
        "data-category-id": "${comments.categoryId}",
        "data-mapping": "pathname",
        "data-strict": "1",
        "data-reactions-enabled": "1",
        "data-emit-metadata": "0",
        "data-input-position": "top",
        "data-theme": siteTheme(),
        "data-lang": "en",
        "data-loading": "lazy",
        "crossorigin": "anonymous"
      };
      for (var k in attrs) s.setAttribute(k, attrs[k]);
      s.async = true;
      document.getElementById("comments").appendChild(s);

      // Follow the dark-mode toggle after load.
      new MutationObserver(function () {
        var frame = document.querySelector("iframe.giscus-frame");
        if (!frame) return;
        frame.contentWindow.postMessage(
          { giscus: { setConfig: { theme: siteTheme() } } },
          "https://giscus.app");
      }).observe(document.documentElement,
        { attributes: true, attributeFilter: ["data-theme"] });
    })();
    </script>
  `;
}

export function post(post: Post, spellcheck: boolean, nav: PostNav, all: Post[]): HtmlString {
  const meta = html`${time(post.date)} · ${post.readingTime} min read`;
  // Only posts that embed a widget pay for its script.
  const scripts = post.widgets
    .map((w) => `<script defer src="/widgets/${w}.js"></script>`);
  // Only pages with a `{.run}` code block load the in-browser runner.
  if (post.runnable) scripts.push(`<script defer src="/js/runner.js"></script>`);
  scripts.push(post_scripts);
  const body_end = new HtmlString(scripts.join("\n"));
  return base({
    src: post.src,
    title: post.title,
    description: post.summary,
    path: post.path,
    image: post.image,
    body_end,
    content: html`
      <div class="reading-progress" aria-hidden="true"><div class="reading-progress__bar"></div></div>
      <div class="theme-banner">
        <span>Filed under</span>
        <a class="theme-pill" href="${post.theme.path}">
          ${post.theme.title}
        </a>
        <span class="post-meta">${meta}</span>
      </div>
      ${series_box(post, all)}
      ${prereq_line(nav.before, "Before reading this")}
      ${toc_from_content(post.content)}
      <article ${
      spellcheck ? 'contentEditable="true"' : ""
    }>\n${post.content}</article>
      ${tag_pills(post.tags)}
      ${post_nav(nav)}
      ${comments_section(post)}
    `,
  });
}

export const theme_page = (theme: ThemeConfig, posts: Post[]): HtmlString => {
  const items = posts.map((post) =>
    html`
      <li class="post-card">
        <div class="post-card__media">
          ${
      post.image
        ? html`<a href="${post.path}"><img src="${post.image}" alt="${post.title} preview"></a>`
        : ""
    }
        </div>
        <div class="post-card__body">
          <h3>${time(post.date)} · <a href="${post.path}">${post.title}</a></h3>
          <p>${post.summary}</p>
          ${tag_pills(post.tags)}
        </div>
      </li>
    `
  );

  return base({
    path: theme.path,
    title: `${theme.title} — mbottoni`,
    description: theme.description,
    src: "/src/templates.ts",
    content: html`
      <section class="theme-page">
        <header class="theme-section">
          <h1>${theme.title}</h1>
          <p>${theme.description}</p>
        </header>
        <ul class="post-list">
          ${items}
        </ul>
      </section>
    `,
  });
};

export function time(date: Date): HtmlString {
  const human = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const machine = yyyy_mm_dd(date);
  return html`<time datetime="${machine}">${human}</time>`;
}

function yyyy_mm_dd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export const feed = (posts: Post[]): HtmlString => {
  const entries = posts.slice(0, 10).map(feed_entry);

  return html`<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
<link href="${site_url}/feed.xml" rel="self" type="application/atom+xml"/>
<link href="${site_url}" rel="alternate" type="text/html"/>
<updated>${new Date().toISOString()}</updated>
<id>${site_url}/feed.xml</id>
<title type="html">mbottoni</title>
<subtitle>${blurb}</subtitle>
<author><name>${author}</name></author>
${entries}
</feed>
`;
};

export const feed_entry = (post: Post): HtmlString => {
  return html`
<entry>
<title type="text">${post.title}</title>
<link href="${site_url}${post.path}" rel="alternate" type="text/html" title="${post.title}" />
<published>${yyyy_mm_dd(post.date)}T00:00:00+00:00</published>
<updated>${yyyy_mm_dd(post.date)}T00:00:00+00:00</updated>
<id>${site_url}${post.path.replace(".html", "")}</id>
<author><name>${author}</name></author>
<summary type="html"><![CDATA[${post.summary}]]></summary>
<content type="html" xml:base="${site_url}${post.path}"><![CDATA[${post.content}]]></content>
</entry>
`;
};

export function html(
  strings: ArrayLike<string>,
  ...values: any[]
): HtmlString {
  function content(value: any): string[] {
    if (value === undefined) return [];
    if (value instanceof HtmlString) return [value.value];
    if (Array.isArray(value)) return value.flatMap(content);
    return [escapeHtml(value)];
  }
  return new HtmlString(
    String.raw({ raw: strings }, ...values.map((it) => content(it).join(""))),
  );
}

export class HtmlString {
  constructor(public value: string) {
  }
  push(other: HtmlString) {
    this.value = `${this.value}\n${other.value}`;
  }
}

function escapeHtml(data: any): string {
  return `${data}`
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
