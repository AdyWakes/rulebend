"""G15: all signs of use in one 2048 atlas, colour and cover.   blender -b --factory-startup --python art/tools/build/g15_textures.py

Every field is used once, so no view can show the same one twice. FIELDS is also read by g15_wear.py.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

N = 2048
# left, bottom, width, height in pixels
FIELDS = {"pass_a": (0, 0, 2048, 128), "pass_b": (0, 128, 2048, 128), "duct": (0, 256, 2048, 64)}
FIELDS |= {f"tape_{i}": (256 * (i % 8), 320 + 64 * (i // 8), 256, 64) for i in range(16)}
FIELDS |= {f"dust_{i}": (512 * i, 512, 512, 512) for i in range(3)} | {"path": (1536, 512, 512, 512)}
FIELDS |= {f"scuff_{i}": (256 * (i % 4), 1024 + 256 * (i // 4), 256, 256) for i in range(8)}
FIELDS |= {"puddle": (1024, 1024, 512, 512), "streak": (1536, 1024, 256, 512), "sheet": (1792, 1024, 256, 364)}


def main():
    from paint import blur, grey, letters, noise, save, smooth
    rgba = np.zeros((N, N, 4), np.float32)

    def put(name, colour, cover):
        x, y, w, h = FIELDS[name]
        c = grey(colour) if isinstance(colour, str) else colour
        rgba[y:y + h, x:x + w, :3] = c
        rgba[y:y + h, x:x + w, 3] = np.clip(cover, 0, 1)

    def around(name):
        """0 to 1 across the field, and a fade that is 0 at its border."""
        _, _, w, h = FIELDS[name]
        y, x = np.mgrid[0:h, 0:w].astype(np.float32)
        x, y = (x + 0.5) / w, (y + 0.5) / h
        return x, y, smooth(np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y)), 0.0, 0.12)

    # Where the cleaning machine drove, the grey film is gone. Its lips leave a thin line of dirt on both sides.
    for i, name in enumerate(("pass_a", "pass_b")):
        x, y, _ = around(name)
        cloud = noise((128, 2048), 1501 + i, 1.4, 2, 60)
        ends = smooth(x, 0.0, 0.10) * (1 - smooth(x, 0.86, 1.0))
        inside = smooth(y, 0.10, 0.17) * (1 - smooth(y, 0.83, 0.90))
        brush = 0.5 + 0.5 * np.sin(y * 70 + 1.5 * np.sin(x * 40 + i))
        # The line is broken and wanders, otherwise it looks drawn with a ruler.
        part = np.repeat(noise((128, 2048), 1505 + i, 1.3, 3, 26)[64:65], 128, 0)
        sway = 0.022 * np.repeat(noise((128, 2048), 1507 + i, 1.6, 2, 12)[64:65], 128, 0)
        rim = np.exp(-(((y - 0.115 - sway) / 0.030) ** 2)) * smooth(part, 0.1, 1.6) + np.exp(-(((y - 0.885 - sway) / 0.030) ** 2)) * smooth(-part, 0.3, 1.8)
        clean, dirt = inside * (0.100 + 0.024 * cloud + 0.020 * brush), 0.085 * np.clip(rim, 0, 1)
        cover = clean + dirt
        colour = (grey("#C9CDCD") * clean[..., None] + grey("#3B3A37") * dirt[..., None]) / np.maximum(cover, 1e-4)[..., None]
        put(name, colour, cover * ends)

    # Dust that fell on the duct: thick on top, nothing below the middle. y runs once over the top.
    x, y, _ = around("duct")
    put("duct", "#8D8A83", smooth(np.sin(np.pi * y), 0.35, 0.95) * (0.62 + 0.10 * noise((64, 2048), 1511, 1.0, 3)))

    # Tape that stayed on the floor: torn ends, dirt on it, and pieces missing.
    for i in range(16):
        name, rng = f"tape_{i}", np.random.default_rng(1520 + i)
        x, y, _ = around(name)
        rough = noise((64, 256), 1540 + i, 1.1, 3)
        tear = lambda k: 0.010 * np.interp(y[:, 0], np.linspace(0, 1, 14), rng.standard_normal(14))[:, None] * k
        left, right = rng.uniform(0.03, 0.07), rng.uniform(0.93, 0.97) - 0.22 * (i % 3 == 2)
        cover = smooth(x - left - tear(1.4), 0, 0.008) * (1 - smooth(x - right - tear(1.4), -0.008, 0)) * smooth(y, 0.06, 0.10) * (1 - smooth(y, 0.90, 0.94))
        gone = smooth(rough, 1.25, 1.55)
        shade = 1 + 0.05 * rough - 0.10 * smooth(noise((64, 256), 1560 + i, 0.7, 10), 0.6, 2.0)
        put(name, grey("#3E6F74") * shade[..., None], cover * (1 - gone) * 0.90)

    # Dust on the three cabinets. Things stood in it: a box, two mugs, a hand wiped along the front edge.
    for i in range(3):
        name = f"dust_{i}"
        x, y, _ = around(name)
        film = 0.40 + 0.08 * noise(512, 1580 + i, 1.2, 2) + 0.05 * noise(512, 1590 + i, 0.3, 60)
        film *= 0.55 + 0.45 * smooth(y, 0.05, 0.45)
        if i == 0:
            inside = smooth(0.17 - np.abs((x - 0.33) * 0.96 + (y - 0.42) * 0.28), 0, 0.012) * smooth(0.12 - np.abs((y - 0.42) * 0.96 - (x - 0.33) * 0.28), 0, 0.012)
            film *= 1 - 0.75 * inside
        if i == 1:
            for cx, cy in ((0.70, 0.36), (0.55, 0.27)):
                film += 0.22 * np.exp(-(((np.hypot(x - cx, y - cy) - 0.050) / 0.005) ** 2))
        if i == 2:
            film *= 1 - 0.8 * smooth(0.055 - np.abs(y - 0.12 - 0.04 * np.sin(x * 5)), 0, 0.03) * smooth(x, 0.15, 0.3) * (1 - smooth(x, 0.62, 0.8))
        edge = smooth(np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y)), 0.0, 0.02)
        put(name, "#B3AFA6", film * edge)

    # The foot of the stair, where all shoes turn. It is greyer than the floor around it.
    x, y, fade = around("path")
    r = np.hypot((x - 0.5) * 1.05, (y - 0.5) * 1.3)
    put("path", "#4A4844", (1 - smooth(r, 0.12, 0.46)) * (0.20 + 0.07 * noise(512, 1601, 1.2, 3) + 0.05 * noise(512, 1602, 0.4, 40)) * fade)

    # Black marks of rubber soles: each is a few short arcs, side by side.
    for i in range(8):
        name, rng = f"scuff_{i}", np.random.default_rng(1610 + i)
        x, y, fade = around(name)
        grain, cover = noise(256, 1630 + i, 0.5, 20), np.zeros((256, 256), np.float32)
        for _ in range(int(rng.integers(1, 4))):
            cx, cy, bend, turn = rng.uniform(0.4, 0.6), rng.uniform(0.38, 0.62), rng.uniform(-1.2, 1.2), rng.uniform(-0.35, 0.35)
            u, v = (x - cx) * np.cos(turn) + (y - cy) * np.sin(turn), (y - cy) * np.cos(turn) - (x - cx) * np.sin(turn)
            v = v - bend * u * u
            long, wide = rng.uniform(0.14, 0.28), rng.uniform(0.012, 0.034)
            t = np.clip((u + long) / (2 * long), 0, 1)
            mark = smooth(t, 0, 0.12) * (1 - smooth(t, 0.35, 1.0)) * np.exp(-((v / wide) ** 4))
            cover = np.maximum(cover, mark * np.clip(0.62 + 0.24 * grain, 0, 1) * rng.uniform(0.6, 1.0))
        put(name, "#1D1C1B", cover * fade)

    # Water and a little oil from the filter bowl: old rings on the floor, streaks on the wall.
    x, y, fade = around("puddle")
    wobble = 0.030 * noise(512, 1651, 2.2, 2, 14)
    cover = np.zeros((512, 512), np.float32)
    for cx, cy, r, deep in ((0.50, 0.52, 0.30, 0.30), (0.46, 0.47, 0.19, 0.34), (0.58, 0.56, 0.11, 0.40)):
        d = np.hypot(x - cx, y - cy) + wobble
        cover = np.maximum(cover, deep * (0.45 * (1 - smooth(d, r - 0.03, r)) + 0.75 * np.exp(-(((d - r) / 0.007) ** 2))))
    rng = np.random.default_rng(1652)
    for _ in range(26):
        a, far, r = rng.uniform(0, 6.28), abs(rng.normal(0, 0.17)), rng.uniform(0.004, 0.012)
        cover = np.maximum(cover, 0.5 * (1 - smooth(np.hypot(x - 0.52 - far * np.cos(a), y - 0.53 - far * np.sin(a)), r * 0.7, r)))
    put("puddle", "#4B4234", cover * fade)
    x, y, fade = around("streak")
    cover = np.zeros((512, 256), np.float32)
    rng = np.random.default_rng(1653)
    for k, cx in enumerate((0.50, 0.44, 0.57, 0.53, 0.38)):
        way = cx + 0.012 * np.interp(y[:, 0], np.linspace(0, 1, 9), rng.standard_normal(9))[:, None]
        end, wide = (0.05, 0.30, 0.42, 0.16, 0.60)[k], rng.uniform(0.010, 0.024)
        cover = np.maximum(cover, (0.42 - 0.05 * k) * np.exp(-(((x - way) / wide) ** 2)) * smooth(y, end, end + 0.25) * (0.75 + 0.25 * y))
    put("streak", "#4A4236", cover * smooth(x, 0, 0.1) * (1 - smooth(x, 0.9, 1)))

    # The sheet on the clipboard: a form with rows, ticks and a few words. It covers fully.
    ink = np.zeros((364, 256), np.float32)

    def words(text, size, left, base):
        t = letters(text, size)
        ink[base:base + t.shape[0], left:left + t.shape[1]] = np.maximum(ink[base:base + t.shape[0], left:left + t.shape[1]], t)

    words("TEST LIST 07", 16, 20, 318)
    rng = np.random.default_rng(1661)
    for row in range(10):
        base = 282 - 26 * row
        ink[base - 7:base - 6, 18:238] = 0.45
        ink[base:base + 11, 20:21] = ink[base:base + 11, 30:31] = ink[base:base + 1, 20:31] = ink[base + 10:base + 11, 20:31] = 0.8
        at = 40
        while at < 40 + rng.uniform(70, 165):
            wide = int(rng.uniform(10, 32))
            ink[base + 2:base + 7, at:at + wide] = 0.55
            at += wide + 6
        if row < 7:
            for k in range(9):
                ink[base + 1 + max(k - 3, 3 - k):base + 4 + max(k - 3, 3 - k), 21 + k] = 1
    page = grey("#E9E7E0") * (1 + 0.012 * noise((364, 256), 1662, 1.4, 2))[..., None]
    put("sheet", page + (grey("#2A3036") - page) * ink[..., None], np.ones((364, 256)))

    # Around a field the colour goes on, so that smaller versions of the picture do not get dark borders.
    save("wear_atlas", rgba, exact=True)


if __name__ == "__main__":
    main()
