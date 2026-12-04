#!/usr/bin/env python3
"""Builds a simplified, rotatable 3D model of the 20-home neighbourhood as ASCII STL.

GitHub renders ```stl blocks (and .stl files) as an interactive viewer. The layout uses the same positions as
web/src/three/cityScene.ts (buildCamlik) and the same rooftop PV / battery assignment as the engine (seed 7).
It is a low-polygon illustration, not an export of the app's models.

Run:  python3 docs/figures/make_stl.py            # writes docs/3d/microgrid.stl
      python3 docs/figures/make_stl.py --readme   # also refreshes the ```stl block in README.md
"""
import sys
from math import cos, pi, sin, sqrt
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# rooftop PV (kWp) and battery (kWh) of E01..E20, as the engine generates them
PV = [0, 5.7, 3.5, 0, 6.1, 0, 8.3, 3.9, 0, 0, 0, 9.1, 9.1, 9.6, 0, 6.1, 5.2, 10, 6.5, 10]
BATTERY = [0, 0, 0, 0, 10, 0, 10, 15, 0, 0, 0, 10, 0, 10, 0, 0, 0, 0, 0, 10]

tris: list = []


def tri(a, b, c):
    tris.append((a, b, c))


def quad(a, b, c, d):
    tri(a, b, c)
    tri(a, c, d)


def box(cx, cy, z0, sx, sy, sz):
    x0, x1, y0, y1, z1 = cx - sx / 2, cx + sx / 2, cy - sy / 2, cy + sy / 2, z0 + sz
    p = lambda x, y, z: (x, y, z)
    quad(p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0))  # bottom
    quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1))  # top
    quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1))
    quad(p(x1, y1, z0), p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1))
    quad(p(x0, y1, z0), p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1))
    quad(p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1))


def slab(a, b, c, d, t=0.07):
    """A thin plate of thickness t over the quad a-b-c-d (counter-clockwise seen from above)."""
    up = lambda p: (p[0], p[1], p[2] + t)
    A, B, C, D = up(a), up(b), up(c), up(d)
    quad(A, B, C, D)
    quad(a, d, c, b)
    for p, q, P, Q in ((a, b, A, B), (b, c, B, C), (c, d, C, D), (d, a, D, A)):
        quad(p, q, Q, P)


def house(x, y, pv, battery):
    """One house; the panels always go on the south (-Y) slope."""
    w, d, h, rise = 2.2, 2.0, 1.45, 1.15
    box(x, y, 0.2, w, d, h)
    x0, x1, z = x - w / 2 - 0.1, x + w / 2 + 0.1, 0.2 + h
    ys, yn = y - d / 2 - 0.12, y + d / 2 + 0.12
    r0, r1 = (x0, y, z + rise), (x1, y, z + rise)
    quad((x0, ys, z), (x1, ys, z), r1, r0)
    quad((x1, yn, z), (x0, yn, z), r0, r1)
    tri((x0, yn, z), (x0, ys, z), r0)
    tri((x1, ys, z), (x1, yn, z), r1)
    quad((x0, ys, z), (x0, yn, z), (x1, yn, z), (x1, ys, z))
    if pv:
        # a raised array on the south slope, wider for bigger systems
        half = (0.35 + 0.65 * min(pv, 10) / 10) * w / 2
        at = lambda u, f: (x + u, ys + (y - ys) * f, z + rise * f + 0.16)
        slab(at(-half, 0.12), at(half, 0.12), at(half, 0.88), at(-half, 0.88), 0.1)
    box(x + 0.65, y + 0.35, z, 0.26, 0.26, rise + 0.2)  # chimney
    if battery:
        box(x + w / 2 + 0.14, y, 0.35, 0.2, 0.6, 0.75)


def prism(cx, cy, z0, z1, r0, r1, n=8):
    ring = lambda r, z: [(cx + r * cos(2 * pi * i / n), cy + r * sin(2 * pi * i / n), z) for i in range(n)]
    lo, hi = ring(r0, z0), ring(r1, z1)
    for i in range(n):
        j = (i + 1) % n
        quad(lo[i], lo[j], hi[j], hi[i])
        tri((cx, cy, z1), hi[i], hi[j])
        tri((cx, cy, z0), lo[j], lo[i])


