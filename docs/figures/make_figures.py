#!/usr/bin/env python3
"""Generates the two SVG figures used in the README (docs/img/*.svg).

Pure standard library. The two formulas are line-for-line ports of the Rust engine:
  - p_fail / k_for_target   -> crates/gc-core/src/consensus.rs
  - model_messages          -> crates/gc-core/src/sources.rs
so the figures show what the engine computes, not a separate estimate.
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
for m, expect in [(25, 5.1e-3), (30, 0.16), (33, 0.44)]:
    got = p_fail(100, m, 61)
    assert abs(got - expect) / expect < 0.05, (m, got, expect)

# ---------------------------------------------------------------- svg helpers
# Reference palette, categorical slots 1 and 2 (validated: node validate_palette.js "#257de0,#f47230" --mode light).
BLUE, ORANGE = "#257de0", "#f47230"
INK, MUTED, GRID, SURFACE = "#191919", "#666666", "#e6e6e6", "#ffffff"
FONT = "Inter, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"


def fmt(v: float) -> str:
    return f"{v:.1f}".rstrip("0").rstrip(".")


def thousands(v: int) -> str:
    return f"{v:,}".replace(",", " ")


class Svg:
    def __init__(self, w: int, h: int, title: str, desc: str):
        self.w, self.h = w, h
        self.parts = [
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-labelledby="t d" font-family="{FONT}">',
            f"<title id=\"t\">{title}</title><desc id=\"d\">{desc}</desc>",
            f'<rect width="{w}" height="{h}" rx="14" fill="{SURFACE}"/>',
        ]

    def add(self, s: str):
        self.parts.append(s)

    def text(self, x, y, s, size=12, fill=INK, anchor="start", weight=400):
        self.add(f'<text x="{fmt(x)}" y="{fmt(y)}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" font-weight="{weight}">{s}</text>')

    def line(self, x1, y1, x2, y2, stroke=GRID, width=1, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<line x1="{fmt(x1)}" y1="{fmt(y1)}" x2="{fmt(x2)}" y2="{fmt(y2)}" stroke="{stroke}" stroke-width="{width}"{d}/>')

    def path(self, pts, stroke, width=2, dash=None):
        d = "M" + " L".join(f"{fmt(x)} {fmt(y)}" for x, y in pts)
        da = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<path d="{d}" fill="none" stroke="{stroke}" stroke-width="{width}" stroke-linejoin="round" stroke-linecap="round"{da}/>')

    def dot(self, x, y, fill):
        # 9 px marker with a 2 px surface ring so overlapping marks stay separable
        self.add(f'<circle cx="{fmt(x)}" cy="{fmt(y)}" r="4.5" fill="{fill}" stroke="{SURFACE}" stroke-width="2"/>')

    def legend(self, x, y, items):
        for label, color, dash in items:
            self.line(x, y - 4, x + 22, y - 4, stroke=color, width=2, dash=dash)
            self.text(x + 28, y, label, 12, INK)
            x += 28 + 7 * len(label) + 26

    def save(self, name):
        self.add("</svg>")
        (OUT / name).write_text("\n".join(self.parts), encoding="utf-8")
        print("wrote", OUT / name)


# ---------------------------------------------------------------- figure 1: messages per block vs N
def fig_messages():
    ns = list(range(10, 201, 10))
    pb = [model_messages(n, round(n * FRAC), n) for n in ns]
    gr = [model_messages(n, round(n * FRAC), k_for_target(n, round(n * FRAC), TARGET)) for n in ns]
    W, H, L, R, T, B = 760, 400, 78, 168, 92, 62
    s = Svg(W, H, "Blok başına mesaj sayısı: PBFT ve GreenConsensus",
            "Doğrulayıcı sayısı arttıkça PBFT'nin blok başına mesajı karesel büyür; GreenConsensus komitesi daha yavaş büyür. N=100'de 15 939'a karşı 5 979 (−%62).")
    ymax = 70000
    X = lambda n: L + (n - 10) / 190 * (W - L - R)
    Y = lambda v: T + (1 - v / ymax) * (H - T - B)
    s.text(L - 52, 34, "Blok başına mesaj sayısı, doğrulayıcı sayısına göre", 16, INK, weight=600)
    s.text(L - 52, 54, f"Model; saldırgan oranı %{int(FRAC*100)}, hedef risk ≤ 1e-6. PBFT: k = N. GreenConsensus: k = hedefi sağlayan en küçük komite.", 11.5, MUTED)
    s.legend(L - 52, 78, [("PBFT referansı (tüm N doğrulayıcı)", BLUE, None), ("GreenConsensus (k kişilik komite)", ORANGE, None)])
    for v in range(0, ymax + 1, 20000):
        s.line(L, Y(v), W - R, Y(v))
        s.text(L - 10, Y(v) + 4, thousands(v), 11, MUTED, "end")
    for n in (10, 50, 100, 150, 200):
        s.text(X(n), H - B + 22, str(n), 11, MUTED, "middle")
    s.text((L + W - R) / 2, H - 16, "N (doğrulayıcı sayısı)", 12, MUTED, "middle")
    s.path([(X(n), Y(v)) for n, v in zip(ns, pb)], BLUE)
    s.path([(X(n), Y(v)) for n, v in zip(ns, gr)], ORANGE)
    # direct labels at the right end
    s.text(W - R + 12, Y(pb[-1]) + 4, "PBFT", 12.5, INK, weight=600)
    s.text(W - R + 12, Y(gr[-1]) + 4, "GreenConsensus", 12.5, INK, weight=600)
    # N = 100 annotation
    i = ns.index(100)
    s.line(X(100), Y(pb[i]), X(100), Y(gr[i]), stroke="#999999", width=1, dash="3 3")
    s.dot(X(100), Y(pb[i]), BLUE)
    s.dot(X(100), Y(gr[i]), ORANGE)
    s.text(X(100) - 12, Y(pb[i]) - 8, f"{thousands(pb[i])}", 12, INK, "end", 600)
    s.text(X(100) + 12, Y(gr[i]) + 4, f"{thousands(gr[i])}  (−%{round((1 - gr[i] / pb[i]) * 100)}, N=100, k=61)", 12, INK, "start", 600)
    s.save("mesaj-karsilastirma.svg")
    return ns, pb, gr


# ---------------------------------------------------------------- figure 2: security trade-off
def fig_security():
    n, k, assumed = 100, 61, 20
    pbft_limit = (n - 1) // 3  # 33: PBFT stays safe while attackers <= 33
    ms = list(range(10, 46))
    gr = [p_fail(n, m, k) for m in ms]
    pb = [0.0 if m <= pbft_limit else 1.0 for m in ms]
    floor = 1e-12
    W, H, L, R, T, B = 760, 430, 78, 40, 92, 62
    s = Svg(W, H, "Güvenlik ödünleşimi: komitenin ele geçirilme olasılığı",
            "N=100, k=61. Saldırgan sayısı tasarım varsayımı olan 20'yi aşınca GreenConsensus komitesinin ele geçirilme olasılığı artar; PBFT 33 saldırgana kadar güvenlidir.")
    X = lambda m: L + (m - 10) / 35 * (W - L - R)
    Y = lambda p: T + (1 - (log10(max(p, floor)) - log10(floor)) / (0 - log10(floor))) * (H - T - B)
    s.text(L - 52, 34, "Saldırgan sayısı arttıkça ele geçirilme olasılığı", 16, INK, weight=600)
    s.text(L - 52, 54, "N = 100, k = 61. Olasılık = komitede en az ⌈k/3⌉ saldırgan çıkması (hipergeometrik). Sıfır değerler tabana çizilir.", 11.5, MUTED)
    s.legend(L - 52, 78, [("PBFT (N = 100)", BLUE, None), ("GreenConsensus (k = 61)", ORANGE, None)])
    for e in range(-12, 1, 2):
        s.line(L, Y(10.0 ** e), W - R, Y(10.0 ** e))
        lab = "1" if e == 0 else f"1e{e}".replace("-", "−")
        s.text(L - 10, Y(10.0 ** e) + 4, lab, 11, MUTED, "end")
    for m in (10, 20, 25, 30, 33, 40, 45):
        s.text(X(m), H - B + 22, str(m), 11, MUTED, "middle")
    s.text((L + W - R) / 2, H - 16, "Gerçek saldırgan sayısı (100 doğrulayıcıdan)", 12, MUTED, "middle")
    # design assumption + PBFT limit guides
    s.line(X(assumed), T, X(assumed), H - B, stroke="#999999", width=1, dash="4 4")
    s.text(X(assumed) - 6, T + 14, "tasarım varsayımı: ≤ 20", 11, MUTED, "end")
    s.line(X(pbft_limit + 0.5), T, X(pbft_limit + 0.5), H - B, stroke="#999999", width=1, dash="4 4")
    s.path([(X(m), Y(p)) for m, p in zip(ms, pb)], BLUE)
    s.path([(X(m), Y(p)) for m, p in zip(ms, gr)], ORANGE)
    # direct labels sit beside their own line, in empty space
    s.text(X(assumed) - 8, Y(1e-6) + 4, "GreenConsensus", 12.5, INK, "end", 600)
    s.text(X(26.5), Y(floor) - 9, "PBFT: 0, 33 saldırgana kadar", 12.5, INK, "middle", 600)
    s.text(X(pbft_limit + 0.5) - 8, Y(1e-7) - 2, "PBFT: 34+ saldırganda", 12, INK, "end", 600)
    s.text(X(pbft_limit + 0.5) - 8, Y(1e-7) + 14, "güvence biter", 12, INK, "end", 600)
    for m in (25, 30, 33):
        p = gr[ms.index(m)]
        s.dot(X(m), Y(p), ORANGE)
        s.text(X(m) - 8, Y(p) - 9, f"{m}: {p:.1e}".replace("e-0", "e−").replace(".", ","), 11.5, INK, "end", 600)
    s.save("guvenlik-odunlesimi.svg")
    return {m: p_fail(n, m, k) for m in (20, 21, 22, 25, 30, 33, 34, 40)}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    ns, pb, gr = fig_messages()
    for n, a, b in zip(ns, pb, gr):
        if n in (20, 50, 100, 200):
            m = round(n * FRAC)
            print(f"N={n:>3} m={m:>2} k={k_for_target(n, m, TARGET):>3}  PBFT={a:>6}  Green={b:>6}  (-{(1 - b / a) * 100:.0f}%)")
    for m, p in fig_security().items():
        print(f"attackers={m:>2}  P(committee compromised, k=61) = {p:.3e}")
