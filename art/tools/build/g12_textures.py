"""G12: road paint on concrete. Colour, with coverage in the alpha channel. Everything is worked out in metres."""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import blur, grey, letters, save, smooth

TRACK, TYRE = 0.76, 0.20  # the wheels of the test car run here, left and right of the lane centre
WHITE, YELLOW, DIRT = grey("#E4E3DE"), grey("#E5A823"), grey("#77756F")


def field(h, w, size, seed, slope, low, high, pull=(1, 1)):
    """Noise with waves per metre, whatever the shape of the picture. size: (height, width) in metres."""
    rng = np.random.default_rng(seed)
    spectrum = np.fft.rfft2(rng.standard_normal((h, w), dtype=np.float32))
    f = np.hypot(np.fft.fftfreq(h, size[0] / h)[:, None] * pull[0], np.fft.rfftfreq(w, size[1] / w)[None, :] * pull[1])
    gain = np.where(f >= low, np.maximum(f, 1e-6) ** -slope, 0) * np.exp(-((f / high) ** 4))
    out = np.fft.irfft2(spectrum * gain, s=(h, w)).astype(np.float32)
    return out / out.std()


def paint(shape, size, seed, colour, tyre=0.0, thick=2.7, drive=(1, 4)):
    """Colour and coverage of paint that is thin where tyres pass and cracks where it is thick."""
    h, w = shape
    grain = field(h, w, size, seed, 0.6, 30, 260)
    if np.ndim(tyre):  # tyres rub along the lane, so the paint goes in streaks there
        streaks = field(h, w, size, seed + 4, 0.8, 14, 200, drive)
        grain = grain * (1 - 0.7 * tyre) + streaks * 0.9 * tyre
    big = field(h, w, size, seed + 1, 1.2, 0.5, 7)
    cover = smooth(grain + thick + 0.45 * big - 1.75 * tyre, 0, 0.7)
    ridge = np.abs(field(h, w, size, seed + 2, 1.3, 4, 90))
    where = smooth(field(h, w, size, seed + 3, 1.2, 0.4, 3), 0.1, 0.9)
    cover = cover * (1 - 0.9 * where * (1 - smooth(ridge, 0.014, 0.045)))
    dirt = np.clip(0.05 + 0.04 * big + 0.05 * grain * (big > 0.5) + 0.34 * tyre * (0.8 + 0.25 * big), 0, 0.6)
    rgb = colour * (1 - dirt[..., None]) + DIRT * dirt[..., None]
    return rgb, cover


def strip(name, shape, size, wide, seed, tyres=False, thick=2.7):
    """A line that runs along u. The picture is wider than the line, so its edge can be uneven."""
    h, w = shape
    tall = 8  # cut out of a larger field, so the noise does not repeat across the line
    y = (np.arange(h) + 0.5) / h * size[0] - size[0] / 2
    along = (np.arange(w) + 0.5) / w * size[1] - size[1] / 2
    tyre = np.zeros((h * tall, w), np.float32)
    if tyres:
        tyre += smooth(TYRE / 2 + 0.03 - np.abs(np.abs(along) - TRACK), 0, 0.06)[None, :]
    rgb, cover = paint((h * tall, w), (size[0] * tall, size[1]), seed, WHITE, tyre, thick, (4, 1))
    wave = field(h * tall, w, (size[0] * tall, size[1]), seed + 5, 1.3, 2, 120)[:h]
    inside = wide / 2 - np.abs(y)[:, None] + 0.0011 * wave
    a = cover[:h] * smooth(inside, -0.0005, 0.0010)
    middle = (a.sum(1) * y).sum() / a.sum() * 1000
    width = a.max(1) > 0.5
    print(f"MEASURED {name}: centre off by {middle:.2f} mm, width {width.sum() * size[0] / h * 1000:.0f} mm")
    save(name, np.dstack([rgb[:h], a]), exact=True)


strip("paint_line", (64, 4096), (0.07, 4.0), 0.05, 200)
strip("paint_zone_line", (128, 2048), (0.11, 3.35), 0.09, 220, tyres=True, thick=2.9)

# The yellow field, 1.91 m along the lane and 3.35 m across. Its thin centre line is part of it.
H, W, size = 2048, 1024, (3.35, 1.91)
y = (np.arange(H) + 0.5) / H * size[0] - size[0] / 2
x = (np.arange(W) + 0.5) / W * size[1] - size[1] / 2
wander = 0.012 * np.sin(x * 2.1 + 0.6)[None, :]
tyre = smooth(TYRE / 2 + 0.05 - np.abs(np.abs(y[:, None] + wander) - TRACK), 0, 0.10)
rgb, a = paint((H, W), size, 240, YELLOW, tyre * 0.8, 2.8)
wave = field(H, W, size, 246, 1.3, 2, 120)
line = smooth(0.0125 - np.abs(x)[None, :] + 0.0008 * wave, -0.0005, 0.0010)[..., None] * smooth(a, 0.2, 0.6)[..., None]
rgb = rgb * (1 - line) + (rgb / np.maximum(YELLOW, 0.01) * 0.98).mean(-1, keepdims=True) * WHITE * line
edge = smooth(size[1] / 2 - np.abs(x)[None, :] + 0.0012 * wave - 0.002, -0.0005, 0.0010) * smooth(size[0] / 2 - np.abs(y)[:, None] + 0.0012 * wave - 0.002, -0.0005, 0.0010)
save("paint_zone", np.dstack([rgb, a * edge]), exact=True)

# Ten stencil digits, 45 cm high, in cells of 0.40 x 0.50 m.
H, W, size = 512, 1024, (1.0, 2.0)
shape = np.zeros((H, W), np.float32)
cell_h, cell_w = H // 2, W / 5
for d in range(10):
    m = letters(str(d), round(0.45 * 1.345 * H / size[0]))
    m = m[np.ix_(m.max(1) > 0.5, m.max(0) > 0.5)]
    h, w = m.shape
    if d not in (1, 7):  # the bridges that hold a stencil together
        half = 0.011 * W / size[1]
        middle = w * (0.60 if d == 4 else 0.5)
        cut = np.abs(np.arange(w) + 0.5 - middle) < half
        m[:, cut] = 0
    else:
        cut = np.abs(np.arange(h) + 0.5 - h * 0.42) < 0.011 * H
        m[cut, :] = 0
    y0, x0 = (d // 5) * cell_h + (cell_h - h) // 2, round((d % 5 + 0.5) * cell_w - w / 2)
    shape[y0:y0 + h, x0:x0 + w] = m
    print(f"MEASURED digit {d}: {h / H * size[0] * 100:.1f} cm high, {w / W * size[1] * 100:.1f} cm wide")
rgb, a = paint((H, W), size, 260, WHITE, 0, 2.6)
wave = field(H, W, size, 266, 0.8, 6, 200)
a = a * smooth(blur(shape, 0.8) + 0.07 * wave, 0.35, 0.65) * (blur(shape, 2.0) > 0.02)
save("paint_numbers", np.dstack([rgb, a]), exact=True)
