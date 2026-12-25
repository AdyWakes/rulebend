"""G14: one 2048 atlas for all equipment: 16 squares of 1 m. The paints and metals are cut out of the hall's own maps."""
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import TEXTURES, blur, grey, letters, noise, normal, save, scratches, smooth, stamps

S = 512
color, orm, up = np.zeros((4 * S, 4 * S, 3), np.float32), np.ones((4 * S, 4 * S, 3), np.float32), np.zeros((4 * S, 4 * S, 3), np.float32)
up[:] = (0.5, 0.5, 1)


def load(name):
    img = bpy.data.images.load(os.path.join(TEXTURES, name + ".jpg"))
    img.colorspace_settings.name = "Non-Color"
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[..., :3]


lin = lambda a: np.where(a > 0.04045, ((a + 0.055) / 1.055) ** 2.4, a / 12.92)
srgb = lambda a: np.where(a > 0.0031308, 1.055 * np.maximum(a, 1e-6) ** (1 / 2.4) - 0.055, a * 12.92)
maps = {k: [load(f"{k}_{m}") for m in ("color", "orm", "normal")] for k in ("coat", "steel", "rubber", "worn")}
mask = load("worn_mask")


def put(col, row, c, o, n, k):
    """k: how much of the relief stays. The material uses the map at full strength."""
    at = np.s_[row * S:row * S + c.shape[0], col * S:col * S + c.shape[1]]
    color[at], orm[at] = c, o
    up[at] = np.array((0.5, 0.5, 1), np.float32) * (1 - k) + n * k


def cut(col, row, kind, colour, metal=0.0, rough=0.0, k=0.06, chips=0.0, corner=(0, 0), dirt=0.12):
    y, x = corner
    part = np.s_[y:y + S, x:x + S]
    c, o, n = (m[part].copy() for m in maps[kind])
    c = lin(c) * np.minimum(1, lin(grey(colour)) / 0.85)
    m = mask[part]
    c += (lin(grey("#8A8781")) - c) * (m[..., 1:2] * dirt)
    c += (lin(grey("#8F908E")) - c) * (m[..., 0:1] * chips)
    o[..., 1] = np.clip(o[..., 1] + rough, 0.05, 1)
    o[..., 2] = metal
    put(col, row, srgb(c), o, n, k)


# Concrete, 2 x 1 m: the side of a barrier. Rubber of tyres low down, chips along the upper edge.
H, W = S, 2 * S
big, mid, fine = noise(W, 301, 1.6, 2, 14)[:H], noise(W, 302, 1.0, 10, 110)[:H], noise(W, 303, 0.4, 100)[:H]
pit = np.hstack([stamps(S, 304, 150, (0.6, 2.4))[0], stamps(S, 305, 130, (0.6, 2.8))[0]])
pale = 1 + 0.050 * big + 0.030 * mid + 0.020 * fine - 0.35 * pit
c = grey("#9C9A94") * pale[..., None]
yy, xx = np.mgrid[0:H, 0:W] / S
rubber = np.zeros((H, W), np.float32)
for x0, x1, y0, rise, wide, dark in ((0.25, 1.15, 0.30, 0.10, 0.075, 0.55), (0.95, 1.75, 0.22, 0.02, 0.060, 0.40), (1.35, 1.92, 0.42, -0.14, 0.050, 0.30)):
    t = (xx - x0) / (x1 - x0)
    away = np.abs(yy - y0 - rise * t - 0.02 * np.sin(5 * t)) / (wide / 2)
    ends = smooth(t, 0, 0.18) * smooth(1 - t, 0, 0.35)
    ribs = 0.65 + 0.35 * np.sin(away * 9 + np.sign(yy - y0) * 1.5)
    rubber = np.maximum(rubber, dark * ends * smooth(1.15 - away, 0, 0.3) * ribs * smooth(mid + 1.3, 0, 1.2))
