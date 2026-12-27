"""
Figures for content/posts/2026-12-27-kaggle-two-medals.dj.

Every number is typed in from a source of record:
  - Biohub: my post-mortem (leaderboards and submission history from the Kaggle API, 2026-10-11)
    and the 1st-place write-up.
  - CASMI: `kaggle competitions submissions` for my own entries (2026-12-27), and
    assets/data/v13_attribution.md in github.com/CarsonBurke/casmi for the winner's.

Regenerate:
  uv run --with numpy --with matplotlib python scripts/post-assets/kaggle_two_medals_figs.py
"""
import os

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "content", "assets", "graph_rl")

BG = "#fdfdfc"
INK = "#282828"
MUTED = "#78808c"
GRID = "#e4e4e0"
RED = "#ba3925"  # private LB / mine
BLUE = "#2156a5"  # public LB / winner
GREEN = "#2f7d4f"
SOFT_RED = "#f6e3df"
SOFT_BLUE = "#e1e9f5"
SOFT_GREY = "#efefec"

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 11,
    "axes.edgecolor": MUTED,
    "axes.labelcolor": INK,
    "text.color": INK,
    "xtick.color": MUTED,
    "ytick.color": MUTED,
    "axes.spines.top": False,
    "axes.spines.right": False,
    "figure.facecolor": BG,
    "axes.facecolor": BG,
    "savefig.facecolor": BG,
})


def save(fig, name):
    path = os.path.join(OUT, name)
    fig.savefig(path, dpi=160, bbox_inches="tight", pad_inches=0.25)
    plt.close(fig)
    print("wrote", os.path.normpath(path))


# ---------------------------------------------------------------- hero: two slope charts
def hero():
    fig, axes = plt.subplots(1, 2, figsize=(10, 4.6))
    panels = [
        ("Biohub cell tracking", (0.9571, 0.9194), (0.9764, 0.9776), 0.9200, "bronze 0.9200", (0.905, 0.985)),
        ("CASMI molecule ID", (0.532, 0.370), (0.529, 0.509), 0.374, "bronze ≈ 0.374", (0.33, 0.56)),
    ]
    for ax, (title, me, win, cut, cut_label, ylim) in zip(axes, panels):
        ax.plot([0, 1], win, color=BLUE, lw=2.5, marker="o", ms=8)
        ax.plot([0, 1], me, color=RED, lw=2.5, marker="o", ms=8)
        ax.plot([0.72, 1.28], [cut, cut], color=MUTED, lw=1, ls="--")
        ax.text(1.3, cut, cut_label, color=MUTED, va="bottom", fontsize=9)
        fmt = "{:.3f}"
        span = ylim[1] - ylim[0]
        up = win[0] > me[0]
        ax.text(-0.08, win[0] + (0.02 if up else -0.02) * span, fmt.format(win[0]), color=BLUE, ha="right",
                va="bottom" if up else "top")
        ax.text(-0.08, me[0] + (-0.02 if up else 0.02) * span, fmt.format(me[0]), color=RED, ha="right",
                va="top" if up else "bottom")
        ax.text(1.06, win[1], "winner " + fmt.format(win[1]), color=BLUE, va="bottom", fontweight="bold")
        ax.text(1.06, me[1] - 0.03 * span, "mine " + fmt.format(me[1]), color=RED, va="top", fontweight="bold")
        ax.set_xlim(-0.45, 1.85)
        ax.set_ylim(*ylim)
        ax.set_xticks([0, 1])
        ax.set_xticklabels(["public LB", "private LB"], color=INK)
        ax.set_yticks([])
        ax.spines["left"].set_visible(False)
        ax.set_title(title, loc="left", fontweight="bold")
    fig.suptitle("Same story twice: my score fell from public to private, the winner's did not",
                 x=0.02, ha="left", fontsize=12.5)
    fig.tight_layout(rect=(0, 0, 1, 0.94))
    save(fig, "kaggle_hero.png")


