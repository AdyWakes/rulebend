"""G3: the maps of the concrete floor. Run without a window:

    blender -b --factory-startup --python art/tools/build/g03_textures.py
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import blur, grey, noise, normal, save, scratches, smooth, stamps

BASE = grey("#8B8D8D")


def set_a():
    """Trowelled and polished: fine sand, soft clouds, pin holes. 3 m, 2048."""
    n = 2048
    clouds = 0.6 * noise(n, 1, 1.5, 3, 300) + 0.6 * noise(n, 10, 1.0, 20, 500)
    sand = noise(n, 2, 0.35, 90)
    fine, grain = stamps(n, 3, 9000, (0.8, 2.2))
    holes, _ = stamps(n, 4, 700, (0.7, 1.7), 1.3)
    lines = scratches(n, 5, 260, (60, 500))
    tone = 0.020 * clouds + 0.019 * sand + 0.035 * fine * grain - 0.16 * holes + 0.03 * lines
    # Concrete drifts between neutral and a little warm, never to blue. It was 0.006 both ways, and the polish made that show.
    warm = 0.0014 * noise(n, 6, 1.8, 1, 20) + 0.0014
    colour = np.stack([BASE[0] + tone + warm, BASE[1] + tone, BASE[2] + tone - warm], -1)
    save("floor_a_color", colour)
    rough = 0.215 + 0.03 * noise(n, 7, 1.6, 2, 200) + 0.012 * sand + 0.2 * holes + 0.09 * lines
    save("floor_a_orm", np.ones((n, n), np.float32), rough, np.zeros((n, n), np.float32))
    waves = 9 * noise(n, 8, 2.6, 2, 24) + 0.22 * noise(n, 9, 1.0, 60, 500) - 1.2 * holes - 0.35 * lines
    save("floor_a_normal", normal(waves, 1.0))


def set_b():
    """Ground a little deeper, so small stones show in places. 3.7 m, 2048."""
    n = 2048
    clouds = 0.6 * noise(n, 21, 1.5, 3, 300) + 0.6 * noise(n, 30, 1.0, 20, 500)
    sand = noise(n, 22, 0.4, 80)
    where = smooth(noise(n, 23, 2.0, 2, 14), -0.1, 1.3)
    stones, kind = stamps(n, 24, 11000, (1.5, 6.5), 1.7, 0.25)
    stones = stones * where
    tone = 0.022 * clouds + 0.021 * sand
    colour = np.stack([BASE[i] - 0.015 + tone for i in range(3)], -1)
    stone = np.stack([0.53 + 0.10 * kind + 0.004, 0.53 + 0.10 * kind, 0.525 + 0.10 * kind - 0.003], -1) + 0.03 * sand[..., None]
    colour = colour * (1 - 0.75 * stones[..., None]) + stone * 0.75 * stones[..., None]
    save("floor_b_color", colour)
    rough = 0.25 + 0.034 * noise(n, 25, 1.5, 2, 200) + 0.015 * sand - 0.10 * stones
    save("floor_b_orm", np.ones((n, n), np.float32), rough, np.zeros((n, n), np.float32))
    waves = 10 * noise(n, 26, 2.6, 2, 20) + 0.25 * noise(n, 27, 1.0, 60, 500) + 0.5 * blur(stones, 1.2)
    save("floor_b_normal", normal(waves, 1.0))


def wobble(length, seed, slope=1.4):
    return noise((8, length), seed, slope)[0]


def slab():
    """One slab of 6 m with its joint around the edge. R darkens, G is roughness (0.5: no change)."""
    n = 2048
    m = 6 / n
    dark, rough = np.ones((n, n), np.float32), np.full((n, n), 0.5, np.float32)
    edge = np.minimum(np.arange(n), n - np.arange(n)) * m
    for axis in (0, 1):
        off = np.abs((np.arange(n) + n // 2) % n - n // 2)[:, None] * m + np.zeros((n, n), np.float32)
        off = np.abs(off + 0.0006 * wobble(n, 31 + axis)[None, :])
        dirt = np.exp(-off / 0.02) * (0.5 + 0.5 * smooth(wobble(n, 33 + axis, 1.0), -1, 1))[None, :]
        gap = 1 - smooth(off, 0.0022, 0.0045)
        d, r = 1 - 0.16 * dirt - 0.78 * gap * (1 - 0.1 * dirt), 0.12 * dirt + 0.35 * gap
        dark, rough = dark * (d if axis == 0 else d.T), rough + (r if axis == 0 else r.T)
    save("floor_slab", dark, rough, np.zeros((n, n), np.float32), exact=True)


def hall():
    """The whole hall, 90 x 26 m. R mixes A and B, G is roughness (0.5: no change), B is brightness."""
    w, h = 2048, 1024
    x, y = np.meshgrid(-30 + (np.arange(w) + 0.5) * 90 / w, -14 + (np.arange(h) + 0.5) * 26 / h)
    # 90 m wide, so 6 to 11 waves are 8 to 15 m. Noise knows pixels, so the 26 m side is made longer.
    big = noise((h * 4, w), 41, 1.0, 5, 12)[:h]
    mid = noise((h * 4, w), 42, 1.5, 14, 80)[:h]
    small = noise((h * 4, w), 43, 1.4, 30, 300)[:h]
    mix = smooth(big + 0.35 * mid + 0.15 * small, -0.7, 0.7)
    rough = 0.5 + 0.10 * mid + 0.07 * small
    # People walk beside the lane and along the cabinets, and polish the floor.
    for path, wide in ((lambda x: -4.4 + 0.25 * np.sin(x / 5), 0.8), (lambda x: 4.9 + 0.3 * np.sin(x / 7 + 1), 0.9), (lambda x: 9.6 + 0.2 * np.sin(x / 4), 0.6)):
        rough -= 0.20 * np.exp(-(((y - path(x)) / wide) ** 2)) * (0.75 + 0.25 * mid)
    walls = np.minimum(12 - y, y + 14)
    rough += 0.30 * np.exp(-np.maximum(walls, 0) / 0.8)
    # The cleaning machine turns in wide arcs. Its brushes leave fine rings.
    rng = np.random.default_rng(44)
    bright = np.zeros_like(rough)
    for i in range(26):
        cx, cy, r = rng.uniform(-28, 58), rng.uniform(-13, 11), rng.uniform(2.2, 5.5)
        d, a = np.hypot(x - cx, y - cy), np.arctan2(y - cy, x - cx)
        turn = np.cos(a - rng.uniform(0, 6.28))
        ring = smooth(0.45 - np.abs(d - r), 0, 0.08) * smooth(turn, 0.1, 0.6)
        streak = np.sin(d * 55 + rng.uniform(0, 6)) * 0.35 + np.sin(d * 23) * 0.3
        rough += ring * (rng.choice([-0.12, 0.10]) + 0.05 * streak)
        bright += ring * 0.012
    dust = np.exp(-np.maximum(walls, 0) / 0.35) * smooth(small + mid, -1.2, 1.2)
    bright = 0.5 + 0.026 * mid + 0.026 * big + 0.022 * small + bright + 0.16 * dust
    save("floor_hall", mix, np.clip(rough, 0.02, 0.98), np.clip(bright, 0, 1), quality=95)


def lane():
    """x from -6 to 16, y from -14 to 12. R darkens, G is roughness (0.5: no change), B is brightness."""
    n = 4096
    px, py = n / 22, n / 26
    dark, rough = np.ones((n, n), np.float32), np.full((n, n), 0.5, np.float32)
    rng = np.random.default_rng(51)
    fine = noise(n, 52, 0.6, 60)
    patch = noise(n, 53, 1.4, 4, 200)
    xs = -6 + (np.arange(n) + 0.5) / px
    ys = -14 + (np.arange(n) + 0.5) / py

    def window(x0, x1, y0, y1):
        a, b = int(np.clip((y0 + 14) * py, 0, n)), int(np.clip((y1 + 14) * py, 0, n))
        c, d = int(np.clip((x0 + 6) * px, 0, n)), int(np.clip((x1 + 6) * px, 0, n))
        return slice(a, b), slice(c, d)

    # Tyres that slid: many tests, each with its own start and its own end near the yellow zone.
    for i in range(34):
        start, end = rng.uniform(-0.8, 4.5), rng.choice([rng.uniform(9.2, 12.4), rng.uniform(6, 15.5)], p=[0.75, 0.25])
        aside, drift, dark_one = rng.normal(0, 0.13), rng.normal(0, 0.09), rng.uniform(0.05, 0.2)
        for side in (-0.76, 0.76):
            for back in (0.75, 3.25):  # front and rear axle, seen from the nose
                x0, x1 = start - back + rng.uniform(0, 1.5), end - back - rng.uniform(0, 0.25)
                hop = rng.uniform(2, 5) if rng.random() < 0.35 else 0  # a tyre that jumped
                load = rng.uniform(0.45, 1.2)
                at = window(x0 - 0.2, x1 + 0.2, side - 0.6, side + 0.6)
                X, Y = np.meshgrid(xs[at[1]], ys[at[0]])
                t = np.clip((X - x0) / (x1 - x0), 0, 1)
                off = Y - (side + aside + drift * t + 0.03 * np.sin(X * 0.9 + i + back) + 0.012 * np.sin(X * 3.1 + side))
                body = 1 - smooth(np.abs(off), 0.075, 0.092)
                ribs = 0.72 + 0.28 * np.cos(off * 2 * np.pi / 0.031)
                shoulder = 1 + 0.5 * np.exp(-(((np.abs(off) - 0.076) / 0.012) ** 2))
                run = smooth(X, x0, x0 + 1.2) * (1 - smooth(X, x1 - 0.05, x1 + 0.05)) * (0.45 + 0.85 * t ** 1.6)
                broken = 0.35 + 0.65 * smooth(patch[at] + 0.7 * fine[at], -2.2, 0.6)
                if hop:
                    run = run * (0.25 + 0.75 * smooth(np.sin(X * hop * 2 + i), -0.4, 0.3))
                m = body * ribs * shoulder * run * broken * dark_one * load
                dark[at] *= 1 - np.clip(m, 0, 0.6)
                rough[at] += 0.35 * m
    # A forklift turned twice near the wall: thin double curves.
    for cx, cy, r, a0, a1 in ((1.5, 5.0, 3.6, 0.4, 1.9), (11.5, 12.6, 4.6, 3.6, 5.1)):
        X, Y = np.meshgrid(xs, ys)
        d, a = np.hypot(X - cx, Y - cy), np.mod(np.arctan2(Y - cy, X - cx), 2 * np.pi)
        run = smooth(a, a0, a0 + 0.35) * (1 - smooth(a, a1 - 0.25, a1))
        for rr, deep in ((r, 0.22), (r + 0.95, 0.30)):
            m = (1 - smooth(np.abs(d - rr), 0.05, 0.075)) * run * smooth(patch + 0.8 * fine, -1.2, 0.9) * deep
            dark *= 1 - m
            rough += 0.3 * m
    # Oil: under the sled, where the forklift waits, and by the trolley.
    for cx, cy, r in ((-5.1, 0.12, 0.17), (14.9, 9.4, 0.24), (4.6, 9.7, 0.12)):
        at = window(cx - 1, cx + 1, cy - 1, cy + 1)
        X, Y = np.meshgrid(xs[at[1]], ys[at[0]])
        d = np.hypot(X - cx, (Y - cy) * 1.2) + 0.035 * patch[at] * (r / 0.2)
        core, halo = 1 - smooth(d, r * 0.55, r), 1 - smooth(d, r, r * 1.9)
        dark[at] *= 1 - 0.42 * core - 0.14 * halo
        rough[at] += -0.22 * core + 0.10 * halo
        for _ in range(9):  # drops
            a, q, s = rng.uniform(0, 6.28), rng.uniform(1.6, 3.6) * r, rng.uniform(0.008, 0.02)
            dot = 1 - smooth(np.hypot(X - cx - q * np.cos(a), Y - cy - q * np.sin(a)), s * 0.6, s)
            dark[at] *= 1 - 0.4 * dot
    # Four hairline cracks. Each starts at a joint or at the foot of a column.
    for x, y, a, length in ((6.0, -3.5, -2.2, 2.3), (0.0, 5.2, 0.35, 2.0), (12.0, 11.55, -1.9, 2.2), (12.0, -6.4, 0.5, 1.9)):
        p, points = np.array([x, y]), []
        for _ in range(int(length / 0.01)):
            a += rng.normal(0, 0.16)
            a += 0.02 * ((-2.2 if x == 6 else 0.35 if x == 0 else -1.9 if y > 0 else 0.5) - a)
            p = p + 0.01 * np.array([np.cos(a), np.sin(a)])
            points.append(p.copy())
        for k, (cx, cy) in enumerate(points):
            fade = 1 - k / len(points)
            fx, fy = (cx + 6) * px - 0.5, (cy + 14) * py - 0.5
            for oy in (0, 1):
                for ox in (0, 1):
                    iy, ix = int(np.floor(fy)) + oy, int(np.floor(fx)) + ox
                    if 0 <= iy < n and 0 <= ix < n:
                        weight = (1 - abs(fy - iy)) * (1 - abs(fx - ix))
                        dark[iy, ix] = min(dark[iy, ix], 1 - 0.8 * weight * (0.45 + 0.55 * fade))
                        rough[iy, ix] += 0.1 * weight
    # Where forklifts cross a joint, its edge breaks.
    for x, y, along in ((6, 8.9, 1), (6, 9.25, 1), (0, 7.1, 1), (12, 7.6, 1), (3.2, 8.5, 0), (9.4, 8.5, 0), (12, -4.6, 1), (4.1, -3.5, 0)):
        for _ in range(3):
            cx = x + (rng.normal(0, 0.004) if along else rng.normal(0, 0.05)) + rng.choice([-1, 1]) * (0.006 if along else 0)
            cy = y + (rng.normal(0, 0.05) if along else rng.choice([-1, 1]) * 0.006)
            at = window(cx - 0.1, cx + 0.1, cy - 0.1, cy + 0.1)
            X, Y = np.meshgrid(xs[at[1]], ys[at[0]])
            d = np.hypot((X - cx) / (1 if along else 2.2), (Y - cy) / (2.2 if along else 1)) + 0.0035 * fine[at]
            chip = 1 - smooth(d, 0.006, 0.011)
            dark[at] *= 1 - 0.45 * chip
            rough[at] += 0.3 * chip
    # Neutral at the border, because the last pixels go on outside of the map.
    X, Y = np.meshgrid(xs, ys)
    inside = smooth(X, -6, -5.6) * (1 - smooth(X, 15.5, 16)) * smooth(Y, -14, -13.6)
    dark, rough = 1 + (dark - 1) * inside, 0.5 + (rough - 0.5) * inside
    save("floor_lane", dark, np.clip(rough, 0, 1), np.full((n, n), 0.5, np.float32), exact=True)


for make in (set_a, set_b, slab, hall, lane):
    make()