c = c * (1 - rubber[..., None]) + grey("#2B2A29") * rubber[..., None]
c *= (1 - 0.16 * smooth(0.13 - yy, 0, 0.13) * (0.8 + 0.3 * mid))[..., None]  # dirt from mopping
chip = smooth(mid * 0.7 + fine * 0.45 - 2.3 + 1.5 * smooth(np.maximum(yy - 0.728, 0.040 - yy), 0, 0.04), 0, 0.35)
c = c * (1 - 0.55 * chip[..., None]) + grey("#C3C0B8") * 0.55 * chip[..., None]
rough = np.clip(0.84 + 0.05 * mid - 0.12 * rubber, 0.5, 0.98)
o = np.dstack([1 - 0.5 * pit, rough, np.zeros_like(rough)])
n = normal(-1.6 * blur(pit, 0.7) + 0.10 * fine + 0.35 * mid - 1.2 * blur(chip, 0.8), 0.35)
put(0, 0, c, o, n, 0.7)
put(2, 0, (grey("#98968F") * pale[:, :S, None]), o[:, :S], n[:, :S], 0.7)
cut(3, 0, "steel", "#A9ABAB", metal=1.0, k=0.07)
cut(0, 1, "worn", "#1F4650", chips=0.45)
cut(1, 1, "worn", "#8E9497", chips=0.45, corner=(S, 0))
cut(2, 1, "worn", "#2B2F32", chips=0.40, corner=(0, S))
cut(3, 1, "coat", "#1C1E1F", rough=0.08, dirt=0.22)
cut(0, 2, "rubber", "#2A2A2A", k=0.10, dirt=0.35)
cut(1, 2, "steel", "#8D9294", metal=1.0, rough=0.10, k=0.07, corner=(S, S))
cut(0, 3, "worn", "#7A4A3F", chips=0.35, rough=0.10, corner=(S, S), dirt=0.35)  # an old, bleached cone
cut(1, 3, "coat", "#9C2A20", rough=-0.1, corner=(S, 0))
cut(3, 2, "worn", "#C9C8C2", chips=0.35, corner=(0, 0), dirt=0.45)
# Woven cloth for the sandbags.
y, x = np.mgrid[0:S, 0:S].astype(np.float32)
weave = np.sin(x * np.pi / 2) * np.where((y // 2) % 2 == 0, 1, -1)
soft = noise(S, 310, 1.5, 2, 20)
c = grey("#6C6A5F") * (1 + 0.08 * weave + 0.10 * soft)[..., None]
put(2, 2, c, np.dstack([np.ones((S, S)), np.full((S, S), 0.92), np.zeros((S, S))]), normal(0.3 * weave + 1.2 * soft, 0.25), 0.8)
# Wood for handles, with the grain along v.
grain = noise((S, S), 311, 1.0, 3, 200)
long = blur(np.repeat(noise(S, 312, 0.9, 6, 120)[:1], S, 0) + 0.25 * grain, 1.0)
put(2, 3, grey("#A48A66") * (1 + 0.11 * long)[..., None], np.dstack([np.ones((S, S)), 0.55 + 0.05 * grain, np.zeros((S, S))]), normal(0.3 * long, 0.25), 0.8)
# Small printed things. Places in pixels, from the bottom left: see LABELS in g14_equipment.py.
c, o = np.ones((S, S, 3), np.float32) * grey("#D9D8D2"), np.dstack([np.ones((S, S)), np.full((S, S), 0.45), np.zeros((S, S))]).astype(np.float32)
c[0:256, 0:256] = grey("#3A3B3A")
for i in range(8):
    for k in range(8):
        a, b = 10 + i * 30, 10 + k * 30
        c[a:a + 26, b:b + 26], c[a + 6:a + 20, b + 6:b + 20] = grey("#B9BAB6"), grey("#C9B25E")
        o[a + 6:a + 20, b + 6:b + 20, 1] = 0.2


def write(words, height, x, y, colour, centre=True):
    m = letters(words, height * 1.345)
    h, w = m.shape
    x0, y0 = int(x - w / 2) if centre else x, int(y - h / 2)
    part = c[y0:y0 + h, x0:x0 + w]
    part += (colour - part) * m[..., None]


c[0:160, 256:512], o[0:160, 256:512, 1] = grey("#10191C"), 0.2
write("READY", 34, 384, 112, grey("#7FD6A0"))
write("3 CAMERAS", 18, 384, 66, grey("#9FB4BA"))
write("GATE OK", 18, 384, 34, grey("#9FB4BA"))
for i, words in enumerate(("DATA 1", "DATA 2", "CONTROL", "LIGHT GATE", "TOOLS")):
    write(words, 28, 128, 256 + 25 + i * 50, grey("#1F4650"))
write("07", 60, 384, 210, grey("#2B2F32"))
put(3, 3, c, o, np.zeros((S, S, 3), np.float32), 0)
save("props_color", color, quality=93)
save("props_orm", orm, quality=93)
save("props_normal", up / 1.0, quality=93)