# ---------------------------------------------------------------- dumbbell helper
def dumbbell(rows, title, name, xlim, note=None, height=None, highlight=()):
    fig, ax = plt.subplots(figsize=(9.5, height or 0.5 * len(rows) + 1.6))
    for i, (label, pub, priv) in enumerate(rows):
        y = len(rows) - 1 - i
        ax.plot([pub, priv], [y, y], color=GRID, lw=3, zorder=1)
        ax.scatter([pub], [y], color=BLUE, s=70, zorder=2)
        ax.scatter([priv], [y], color=RED, s=70, zorder=2)
    ax.set_yticks(range(len(rows)))
    ax.set_yticklabels([r[0] for r in rows][::-1], color=INK)
    for tick, row in zip(ax.get_yticklabels(), rows[::-1]):
        if row[0] in highlight:
            tick.set_fontweight("bold")
    ax.set_xlim(*xlim)
    ax.grid(axis="x", color=GRID, lw=0.8)
    ax.set_axisbelow(True)
    ax.spines["left"].set_visible(False)
    ax.tick_params(axis="y", length=0)
    ax.scatter([], [], color=BLUE, s=70, label="public LB")
    ax.scatter([], [], color=RED, s=70, label="private LB")
    ax.legend(frameon=False, loc="lower left", ncol=2, bbox_to_anchor=(0, 1.0))
    if note:
        fig.text(0.01, -0.02, note, color=MUTED, fontsize=9, ha="left", va="top")
    fig.tight_layout()
    save(fig, name)


def biohub_shakeup():
    rows = [
        ("1st (winner)", 0.97635, 0.97759),
        ("2nd", 0.96842, 0.97041),
        ("3rd (public rank 1)", 0.97898, 0.96714),
        ("4th", 0.96987, 0.96234),
        ("5th", 0.97167, 0.95462),
        ("36th (public rank 2)", 0.97676, 0.93750),
        ("431st (me)", 0.95712, 0.91936),
    ]
    dumbbell(rows, "Biohub: public vs private score", "kaggle_biohub_shakeup.png", (0.90, 0.985),
             note="Axis starts at 0.90. The winner is the only row where the private dot is not left of the public one.",
             highlight=("431st (me)", "1st (winner)"))


def biohub_heads():
    rows = [
        ("densad (selected)", 0.95707, 0.91935),
        ("public line, verbatim", 0.95387, 0.91780),
        ("public line, division veto 0.20", 0.95361, 0.92055),
        ("densad + my 120-movie head", 0.95280, 0.92155),
        ("densad + my 40-movie head", 0.95102, 0.92520),
        ("densad + my 120-movie head (zero mean)", 0.94911, 0.92188),
        ("public line + my 40-movie head", 0.94813, 0.92696),
        ("densad, no head", 0.94812, 0.91520),
    ]
    fig, ax = plt.subplots(figsize=(9.5, 5.4))
    for i, (label, pub, priv) in enumerate(rows):
        y = len(rows) - 1 - i
        ax.plot([pub, priv], [y, y], color=GRID, lw=3, zorder=1)
        ax.scatter([pub], [y], color=BLUE, s=70, zorder=2)
        ax.scatter([priv], [y], color=RED, s=70, zorder=2)
    for cut, lab in [(0.9200, "bronze"), (0.9234, "silver")]:
        ax.axvline(cut, color=MUTED, lw=1, ls="--")
        ax.text(cut, len(rows) - 0.35, lab, color=MUTED, fontsize=9, ha="center")
    ax.set_yticks(range(len(rows)))
    ax.set_yticklabels([r[0] for r in rows][::-1], color=INK)
    for tick, row in zip(ax.get_yticklabels(), rows[::-1]):
        if "my" in row[0]:
            tick.set_color(RED)
    ax.set_xlim(0.912, 0.960)
    ax.set_ylim(-0.6, len(rows) - 0.1)
    ax.grid(axis="x", color=GRID, lw=0.8)
    ax.set_axisbelow(True)
    ax.spines["left"].set_visible(False)
    ax.tick_params(axis="y", length=0)
    ax.scatter([], [], color=BLUE, s=70, label="public LB")
    ax.scatter([], [], color=RED, s=70, label="private LB")
    ax.legend(frameon=False, loc="lower left", ncol=2, bbox_to_anchor=(0, 1.0))
    fig.tight_layout()
    save(fig, "kaggle_biohub_heads.png")


