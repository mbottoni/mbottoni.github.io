"""
Figures for content/posts/2026-12-28-fisher-rao.dj.

The geometry and gradient figures are computed here. The benchmark numbers are typed in
from github.com/mbottoni/fisher-rao-ml, reports/results/:
  - dimred_stress_aggregated.csv (noisy_affinity rows, mean over 2 datasets x 4 corruption types)
  - dimred_stress_baseline_power_summary.csv (win counts out of 48 cells)

Regenerate:
  uv run --with numpy --with matplotlib python scripts/post-assets/fisher_rao_figs.py
"""
import os

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "content", "assets", "foundations")

BG = "#fdfdfc"
INK = "#282828"
MUTED = "#78808c"
GRID = "#e4e4e0"
RED = "#ba3925"  # Fisher-Rao
BLUE = "#2156a5"  # KL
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


def kl(p, q):
    return np.sum(p * np.log(p / q), axis=0)


def fr2(p, q):
    return (2 * np.arccos(np.clip(np.sum(np.sqrt(p * q), axis=0), 0, 1))) ** 2


# ---------------------------------------------------------------- the square-root map
def hero():
    fig, axes = plt.subplots(1, 2, figsize=(10.5, 4.8))
    p, q = 0.9, 0.2  # two Bernoulli distributions, written by P(heads)

    ax = axes[0]
    ax.plot([0, 1], [1, 0], color=MUTED, lw=2)
    for v, c, name in [(p, BLUE, "p"), (q, RED, "q")]:
        ax.scatter([v], [1 - v], color=c, s=80, zorder=3)
        ax.text(v + 0.04, 1 - v + 0.04, f"{name} = ({v:.1f}, {1 - v:.1f})", color=c)
    ax.set_xlabel("P(heads)")
    ax.set_ylabel("P(tails)")
    ax.set_title("The simplex: a straight segment", loc="left", fontweight="bold", fontsize=11)
    ax.set_xlim(-0.02, 1.3)
    ax.set_ylim(-0.02, 1.15)
    ax.set_aspect("equal")

    ax = axes[1]
    t = np.linspace(0, np.pi / 2, 200)
    ax.plot(np.cos(t), np.sin(t), color=MUTED, lw=2)
    a_p, a_q = np.arccos(np.sqrt(p)), np.arccos(np.sqrt(q))
    arc = np.linspace(a_p, a_q, 100)
    ax.plot(np.cos(arc), np.sin(arc), color=INK, lw=4.5, solid_capstyle="round")
    ax.plot([np.cos(a_p), np.cos(a_q)], [np.sin(a_p), np.sin(a_q)], color=MUTED, lw=1.3, ls="--")
    for a, c, name in [(a_p, BLUE, "√p"), (a_q, RED, "√q")]:
        ax.plot([0, np.cos(a)], [0, np.sin(a)], color=c, lw=1.2)
        ax.scatter([np.cos(a)], [np.sin(a)], color=c, s=80, zorder=3)
        ax.text(np.cos(a) + 0.04, np.sin(a) + 0.03, name, color=c, fontsize=12)
    mid = (a_p + a_q) / 2
    ax.text(1.12 * np.cos(mid), 1.12 * np.sin(mid), "arc = angle θ", color=INK, fontsize=10)
    ax.text(0.2 * np.cos(mid), 0.2 * np.sin(mid), "θ", color=INK, fontsize=12, ha="center", va="center")
    d = 2 * (a_q - a_p)
    fig.text(0.5, 0.02, f"Fisher-Rao = 2θ = {d:.2f} (never more than π)   ·   dashed chord = Hellinger   ·   "
             f"KL(p‖q) = {kl(np.array([p, 1 - p]), np.array([q, 1 - q])):.2f},"
             f"  KL(q‖p) = {kl(np.array([q, 1 - q]), np.array([p, 1 - p])):.2f}",
             fontsize=9.5, color=MUTED, ha="center")
    ax.set_xlabel("√P(heads)")
    ax.set_ylabel("√P(tails)")
    ax.set_title("After the square-root map: an arc of the unit circle", loc="left", fontweight="bold",
                 fontsize=11)
    ax.set_xlim(-0.02, 1.3)
    ax.set_ylim(-0.02, 1.15)
    ax.set_aspect("equal")
    fig.tight_layout()
    fig.subplots_adjust(bottom=0.22)
    save(fig, "fisher_rao_hero.png")


