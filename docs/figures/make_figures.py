#!/usr/bin/env python3
"""Generates the SVG figures used in the README and docs (docs/img/*.svg), in a light and a dark variant.

Pure standard library. Two kinds of figures:

  * computed here  : messages-per-block, security-tradeoff. The formulas are line-for-line ports of the Rust
                     engine (p_fail / k_for_target -> crates/gc-core/src/consensus.rs, model_messages ->
                     crates/gc-core/src/sources.rs) and are self-checked against the numbers the app shows.
  * measured values: comparison, sharing. They are copied from a run of the native engine (see MEASURED below);
                     re-run the experiment before changing them.

Run:  python3 docs/figures/make_figures.py
"""
from math import comb, log10
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "img"

# ---------------------------------------------------------------- engine formulas (ports)


def p_fail(n: int, m: int, k: int) -> float:
    """P(at least ceil(k/3) attackers in a uniformly drawn k-committee), n validators of which m malicious."""
    if k == 0 or k > n:
        return 1.0
    t = -(-k // 3)
    p = 0.0
    for x in range(t, min(k, m) + 1):
        if k - x > n - m:
            continue
        p += comb(m, x) * comb(n - m, k - x) / comb(n, k)
    return min(p, 1.0)


def k_for_target(n: int, m: int, target: float) -> int:
    for k in range(4, n + 1):
        if p_fail(n, m, k) <= target:
            return k
    return n


def model_messages(n: int, m: int, k: int) -> int:
    if k >= n:
        return (n - 1) + 2 * (n - m) * (n - 1)
    h = k - (m * k // n)
    return (k - 1) + 2 * h * (k - 1) + (n - k)


TARGET = 1e-6
FRAC = 0.2  # attacker share used by the engine default (ConsensusConfig::default)

# ---------------------------------------------------------------- self-check against the numbers the app shows
assert k_for_target(100, 20, TARGET) == 61
assert model_messages(100, 20, 100) == 15939 and model_messages(100, 20, 61) == 5979
assert p_fail(100, 20, 61) == 0.0
for _m, _expect in [(25, 5.1e-3), (30, 0.16), (33, 0.44)]:
    assert abs(p_fail(100, _m, 61) - _expect) / _expect < 0.05, (_m, p_fail(100, _m, 61), _expect)

# ---------------------------------------------------------------- measured on the native engine, 4 December 2026
# Consensus: 100 validators, 20 Byzantine, k = 61, 20 blocks, Ed25519, one machine (AMD Ryzen 5 5500U).
MEASURED = {
    "messages": (15939, 5979, 633),     # per block: PBFT, committee, linear BFT
    "cpu_ms": (439, 209, 572),          # per block, certificate verification included
    "latency_ms": (210, 262, 423),      # mean, simulated network delay
}
# Sharing counterfactual (`GET /api/analysis/sharing`), seed 7: self-sufficiency % without -> with sharing.
SHARING = [("Clear day", 23, 67), ("Partly cloudy", 22, 75), ("Overcast, windy*", 17, 92), ("Cold, clear", 20, 47)]

# ---------------------------------------------------------------- themes (categorical slots validated for both)
THEMES = {
    "": dict(PBFT="#257de0", GREEN="#f47230", LINEAR="#00b894", INK="#1f2328", MUTED="#59636e", GRID="#e6e8eb",
             SURFACE="#ffffff", BORDER="#d1d9e0", NEUTRAL="#a8b1bb"),
    "-dark": dict(PBFT="#338ced", GREEN="#e76624", LINEAR="#00a888", INK="#f0f6fc", MUTED="#9198a1", GRID="#262c36",
                  SURFACE="#0d1117", BORDER="#3d444d", NEUTRAL="#5c6673"),
}
FONT = "Inter, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"


def fmt(v: float) -> str:
    return f"{v:.1f}".rstrip("0").rstrip(".")


class Svg:
    def __init__(self, c: dict, w: int, h: int, title: str, desc: str):
        self.c, self.w, self.h = c, w, h
        self.parts = [
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-labelledby="t d" font-family="{FONT}">',
            f'<title id="t">{title}</title><desc id="d">{desc}</desc>',
            f'<rect x="0.5" y="0.5" width="{w - 1}" height="{h - 1}" rx="12" fill="{c["SURFACE"]}" stroke="{c["BORDER"]}"/>',
        ]

    def add(self, s: str):
        self.parts.append(s)

    def text(self, x, y, s, size=13, fill=None, anchor="start", weight=400):
        self.add(f'<text x="{fmt(x)}" y="{fmt(y)}" font-size="{size}" fill="{fill or self.c["INK"]}" text-anchor="{anchor}" font-weight="{weight}">{s}</text>')

    def line(self, x1, y1, x2, y2, stroke=None, width=1, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<line x1="{fmt(x1)}" y1="{fmt(y1)}" x2="{fmt(x2)}" y2="{fmt(y2)}" stroke="{stroke or self.c["GRID"]}" stroke-width="{width}"{d}/>')

    def path(self, pts, stroke, width=2):
        d = "M" + " L".join(f"{fmt(x)} {fmt(y)}" for x, y in pts)
        self.add(f'<path d="{d}" fill="none" stroke="{stroke}" stroke-width="{width}" stroke-linejoin="round" stroke-linecap="round"/>')

    def dot(self, x, y, fill):
        # 9 px marker with a 2 px surface ring so overlapping marks stay separable
        self.add(f'<circle cx="{fmt(x)}" cy="{fmt(y)}" r="4.5" fill="{fill}" stroke="{self.c["SURFACE"]}" stroke-width="2"/>')

    def column(self, x, y_base, w, h, fill):
        # thin column: rounded data end, square at the baseline
        r = min(4, h, w / 2)
        t = y_base - h
        self.add(f'<path d="M{fmt(x)} {fmt(y_base)}V{fmt(t + r)}Q{fmt(x)} {fmt(t)} {fmt(x + r)} {fmt(t)}H{fmt(x + w - r)}'
                 f'Q{fmt(x + w)} {fmt(t)} {fmt(x + w)} {fmt(t + r)}V{fmt(y_base)}Z" fill="{fill}"/>')

    def swatches(self, x, y, items):
        for label, color in items:
            self.add(f'<rect x="{fmt(x)}" y="{fmt(y - 10)}" width="11" height="11" rx="3" fill="{color}"/>')
            self.text(x + 17, y, label, 12.5)
            x += 17 + 6.9 * len(label) + 24

    def save(self, name):
        self.add("</svg>")
        (OUT / name).write_text("\n".join(self.parts) + "\n", encoding="utf-8")
        print("wrote", OUT / name)


# ---------------------------------------------------------------- figure: three-way comparison (small multiples)
def fig_comparison(c, suffix):
    W, H = 860, 350
    s = Svg(c, W, H, "PBFT, committee consensus and linear BFT compared",
            "Messages per block: PBFT 15,939, committee 5,979, linear BFT 633. CPU per block including certificate checks: "
            "439, 209 and 572 ms. Mean latency: 210, 262 and 423 ms.")
    s.text(28, 34, "What the committee wins, and what it costs", 17, weight=600)
    s.text(28, 55, "100 validators, 20 Byzantine, committee of 61. Lower is better in all three panels.", 12.5, c["MUTED"])
    names = [("PBFT (everyone votes)", c["PBFT"]), ("GreenConsensus (committee)", c["GREEN"]), ("Linear BFT (HotStuff style)", c["LINEAR"])]
    s.swatches(28, 82, names)
    panels = [("Messages per block", MEASURED["messages"], lambda v: f"{v:,}"),
              ("CPU time per block", MEASURED["cpu_ms"], lambda v: f"{v} ms"),
              ("Latency (simulated network)", MEASURED["latency_ms"], lambda v: f"{v} ms")]
    pw, base, top = 250, 306, 142
    for i, (title, vals, label) in enumerate(panels):
        x0 = 28 + i * (pw + 27)
        s.text(x0, 114, title, 13, weight=600)
        for j, v in enumerate(vals):
            h = max(2, v / max(vals) * (base - top))
            x = x0 + 22 + j * 74
            s.column(x, base, 46, h, names[j][1])
            s.text(x + 23, base - h - 8, label(v), 12.5, anchor="middle", weight=600)
            s.text(x + 23, base + 19, ("PBFT", "Committee", "Linear")[j], 11.5, c["MUTED"], "middle")
        s.line(x0, base + 0.5, x0 + pw, base + 0.5, c["BORDER"])
    s.save(f"comparison{suffix}.svg")


# ---------------------------------------------------------------- figure: sharing counterfactual
def fig_sharing(c, suffix):
    W, H = 860, 360
    s = Svg(c, W, H, "Self-sufficiency with and without energy sharing",
            "; ".join(f"{n.rstrip('*')}: {a}% without sharing, {b}% with sharing" for n, a, b in SHARING) + ".")
    s.text(28, 34, "Self-sufficiency of the 20-home neighbourhood", 17, weight=600)
    s.text(28, 55, "Same day simulated twice: same weather, homes and appliances; only community sharing differs.", 12.5, c["MUTED"])
    s.swatches(28, 82, [("Without sharing", c["NEUTRAL"]), ("With sharing", c["PBFT"])])
    L, R, base, top = 62, 28, 296, 112
    for v in (0, 25, 50, 75, 100):
        y = base - v / 100 * (base - top)
        s.line(L, y, W - R, y)
        s.text(L - 10, y + 4, f"{v}%", 11.5, c["MUTED"], "end")
    gw = (W - L - R) / len(SHARING)
    for i, (name, a, b) in enumerate(SHARING):
        cx = L + gw * i + gw / 2
        for j, (v, color) in enumerate(((a, c["NEUTRAL"]), (b, c["PBFT"]))):
            x = cx - 43 + j * 45
            h = v / 100 * (base - top)
            s.column(x, base, 43 - 2, h, color)
            s.text(x + 20.5, base - h - 7, f"{v}%", 12.5, anchor="middle", weight=600)
        s.text(cx, base + 20, name, 12.5, anchor="middle")
    s.text(28, H - 16, "* The windy scenario assumes far more wind than Ankara really has (see docs/simulation.md).", 11.5, c["MUTED"])
    s.save(f"sharing{suffix}.svg")


# ---------------------------------------------------------------- figure: messages per block vs N
def fig_messages(c, suffix):
    ns = list(range(10, 201, 10))
    pb = [model_messages(n, round(n * FRAC), n) for n in ns]
    gr = [model_messages(n, round(n * FRAC), k_for_target(n, round(n * FRAC), TARGET)) for n in ns]
    W, H, L, R, T, B = 860, 400, 80, 150, 96, 58
    s = Svg(c, W, H, "Messages per block: PBFT and GreenConsensus",
            "PBFT messages grow quadratically with the number of validators; the committee grows more slowly. "
            "At N=100 it is 15,939 against 5,979 (62% fewer).")
    ymax = 70000
    X = lambda n: L + (n - 10) / 190 * (W - L - R)
    Y = lambda v: T + (1 - v / ymax) * (H - T - B)
    s.text(28, 34, "Messages per block as the network grows", 17, weight=600)
    s.text(28, 55, "Model. 20% attackers, target failure risk ≤ 1e-6. PBFT: k = N. Committee: smallest k meeting the target.", 12.5, c["MUTED"])
    s.swatches(28, 82, [("PBFT", c["PBFT"]), ("GreenConsensus", c["GREEN"])])
    for v in range(0, ymax + 1, 20000):
        s.line(L, Y(v), W - R, Y(v))
        s.text(L - 10, Y(v) + 4, f"{v:,}", 11.5, c["MUTED"], "end")
    for n in (10, 50, 100, 150, 200):
        s.text(X(n), H - B + 20, str(n), 11.5, c["MUTED"], "middle")
    s.text((L + W - R) / 2, H - 14, "N (validators)", 12, c["MUTED"], "middle")
    s.path([(X(n), Y(v)) for n, v in zip(ns, pb)], c["PBFT"])
    s.path([(X(n), Y(v)) for n, v in zip(ns, gr)], c["GREEN"])
    s.text(W - R + 12, Y(pb[-1]) + 4, "PBFT", 13, weight=600)
    s.text(W - R + 12, Y(gr[-1]) + 4, "Committee", 13, weight=600)
    i = ns.index(100)
    s.line(X(100), Y(pb[i]), X(100), Y(gr[i]), stroke=c["MUTED"], dash="3 3")
    s.dot(X(100), Y(pb[i]), c["PBFT"])
    s.dot(X(100), Y(gr[i]), c["GREEN"])
    s.text(X(100) - 12, Y(pb[i]) - 8, f"{pb[i]:,}", 12.5, anchor="end", weight=600)
    s.text(X(100) + 4, Y(gr[i]) + 20, f"{gr[i]:,}  (−{round((1 - gr[i] / pb[i]) * 100)}% at N=100, k=61)", 12.5, weight=600)
    s.save(f"messages-per-block{suffix}.svg")


# ---------------------------------------------------------------- figure: security trade-off
def fig_security(c, suffix):
    n, k, assumed = 100, 61, 20
    pbft_limit = (n - 1) // 3  # 33: PBFT stays safe while attackers <= 33
    ms = list(range(10, 46))
    gr = [p_fail(n, m, k) for m in ms]
    pb = [0.0 if m <= pbft_limit else 1.0 for m in ms]
    floor = 1e-12
    W, H, L, R, T, B = 860, 420, 80, 40, 96, 58
    s = Svg(c, W, H, "Security trade-off: probability that the committee is captured",
            "N=100, k=61. Once the real number of attackers exceeds the design assumption of 20, the capture "
            "probability of the committee rises; PBFT stays safe up to 33 attackers.")
    X = lambda m: L + (m - 10) / 35 * (W - L - R)
    Y = lambda p: T + (1 - (log10(max(p, floor)) - log10(floor)) / (0 - log10(floor))) * (H - T - B)
    s.text(28, 34, "The price: security now depends on an assumption", 17, weight=600)
    s.text(28, 55, "N = 100, k = 61. Probability of ≥ ⌈k/3⌉ attackers in the committee (hypergeometric). Zero is drawn on the floor.", 12.5, c["MUTED"])
    s.swatches(28, 82, [("PBFT (all 100)", c["PBFT"]), ("GreenConsensus (k = 61)", c["GREEN"])])
    for e in range(-12, 1, 2):
        s.line(L, Y(10.0 ** e), W - R, Y(10.0 ** e))
        lab = "1" if e == 0 else f"1e−{-e}"
        s.text(L - 10, Y(10.0 ** e) + 4, lab, 11.5, c["MUTED"], "end")
    for m in (10, 20, 25, 30, 33, 40, 45):
        s.text(X(m), H - B + 20, str(m), 11.5, c["MUTED"], "middle")
    s.text((L + W - R) / 2, H - 14, "Real number of attackers (out of 100 validators)", 12, c["MUTED"], "middle")
    s.line(X(assumed), T, X(assumed), H - B, stroke=c["MUTED"], dash="4 4")
    s.text(X(assumed) - 8, T + 14, "design assumption: ≤ 20", 11.5, c["MUTED"], "end")
    s.line(X(pbft_limit + 0.5), T, X(pbft_limit + 0.5), H - B, stroke=c["MUTED"], dash="4 4")
    s.path([(X(m), Y(p)) for m, p in zip(ms, pb)], c["PBFT"])
    s.path([(X(m), Y(p)) for m, p in zip(ms, gr)], c["GREEN"])
    s.text(X(assumed) - 8, Y(1e-6) + 4, "Committee", 13, anchor="end", weight=600)
    s.text(X(26.5), Y(floor) - 9, "PBFT: zero up to 33 attackers", 12.5, anchor="middle", weight=600)
    s.text(X(pbft_limit + 0.5) - 8, Y(1e-7) - 2, "PBFT: no guarantee", 12.5, anchor="end", weight=600)
    s.text(X(pbft_limit + 0.5) - 8, Y(1e-7) + 14, "from 34 attackers", 12.5, anchor="end", weight=600)
    for m in (25, 30, 33):
        p = gr[ms.index(m)]
        s.dot(X(m), Y(p), c["GREEN"])
        below = m == pbft_limit  # the top point would otherwise sit on the grid line at 1
        s.text(X(m) - 8, Y(p) + (18 if below else -9), f"{m}: {p:.1e}".replace("e-0", "e−"), 11.5, anchor="end", weight=600)
    s.save(f"security-tradeoff{suffix}.svg")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for suffix, colors in THEMES.items():
        for figure in (fig_comparison, fig_sharing, fig_messages, fig_security):
            figure(colors, suffix)