# ---------------------------------------------------------------- CASMI trajectories
def casmi_tracks():
    # (label, public, private): each new base line I moved to, in order. Probes left out.
    mine = [
        ("mass\nonly", 0.092, 0.120),
        ("library\nsearch", 0.138, 0.159),
        ("fork", 0.350, 0.286),
        ("port", 0.440, 0.362),
        ("port", 0.467, 0.355),
        ("port", 0.479, 0.352),
        ("port", 0.492, 0.359),
        ("port", 0.495, 0.367),
        ("port", 0.500, 0.367),
        ("port", 0.511, 0.362),
        ("port", 0.524, 0.364),
        ("port", 0.531, 0.364),
        ("port", 0.532, 0.370),
    ]
    winner = [
        ("retrieval\n+ ranker", 0.320, 0.318),
        ("graph\ntower", 0.381, 0.355),
        ("forward\nmodel", 0.465, 0.421),
        ("peak\nreadout", 0.458, 0.426),
        ("graph\nedits", 0.484, 0.402),
        ("writer\nrerank", 0.498, 0.435),
        ("512\nwrites", 0.510, 0.457),
        ("kinetics", 0.518, 0.494),
        ("Stage B", 0.526, 0.505),
        ("physics\nv2", 0.529, 0.509),
    ]
    fig, axes = plt.subplots(1, 2, figsize=(12.5, 4.9), sharey=True)
    for ax, rows, title in [
        (axes[0], mine, "Mine: every base line I moved to"),
        (axes[1], winner, "Winner: each component added (from the winner's attribution table)"),
    ]:
        xs = range(len(rows))
        pub = [r[1] for r in rows]
        priv = [r[2] for r in rows]
        ax.fill_between(xs, pub, priv, color=SOFT_GREY, zorder=0)
        ax.plot(xs, pub, color=BLUE, lw=2.2, marker="o", ms=5, label="public LB")
        ax.plot(xs, priv, color=RED, lw=2.2, marker="o", ms=5, label="private LB")
        ax.set_xticks(list(xs))
        ax.set_xticklabels([r[0] for r in rows], fontsize=7.5)
        ax.grid(axis="y", color=GRID, lw=0.8)
        ax.set_axisbelow(True)
        ax.set_title(title, loc="left", fontsize=11, fontweight="bold")
        ax.text(len(rows) - 1 + 0.15, pub[-1], f"{pub[-1]:.3f}", color=BLUE, va="center", fontsize=9)
        ax.text(len(rows) - 1 + 0.15, priv[-1], f"{priv[-1]:.3f}", color=RED, va="center", fontsize=9)
        ax.set_xlim(-0.5, len(rows) - 1 + 1.0)
    axes[0].set_ylabel("MRR@25")
    axes[0].legend(frameon=False, loc="lower right")
    axes[0].annotate("my own\nbaselines", xy=(0.5, 0.2), ha="center", fontsize=9, color=INK)
    axes[0].annotate("two months of ports:\npublic +0.092, private +0.008", xy=(8, 0.43), ha="center",
                     fontsize=9.5, color=INK)
    fig.tight_layout()
    save(fig, "kaggle_casmi_tracks.png")