# ---------------------------------------------------------------- pressure on a false edge
def pressure():
    alpha = 0.05  # mass the (wrong) target puts on the false edge
    u = np.logspace(-6, np.log10(0.3), 600)  # mass the embedding puts on it
    p = np.array([np.full_like(u, alpha), np.full_like(u, 1 - alpha)])
    q = np.array([u, 1 - u])
    L_kl, L_fr = kl(p, q), fr2(p, q)
    g_kl = np.abs(np.gradient(L_kl, u))
    g_fr = np.abs(np.gradient(L_fr, u))

    # check the two rates on the far-left decade: slopes of log|grad| vs log u
    lo = u < 1e-4
    s_kl = np.polyfit(np.log(u[lo]), np.log(g_kl[lo]), 1)[0]
    s_fr = np.polyfit(np.log(u[lo]), np.log(g_fr[lo]), 1)[0]
    print(f"gradient slopes as u -> 0: KL {s_kl:.3f} (theory -1), FR^2 {s_fr:.3f} (theory -0.5)")

    fig, axes = plt.subplots(1, 2, figsize=(11, 4.3))
    ax = axes[0]
    ax.plot(u, L_kl, color=BLUE, lw=2.3, label="KL(p‖q)")
    ax.plot(u, L_fr, color=RED, lw=2.3, label="Fisher-Rao²")
    ax.axvline(alpha, color=MUTED, lw=1, ls="--")
    ax.text(alpha * 1.15, 0.52, "q = p", color=MUTED, fontsize=9)
    ax.set_xscale("log")
    ax.set_xlabel("mass the embedding puts on the false edge, u")
    ax.set_ylabel("loss")
    ax.set_title("Loss for ignoring a false edge", loc="left", fontweight="bold", fontsize=11)
    ax.legend(frameon=False, loc="upper center")
    ax.grid(color=GRID, lw=0.8)

    ax = axes[1]
    ax.plot(u, g_kl, color=BLUE, lw=2.3, label="KL: grows like 1/u")
    ax.plot(u, g_fr, color=RED, lw=2.3, label="Fisher-Rao²: grows like 1/√u")
    ax.axvline(alpha, color=MUTED, lw=1, ls="--")
    ax.set_xscale("log")
    ax.set_yscale("log")
    ax.set_ylim(1e-2, 1e5)
    ax.set_xlabel("mass the embedding puts on the false edge, u")
    ax.set_ylabel("|d loss / du|")
    ax.set_title("Pull towards obeying it", loc="left", fontweight="bold", fontsize=11)
    ax.legend(frameon=False, loc="upper right")
    ax.grid(color=GRID, lw=0.8)
    fig.tight_layout()
    save(fig, "fisher_rao_pressure.png")


# ---------------------------------------------------------------- the stress-test protocol
def box(ax, x, y, w, h, title, body, fc=SOFT_GREY, ec=MUTED, title_color=INK):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.02,rounding_size=0.12",
                                fc=fc, ec=ec, lw=1.2))
    ax.text(x + w / 2, y + h - 0.2, title, ha="center", va="top", fontweight="bold", fontsize=9.5,
            color=title_color)
    ax.text(x + w / 2, y + h - 0.62, body, ha="center", va="top", fontsize=8.2, color=INK, linespacing=1.35)


def arrow(ax, x0, y0, x1, y1, color=MUTED):
    ax.add_patch(FancyArrowPatch((x0, y0), (x1, y1), arrowstyle="-|>", mutation_scale=13, color=color,
                                 lw=1.4, shrinkA=0, shrinkB=0))