def turbine(x, y):
    hub = 8.5
    prism(x, y, 0.2, hub, 0.32, 0.14)
    box(x, y - 0.15, hub - 0.2, 0.5, 0.9, 0.45)
    for k in range(3):
        a = pi / 2 + k * 2 * pi / 3
        ux, uz = cos(a), sin(a)
        base, mid, tip = (x, y - 0.65, hub), (x + 1.2 * ux - 0.28 * uz, y - 0.65, hub + 1.2 * uz + 0.28 * ux), (x + 3.6 * ux, y - 0.65, hub + 3.6 * uz)
        back = lambda p: (p[0], p[1] + 0.07, p[2])
        tri(base, tip, mid)
        tri(back(base), back(mid), back(tip))
        for p, q in ((base, mid), (mid, tip), (tip, base)):
            quad(p, q, back(q), back(p))


def build():
    # scene (x east, z south) -> STL (X, Y = -z), re-centred on the neighbourhood
    S = lambda x, z: (x - 46.0, 35.0 - z)
    box(*S(46.8, 34.2), 0.0, 45.5, 20, 0.2)  # ground
    for i in range(20):
        row = 0 if i < 10 else 1
        x, y = S(26 + (i % 10) * 3.3, 31 + row * 8)
        house(x, y, PV[i], BATTERY[i])
    box(*S(41.2, 35), 0.2, 35, 0.7, 0.18)  # the shared low-voltage feeder along the street
    # TR-1 transformer
    tx, ty = S(60, 33)
    box(tx, ty, 0.2, 1.7, 1.3, 1.2)
    for k in (-1, 0, 1):
        box(tx + k * 0.5, ty - 0.8, 0.4, 0.2, 0.3, 0.85)
    for k in (-1, 0, 1):
        prism(tx + k * 0.4, ty, 1.4, 1.95, 0.09, 0.06, 6)
    # GES-1 solar field: four tilted rows
    gx, gy = S(63.5, 41)
    for r in range(4):
        y = gy + 2.4 - r * 1.5
        slab((gx - 3.4, y - 0.5, 0.5), (gx + 3.4, y - 0.5, 0.5), (gx + 3.4, y + 0.35, 1.35), (gx - 3.4, y + 0.35, 1.35))
        for px in (-2.8, 2.8):
            box(gx + px, y, 0.2, 0.12, 0.12, 0.5)
    # community battery container
    bx, by = S(66.8, 33)
    box(bx, by, 0.2, 1.7, 4.2, 1.8)
    for k in (-1, 0, 1):
        box(bx - 0.9, by + k * 1.2, 0.4, 0.14, 0.5, 1.4)
    turbine(*S(67, 25))  # RES-1


def ascii_stl() -> str:
    out = ["solid greenconsensus_microgrid"]
    n = lambda v: f"{round(v, 1) + 0:g}"  # + 0 turns -0.0 into 0.0
    for a, b, c in tris:
        u = [b[i] - a[i] for i in range(3)]
        v = [c[i] - a[i] for i in range(3)]
        nx, ny, nz = u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]
        length = sqrt(nx * nx + ny * ny + nz * nz) or 1
        out.append(f"facet normal {n(nx / length)} {n(ny / length)} {n(nz / length)}\nouter loop")
        out += [f"vertex {n(p[0])} {n(p[1])} {n(p[2])}" for p in (a, b, c)]
        out.append("endloop\nendfacet")
    out.append("endsolid greenconsensus_microgrid")
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    build()
    text = ascii_stl()
    target = ROOT / "docs" / "3d" / "microgrid.stl"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8")
    print(f"wrote {target}: {len(tris)} triangles, {len(text) / 1024:.0f} KB")
    if "--readme" in sys.argv:
        readme = ROOT / "README.md"
        s = readme.read_text(encoding="utf-8")
        start, end = "<!-- stl:start -->", "<!-- stl:end -->"
        head, rest = s.split(start, 1)
        _, tail = rest.split(end, 1)
        readme.write_text(f"{head}{start}\n```stl\n{text}```\n{end}{tail}", encoding="utf-8")
        print("refreshed the stl block in README.md")
