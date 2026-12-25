"""G7: the textures of the car. blender -b --factory-startup --python art/tools/build/g07_textures.py

  car_color, car_orm, car_coat   one 2048 map each for the whole body. car_coat: red is the clearcoat, green its roughness
  car_flakes, car_peel           fine relief that repeats 8 times per metre: flakes in the paint, waviness of the clearcoat
  car_stickers                   measuring tape and the black and white target
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import g07_charts as charts
from paint import blur, grey, letters, noise, normal, save, smooth, stamps

N = 2048
ORANGE, BLACK, FADED = grey("#C94800"), grey("#1C1D1F"), grey("#4B4D50")  # the paint, new plastic, plastic bleached from above
DUST, RUBBER, PRIMER = grey("#8E887C"), grey("#1E1C1B"), grey("#A3A19B")
PX = N / charts.ATLAS  # pixels per metre

yy, xx = (np.mgrid[0:N, 0:N].astype(np.float32) + 0.5) / PX
chart = np.full((N, N), "plain", dtype="<U8")
for name in charts.ORDER:
    x, y, w, h = charts.BOX[name]
    chart[(xx >= x) & (xx < x + w) & (yy >= y) & (yy < y + h)] = name
at = {name: chart == name for name in charts.ORDER}

# Three kinds of slow variation that all layers share
cloud, mid, fine = noise(N, 701, 1.7, 2, 30), noise(N, 702, 1.1, 20, 220), noise(N, 703, 0.5, 150)
# Level streaks: made narrow, then pulled to 24 times their length
narrow = noise((N, N // 16), 704, 0.35, 8, 700)
streak = np.apply_along_axis(lambda row: np.convolve(row, np.hanning(40) / np.hanning(40).sum(), "same"), 1, np.repeat(narrow, 16, 1))
streak = (streak / streak.std()).astype(np.float32)

color = np.empty((N, N, 3), np.float32)
color[:] = ORANGE
color *= (1 + 0.012 * cloud + 0.004 * mid)[..., None]
rough = 0.35 + 0.012 * cloud + 0.010 * mid
coat = np.ones((N, N), np.float32)
shine = 0.045 + 0.007 * cloud + 0.004 * mid  # roughness of the clearcoat


def lay(amount, tone, dull=0.0):
    """Puts a layer over the paint. dull: how much it hides the clearcoat."""
    global color, coat, shine, rough
    a = np.clip(amount, 0, 1)
    color = color + (tone - color) * a[..., None]
    rough = rough + (0.85 - rough) * a
    shine = shine + dull * a


side = at["right"] | at["left"]
u = xx - 0.03
z = np.where(at["right"], yy, yy - charts.BOX["left"][1]) + charts.LOW
ends = at["front"] | at["rear"]
z = np.where(ends, yy - 2.54 + 0.20, z)

# Black plastic: sills and the bars and lips of the bumpers. Light and cleaning make it slightly grey on top.
black = (side & (z < 0.2995) & (u > 1.02) & (u < 2.98)) | (ends & ((z > 0.3805) | (z < 0.2605)))
top = np.where(ends & (z > 0.38), smooth(z, 0.470, 0.512), np.where(side, smooth(z, 0.262, 0.300), 0))
plastic = BLACK + (FADED - BLACK) * np.clip(0.10 + 0.62 * top + 0.07 * cloud + 0.05 * mid, 0, 1)[..., None]
grain = 1 + 0.05 * fine
color = np.where(black[..., None], plastic * grain[..., None], color)
rough = np.where(black, 0.55 + 0.05 * top + 0.025 * cloud + 0.02 * mid, rough)
coat = np.where(black, 0, coat)

# A thin film of dust everywhere that looks up
film = np.where(at["bonnet"] | at["roof"], 0.080 + 0.016 * mid + 0.012 * cloud, 0.0)
lay(film, DUST, 0.50)

# The bonnet was wiped by hand: a few overlapping strokes, with streaks along the way of the cloth
b_y, b_u = xx - 2.70, yy - 2.92 + 0.08
wiped = np.zeros((N, N), np.float32)
for cy, cu, r, a0, a1, wide in ((-0.75, 0.76, 0.42, -64, -2, 0.056), (-0.76, 0.75, 0.52, -58, 6, 0.058), (-0.74, 0.76, 0.62, -61, 1, 0.056), (-0.75, 0.77, 0.715, -53, -8, 0.050)):
    dy, du = b_y - cy, b_u - cu
    rr, a = np.hypot(dy, du), np.degrees(np.arctan2(du, dy))
    lines = np.interp(rr, np.linspace(0.4, 1.2, 1200), blur(np.random.default_rng(int(r * 100)).standard_normal((1, 1200)).astype(np.float32), 2.0)[0] * 1.6)
    band = smooth(wide + 0.010 * lines - np.abs(rr - r), 0, 0.014) * smooth(a, a0, a0 + 9) * smooth(-a, -a1, -a1 + 12)
    wiped = np.maximum(wiped, band * (0.86 + 0.10 * lines))
wiped = np.clip(wiped, 0, 1) * at["bonnet"]
clean = ORANGE * (1 + 0.012 * cloud)[..., None]
color = color + (clean - color) * wiped[..., None]
shine = shine + (0.034 - shine) * wiped

# Fine dust on the lowest 25 cm, thicker at the bottom
low = np.where(side | ends, np.exp(-np.maximum(z - 0.21, 0) / 0.085) * smooth(-z, -0.47, -0.34), 0)
lay(low * np.clip(0.58 + 0.09 * cloud + 0.09 * mid + 0.06 * fine, 0, 1), DUST, 0.16)

# Rubber from the tyres, thrown back behind the wheels in flat streaks
for start in (1.085, 3.585):
    d = np.maximum(u - start, 0)
    thrown = side * (u > start - 0.02) * np.exp(-d / 0.17) * np.exp(-np.maximum(z - 0.24, 0) / 0.115)
    lay(thrown * np.clip(0.62 + 0.14 * streak + 0.10 * mid, 0, 1), RUBBER, 0.14)
tail = at["rear"] * np.exp(-np.maximum(1.10 - np.abs(xx - 3.48), 0) / 0.16) * np.exp(-np.maximum(z - 0.24, 0) / 0.10)
lay(tail * np.clip(0.34 + 0.14 * streak + 0.08 * mid, 0, 1), RUBBER, 0.12)


def chips(where, seed, tries, radius=(0.45, 1.0)):
    """Tiny marks of stones. where: how likely each place is, 0 to 1."""
    global color, coat, rough
    rng = np.random.default_rng(seed)
    cy, cx = rng.integers(3, N - 3, (2, tries))
    keep = rng.random(tries) < where[cy, cx]
    for y, x in zip(cy[keep], cx[keep]):
        r = rng.uniform(*radius) * (1.35 if rng.random() < 0.08 else 1)
        q, p = np.mgrid[-3:4, -3:4].astype(np.float32)
        c = np.clip(r + 0.5 - np.hypot(q + rng.uniform(-0.4, 0.4), (p + rng.uniform(-0.4, 0.4)) * rng.uniform(0.8, 1.5)), 0, 1)[:N - y + 3, :N - x + 3]
        s = np.s_[y - 3:y + 4, x - 3:x + 4]
        if color[s].shape[:2] != c.shape:
            continue
        tone = PRIMER if rng.random() < 0.62 else grey("#4A2A1C")
        color[s] += (tone - color[s]) * (c * 0.85)[..., None]
        coat[s] *= 1 - c
        rough[s] += (0.7 - rough[s]) * c
    return int(keep.sum())


front_edge = at["bonnet"] * np.exp(-np.maximum(b_u - 0.10, 0) / 0.075) * (np.abs(b_y) < 0.64) * 0.55
painted = at["front"] & ~black
marks = chips(front_edge + at["mask"] * 0.045 + painted * 0.06, 711, 26000)
marks += chips(side * np.exp(-np.maximum(u - 1.09, 0) / 0.07) * (u > 1.09) * smooth(-z, -0.50, -0.34) * 0.20 + side * (u < 0.40) * (z > 0.505) * 0.05, 712, 26000, (0.4, 0.9))

# Scratches of fingernails and keys around the door handles: thin, short and nearly level
rng = np.random.default_rng(721)
for y0 in (0.0, charts.BOX["left"][1]):
    for k in range(26):
        su, sz = 2.300 + rng.normal(0, 0.055), 0.742 + rng.normal(0, 0.022)
        n, a, bend = rng.uniform(0.012, 0.060), rng.normal(0, 0.45), rng.uniform(-9, 9)
        t = np.arange(0, n, 0.0008)
        px, py = (su + 0.03 + np.cumsum(np.cos(a + bend * t)) * 0.0008) * PX, (y0 + sz - charts.LOW + np.cumsum(np.sin(a + bend * t)) * 0.0008) * PX
        s = np.sin(np.pi * t / n) * rng.uniform(0.18, 0.55)
        for oy in (0, 1):
            for ox in (0, 1):
                iy, ix = np.floor(py).astype(int) + oy, np.floor(px).astype(int) + ox
                w = (1 - np.abs(py - iy)) * (1 - np.abs(px - ix)) * s
                color[iy, ix] += (grey("#D98A62") - color[iy, ix]) * w[:, None]
                shine[iy, ix] += 0.25 * w
# Scuffs on the bumper corners
for x0 in (1.16 - 0.86, 1.16 + 0.86, 3.48 - 0.86, 3.48 + 0.86):
    near = np.exp(-((xx - x0) / 0.10) ** 2) * np.exp(-((z - 0.440) / 0.03) ** 2) * ends * black
    lay(near * smooth(streak, 1.1, 2.4) * 0.40, grey("#6E6F71"))

print("DONE stone chips:", marks)
save("car_color", *np.moveaxis(color, -1, 0), quality=93)
save("car_orm", np.ones((N, N), np.float32), np.clip(rough, 0.05, 1), np.zeros((N, N), np.float32), quality=90)
save("car_coat", np.clip(coat, 0, 1), np.where(at["bonnet"] | at["roof"], np.clip(shine, 0.03, 0.10), np.clip(shine, 0.03, 0.40)), np.zeros((N, N), np.float32), quality=92)

# Relief that repeats
T = 512
cover, value = stamps(T, 731, 9000, (0.8, 1.7), 1.6)
tip = np.stack([np.where(cover > 0.4, value, 0), np.where(cover > 0.4, np.roll(value[::-1], 91, 1) * 0 + np.sin(value * 57), 0)], -1) * 0.30
flake = np.dstack([tip, np.ones((T, T), np.float32)])
flake = flake / np.linalg.norm(flake, axis=-1, keepdims=True) * 0.5 + 0.5
save("car_flakes", *np.moveaxis(flake.astype(np.float32), -1, 0), quality=93)
peel = noise(T, 732, 0.6, 14, 46)  # waves of 3 to 9 mm
save("car_peel", *np.moveaxis(normal(peel, 0.06), -1, 0), quality=95)

# Stickers: 2048 x 512. The lowest 32 rows are the tape, 1.70 m long. Above it: the target, and plain white.
W, H = 2048, 512
s = np.ones((H, W, 3), np.float32) * grey("#D9D8D2")
s *= (1 + 0.015 * noise((H, W), 741, 1.2, 3, 60))[..., None]
ink = grey("#17181A")
m = (np.arange(W) + 0.5) / W * 1.70
for k in range(1, 341):  # a mark each half centimetre
    d = np.abs(m - k * 0.005) * W / 1.70
    long = 25 if k % 20 == 0 else 15 if k % 10 == 0 else 11 if k % 2 == 0 else 6
    a = np.clip((1.5 if k % 10 == 0 else 1.0) - d, 0, 1)[None, :] * np.ones((long, 1))
    s[32 - long:32] += (ink - s[32 - long:32]) * a[..., None]
for k in range(1, 17):
    word = letters(str(k * 10), 12)
    x = int(k * 0.10 * W / 1.70) + 4
    h, w = word.shape
    s[2:2 + h, x:x + w] += (ink - s[2:2 + h, x:x + w]) * word[..., None]
q, p = np.mgrid[0:384, 0:384] - 191.5
r = np.hypot(q, p)
edge = lambda d: np.clip(d + 0.5, 0, 1)
quarter = edge(p) * edge(q) + edge(-p) * edge(-q)
dark = np.maximum(quarter * edge(176 - r), edge(r - 176))
s[64:448, 64:448] += (ink - s[64:448, 64:448]) * dark[..., None]
s *= (1 - 0.05 * smooth(noise((H, W), 742, 1.3, 4, 80), 0.6, 2.2))[..., None]
save("car_stickers", *np.moveaxis(s, -1, 0), quality=93)