# ---------------------------------------------------------------- pipeline diagrams
def box(ax, x, y, w, h, title, body="", fc=SOFT_GREY, ec=MUTED, title_color=INK):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.02,rounding_size=0.12",
                                fc=fc, ec=ec, lw=1.2))
    if body:
        ax.text(x + w / 2, y + h - 0.2, title, ha="center", va="top", fontweight="bold",
                fontsize=9.5, color=title_color)
        ax.text(x + w / 2, y + h - 0.62, body, ha="center", va="top", fontsize=8, color=INK,
                linespacing=1.35)
    else:
        ax.text(x + w / 2, y + h / 2, title, ha="center", va="center", fontweight="bold",
                fontsize=9.5, color=title_color)


def arrow(ax, x0, y0, x1, y1, color=MUTED):
    ax.add_patch(FancyArrowPatch((x0, y0), (x1, y1), arrowstyle="-|>", mutation_scale=13,
                                 color=color, lw=1.4, shrinkA=0, shrinkB=0))


def lane(ax, y, h, label, color):
    ax.text(0.0, y + h + 0.22, label, fontsize=11, fontweight="bold", color=color, va="bottom")


def biohub_pipelines():
    fig, ax = plt.subplots(figsize=(12.5, 6.6))
    ax.set_xlim(-0.2, 20.2)
    ax.set_ylim(0, 10.4)
    ax.axis("off")

    # winner lane
    y, h = 6.0, 3.0
    lane(ax, y, h, "1st place: three self-trained models, 5 folds each, one greedy decode", BLUE)
    w = 4.2
    xs = [0.0, 5.2, 10.4, 15.6]
    items = [
        ("1. Detector", "3D U-Net, 3.1 M params\nforeground + flow to centre\n→ one mask per cell\n\nMAE pretrain, 1,800 hand-\npainted masks, pseudo-labels"),
        ("2. Soon Net", "3D CNN + transformer, 0.74 M\ncrops at t−1, t, t+1\n→ interphase / soon to divide /\njust divided\n→ maps: where was I, where\nwill I be, where are daughters"),
        ("3. Linker", "cross-attention, frames t ↔ t+1\npair head: score every link\nfork head: no child / 1 child /\n2 children (137 options)\n\ndivisions decided here"),
        ("Greedy decode", "sort options by\nlog p(option) − log p(none)\n\nno distance gate\nno threshold, no ILP\n\n+ 4 small clean-up rules"),
    ]
    for x, (t, b) in zip(xs, items):
        box(ax, x, y, w, h, t, b, fc=SOFT_BLUE, ec=BLUE, title_color=BLUE)
    for x in xs[:-1]:
        arrow(ax, x + w + 0.08, y + h / 2, x + 5.2 - 0.08, y + h / 2, BLUE)

    # my lane
    y2, h2 = 1.0, 3.0
    lane(ax, y2, h2, "Mine: a public notebook with public weights, plus one table", RED)
    w2 = 2.9
    xs2 = [0.0, 3.42, 6.84, 10.26, 13.68, 17.1]
    items2 = [
        ("Detector", "public temporal\n3D U-Net, 2 seeds\nheatmap peaks\n\ntrained on every\ntraining volume", SOFT_GREY, MUTED),
        ("Coord. head", "public MLP\n224→32→3\nshifts each point\nby ≤ 2 µm", SOFT_GREY, MUTED),
        ("Edge scorer\n+ ILP", "\n\npublic transformer\nILP over edges\n(then overwritten)", SOFT_GREY, MUTED),
        ("Motion relink", "Hungarian on a\ngeometric cost,\nµm gates, gap fill\n\nthese edges ship", SOFT_GREY, MUTED),
        ("Division rules", "distance gates,\nmutual-nearest,\nrate caps,\npublic CNN veto\n\nafter linking", SOFT_GREY, MUTED),
        ("densad (mine)", "gate table keyed\non detections\nper frame\n\n+0.003 public\n+0.0016 private", SOFT_RED, RED),
    ]
    for x, (t, b, fc, ec) in zip(xs2, items2):
        box(ax, x, y2, w2, h2, t, b, fc=fc, ec=ec, title_color=RED if ec == RED else INK)
    for x in xs2[:-1]:
        arrow(ax, x + w2 + 0.06, y2 + h2 / 2, x + 3.42 - 0.06, y2 + h2 / 2, MUTED)

    ax.text(0.0, 0.35, "Grey = weights and rules I did not train or design. Dozens of hand-set thresholds, "
            "tuned by the whole public family on one embryo.", fontsize=9, color=MUTED)
    save(fig, "kaggle_biohub_pipelines.png")