def protocol():
    fig, ax = plt.subplots(figsize=(12.5, 4.4))
    ax.set_xlim(-0.2, 20.2)
    ax.set_ylim(0, 6.6)
    ax.axis("off")
    w, h = 4.1, 2.4
    box(ax, 0.0, 2.1, w, h, "1. Clean affinities", "300 points (blobs or digits)\nGaussian kernel → P_clean\nthe true neighbours")
    box(ax, 5.3, 2.1, w, h, "2. Inject false edges", "add 2.5%–30% of the mass to\ncross-label pairs → P_train\n\nuniform, hub, block, boundary")
    box(ax, 10.6, 3.7, w, h, "3a. Embed with KL", "minimise KL(P_train ‖ Q)\nAdam, 500 steps\nsame init, same seed",
        fc=SOFT_BLUE, ec=BLUE, title_color=BLUE)
    box(ax, 10.6, 0.5, w, h, "3b. Embed with FR", "minimise d_FR(P_train, Q)²\nAdam, 500 steps\nsame init, same seed",
        fc=SOFT_RED, ec=RED, title_color=RED)
    box(ax, 15.9, 2.1, w, h, "4. Score against CLEAN", "trustworthiness, clean recall,\nfalse edges kept as\nneighbours, Q mass on\nfalse edges")
    arrow(ax, 4.18, 3.3, 5.22, 3.3)
    arrow(ax, 9.48, 3.6, 10.52, 4.7, BLUE)
    arrow(ax, 9.48, 3.0, 10.52, 1.9, RED)
    arrow(ax, 14.78, 4.7, 15.82, 3.7, BLUE)
    arrow(ax, 14.78, 1.9, 15.82, 2.9, RED)
    ax.text(0.0, 0.05, "2 datasets × 4 corruption types × 6 levels = 48 cells, 10 paired seeds each.",
            fontsize=9, color=MUTED)
    save(fig, "fisher_rao_protocol.png")


# ---------------------------------------------------------------- results
LEVELS = [0.0, 0.025, 0.05, 0.1, 0.15, 0.2, 0.3]
STRESS = {
    "share of false edges kept as neighbours ↓": (
        [0.0, 0.3835, 0.4011, 0.3945, 0.3870, 0.3714, 0.3622],
        [0.0, 0.1967, 0.2206, 0.2295, 0.2319, 0.2234, 0.2238]),
    "trustworthiness ↑": (
        [0.9098, 0.9004, 0.8931, 0.8810, 0.8674, 0.8569, 0.8332],
        [0.9108, 0.9074, 0.9049, 0.9016, 0.8991, 0.8968, 0.8897]),
    "recall of clean neighbours ↑": (
        [0.3467, 0.3219, 0.3062, 0.2890, 0.2796, 0.2768, 0.2636],
        [0.3465, 0.3350, 0.3279, 0.3207, 0.3179, 0.3148, 0.3043]),
}


def stress():
    fig, axes = plt.subplots(1, 3, figsize=(12.5, 3.9))
    for ax, (title, (k, f)) in zip(axes, STRESS.items()):
        ax.plot(LEVELS, k, color=BLUE, lw=2.3, marker="o", ms=5, label="KL")
        ax.plot(LEVELS, f, color=RED, lw=2.3, marker="o", ms=5, label="Fisher-Rao")
        ax.set_title(title, loc="left", fontsize=10.5, fontweight="bold")
        ax.set_xlabel("false-edge mass injected into the target")
        ax.grid(color=GRID, lw=0.8)
    axes[0].legend(frameon=False, loc="lower right")
    fig.tight_layout()
    save(fig, "fisher_rao_stress.png")


def wins():
    rows = ["Smoothed KL", "Capped KL", "FR + KL hybrid", "Hellinger", "Jensen-Shannon", "Fisher-Rao"]
    cols = ["false edges\nkept ↓", "Q mass on\nfalse edges ↓", "trust-\nworthiness ↑", "clean\nrecall ↑", "silhouette ↑"]
    data = np.array([
        [6, 0, 27, 27, 28],
        [0, 0, 0, 0, 0],
        [46, 48, 41, 41, 30],
        [47, 48, 45, 44, 31],
        [47, 48, 44, 39, 30],
        [47, 48, 46, 42, 31],
    ])
    fig, ax = plt.subplots(figsize=(8.6, 4.2))
    ax.imshow(data, cmap="Reds", vmin=0, vmax=60, aspect="auto")
    ax.set_xticks(range(len(cols)))
    ax.set_xticklabels(cols, color=INK, fontsize=9.5)
    ax.set_yticks(range(len(rows)))
    ax.set_yticklabels(rows, color=INK)
    ax.xaxis.tick_top()
    ax.tick_params(length=0)
    for s in ax.spines.values():
        s.set_visible(False)
    for i in range(len(rows)):
        for j in range(len(cols)):
            ax.text(j, i, f"{data[i, j]}/48", ha="center", va="center", fontsize=10,
                    color="white" if data[i, j] > 40 else INK)
    fig.tight_layout()
    save(fig, "fisher_rao_wins.png")


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    hero()
    pressure()
    protocol()
    stress()
    wins()
