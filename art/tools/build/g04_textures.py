"""G4: maps for painted steel, bare steel, rubber and the walls. All of them repeat.

    blender -b --factory-startup --python art/tools/build/g04_textures.py

The colour maps are nearly white. A material multiplies them with its own colour.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import blur, noise, normal, save, scratches, smooth, stamps

N = 1024  # 2 m, so 512 px per metre


def store(name, tone, rough, height, metal=0.0, occlusion=1.0, strength=1.0):
    ones = np.ones_like(tone)
    save(name + "_color", tone)
    save(name + "_orm", ones * occlusion, np.clip(rough, 0, 1), ones * metal)
    save(name + "_normal", normal(height, strength))


def coat():
    """Powder coat: orange peel, hands and cloths leave dull patches, a few fine scratches."""
    slow, fine = noise(N, 1, 1.7, 1, 40), noise(N, 2, 0.8, 60)
    marks = scratches(N, 3, 50, (40, 420))
    dots, _ = stamps(N, 4, 160, (0.7, 1.6))
    store("coat", 0.93 + 0.012 * slow + 0.006 * fine + 0.05 * marks - 0.10 * dots,
          0.44 + 0.035 * slow + 0.012 * fine + 0.10 * marks, 1.4 * noise(N, 5, 1.2, 60, 260) - 0.3 * marks)


def steel():
    """Rolled steel: long grain, stains where hands and water were."""
    stretch = noise((N, N), 11, 0.9, 30)
    grain = np.fft.irfft2(np.fft.rfft2(stretch) * np.exp(-((np.fft.rfftfreq(N)[None, :] * N / 14) ** 2)), s=(N, N)).astype(np.float32)
    grain /= grain.std()
    slow = noise(N, 12, 1.6, 2, 90)
    marks = scratches(N, 13, 220, (30, 380))
    store("steel", 0.88 + 0.022 * grain + 0.035 * slow + 0.07 * marks, 0.37 + 0.022 * grain + 0.05 * slow - 0.06 * marks,
          0.35 * grain - 0.3 * marks, metal=1.0)


def rubber():
    slow, fine = noise(N, 21, 1.5, 2, 120), noise(N, 22, 0.5, 80)
    marks = scratches(N, 23, 120, (20, 200), 1.0)
    store("rubber", 0.85 + 0.05 * slow + 0.03 * fine + 0.12 * marks, 0.80 + 0.04 * slow + 0.02 * fine - 0.05 * marks, 0.35 * fine)


def panel_ribs():
    """The ribs above 5 m, where they are no real shapes: 4 in 1 m, 40 mm wide and 12 mm deep."""
    x = (np.arange(N) + 0.5) / N
    off = np.abs((x * 4) % 1 - 0.5) / 4
    height = 0.012 * (1 - np.clip((off - 0.010) / 0.012, 0, 1))
    height = blur(np.repeat(height[None, :].astype(np.float32), 64, 0), 1.5)
    save("panel_ribs_normal", normal(np.tile(height, (4, 1)) * N, 1.0))


def kick():
    """The lower wall: 8 m long and 1.2 m high. Carts hit it 20 to 40 cm above the floor."""
    w, h = 2048, 512
    y = ((np.arange(h) + 0.5) / h * 1.2)[:, None]
    rng = np.random.default_rng(31)
    teal = np.array([0x1F, 0x46, 0x50], np.float32) / 255
    slow, fine = noise((h * 2, w), 32, 1.6, 2, 60)[:h], noise((h * 2, w), 33, 0.8, 80)[:h]
    scuff, bare, rough = (np.zeros((h, w), np.float32) for _ in range(3))
    for i in range(330):
        cy = np.clip(rng.normal(0.30, 0.055), 0.16, 0.46) if i < 275 else rng.uniform(0.05, 1.1)
        length, x0 = rng.gamma(1.8, 0.16), rng.uniform(0, 8)
        slope, thick = rng.normal(0, 0.03), rng.uniform(0.002, 0.011)
        n = int(length / 8 * w) + 2
        cols = (int(x0 / 8 * w) + np.arange(n)) % w
        t = np.linspace(0, 1, n)[None, :]
        line = np.exp(-(((y - cy - slope * length * t) / thick) ** 2)) * np.sin(np.pi * t) ** 0.5
        line = line * smooth(fine[:, cols] + 0.8 * slow[:, cols], -1.3, 0.8) * rng.uniform(0.45, 1)
        target = bare if rng.random() < 0.16 else scuff
        target[:, cols] = np.maximum(target[:, cols], line)
    foot = np.exp(-y / 0.05) * smooth(fine + slow, -0.5, 1.6)
    dust = np.exp(-y / 0.2) * 0.42
    colour = teal[None, None, :] * (1 + 0.05 * slow + 0.02 * fine)[..., None]
    colour = colour + (np.array([0.47, 0.52, 0.53]) - colour) * (0.8 * scuff)[..., None]
    colour = colour + (np.array([0.50, 0.50, 0.49]) - colour) * np.clip(bare * 1.1 + 0.5 * foot, 0, 1)[..., None]
    colour = colour + (np.array([0.45, 0.45, 0.44]) - colour) * (dust * smooth(slow, -2, 2))[..., None]
    save("kick_color", colour)
    save("kick_orm", np.ones((h, w), np.float32), 0.42 + 0.05 * slow + 0.15 * scuff + 0.25 * dust - 0.05 * bare, (bare > 0.55).astype(np.float32))
    save("kick_normal", normal(0.6 * noise((h * 2, w), 34, 1.2, 60, 260)[:h] - 0.6 * blur(bare + 0.4 * scuff, 0.8), 1.0))


for make in (coat, steel, rubber, panel_ribs, kick):
    make()