def casmi_pipelines():
    fig, ax = plt.subplots(figsize=(12.5, 6.8))
    ax.set_xlim(-0.2, 20.2)
    ax.set_ylim(0, 10.8)
    ax.axis("off")

    y, h = 6.4, 3.0
    lane(ax, y, h, "1st place: every weight trained from scratch, a 29-parameter final layer", BLUE)
    w = 4.2
    xs = [0.0, 5.2, 10.4, 15.6]
    items = [
        ("Stage 1: shortlist", "library match + analogs\nneural inverse retrieval over\na 91 M-compound index\n(PubChem, COCONUT, LOTUS)\n\n0.318 private on its own"),
        ("Stage A: rerank + write", "forward fragmentation model\nscores each candidate\n\nSMILES writer samples 512\nde novo molecules, ranked by\nlog p(mol|spec) − log p(mol)"),
        ("Stage B: isomers", "same-formula candidates\nrescored by three families:\nforward fragmentation DAGs,\nIsoFormer, TreeCross\n\n96.5% of errors live here"),
        ("Decision layer", "29 parameters\n\narm 1: reorder only\nwithin a formula\narm 2: catalogue vs\nde novo, 6-feature gate"),
    ]
    for x, (t, b) in zip(xs, items):
        box(ax, x, y, w, h, t, b, fc=SOFT_BLUE, ec=BLUE, title_color=BLUE)
    for x in xs[:-1]:
        arrow(ax, x + w + 0.08, y + h / 2, x + 5.2 - 0.08, y + h / 2, BLUE)
    ax.text(0.0, 5.85, "Gate on every model (SwapGuard): shuffle spectra across queries; "
            "the score must fall to chance.", fontsize=9.5, color=BLUE)

    y2, h2 = 1.0, 3.0
    lane(ax, y2, h2, "Mine: the public notebook stack, copied forward as it grew", RED)
    xs2 = [0.0, 5.2, 10.4, 15.6]
    items2 = [
        ("Candidates", "PubChem / COCONUT pool\nin a mass window\n\npublic spectral libraries", SOFT_GREY, MUTED),
        ("Scorers (public weights)", "spectrum → fingerprint nets\nGLACIER, ICEBERG, DreaMS\ngradient-boosted rankers\n\ntraining sets partly unknown", SOFT_GREY, MUTED),
        ("Rule cells (public)", "rank fusion, dedup fill,\npopularity prior, NP tier,\nrank-1 lock, rank-1 swap,\nMASS-TOP8, PubChem return\n\neach tuned on the public LB", SOFT_GREY, MUTED),
        ("My cells on top", "guards, gated variants,\nmy own fingerprint model\nblended into ranks 2–25\n\npublic −0.004\nprivate +0.006 (not picked)", SOFT_RED, RED),
    ]
    for x, (t, b, fc, ec) in zip(xs2, items2):
        box(ax, x, y2, w, h2, t, b, fc=fc, ec=ec, title_color=RED if ec == RED else INK)
    for x in xs2[:-1]:
        arrow(ax, x + w + 0.08, y2 + h2 / 2, x + 5.2 - 0.08, y2 + h2 / 2, MUTED)
    ax.text(0.0, 0.35, "Grey = weights and rules from public notebooks. 1,229 teams ended on this exact public score.",
            fontsize=9, color=MUTED)
    save(fig, "kaggle_casmi_pipelines.png")


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    hero()
    biohub_shakeup()
    biohub_heads()
    casmi_tracks()
    biohub_pipelines()
    casmi_pipelines()
