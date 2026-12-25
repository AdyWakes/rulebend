"""G8: what lies on the windows of the car.   blender -b --factory-startup --python art/tools/build/g08_textures.py

  car_frit     the black border with its dots, baked onto the inside of the glass. 40 mm along the edge, 50 mm inwards. Alpha is the paint
  car_glass    red is the dirt on the glass, 0 to 1. Four fields: windscreen, right door, and two for all other windows
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import blur, noise, save, smooth

W, H = 256, 320
PX = W / 0.040
y, x = (np.mgrid[0:H, 0:W] + 0.5) / PX
cover = np.clip((0.021 - y) * PX + 0.5, 0, 1)
for row, radius in enumerate((0.0036, 0.0031, 0.0025, 0.0018, 0.0011)):  # the dots get smaller, so the border fades out
    cy = 0.0240 + 0.0056 * row
    dx = (x - 0.004 * (row % 2) + 0.004) % 0.008 - 0.004
    cover = np.maximum(cover, np.clip((radius - np.hypot(dx, y - cy)) * PX + 0.5, 0, 1))
black = np.full((H, W), 0.045, np.float32)
save("car_frit", black, black, black, cover.astype(np.float32), exact=True)

N = 1024
half = N // 2
cloud, fine = noise(N, 801, 1.6, 2, 40), noise(N, 802, 0.6, 60)
dirt = 0.018 + 0.007 * cloud + 0.006 * fine

# The windscreen, 1.40 x 0.42 m, seen in y and z. Two arcs around the feet of the wipers are clean, and their edges are not.
z, across = (np.mgrid[0:half, 0:half] + 0.5) / half
z, across = 0.92 + 0.42 * z, -0.70 + 1.40 * across
wiped, edge, streak = np.zeros((half, half)), np.zeros((half, half)), np.zeros((half, half))
rings = np.convolve(np.random.default_rng(803).standard_normal(900), np.hanning(7), "same")
for foot, reach in ((-0.42, 0.55), (0.10, 0.52)):  # v of the wipers is -y
    r = np.hypot((across - foot), (z - 0.915) * 1.75)  # the glass lies back, so heights are longer on it
    wiped = np.maximum(wiped, smooth(r, 0.10, 0.12) * (1 - smooth(r, reach - 0.006, reach)))
    edge = np.maximum(edge, np.exp(-((r - reach) / 0.006) ** 2))
    streak += np.clip(rings[(r * 1200).astype(int) % 900], 0, 3) * (r < reach) * 0.011
screen = dirt[:half, :half] * (1 - 0.8 * wiped) + 0.060 * edge + streak
dirt[:half, :half] = np.clip(screen, 0, 1)

# The right door, 1.20 x 0.42 m, seen in u (from the front to the back) and z. Two fingers pushed the door shut.
u, z = np.meshgrid(1.30 + 1.20 * (np.arange(half) + 0.5) / half, 0.92 + 0.42 * (np.arange(half) + 0.5) / half)
for cu, cz, lean in ((2.262, 1.012, 0.25), (2.288, 1.004, 0.32)):
    a, b = (u - cu) * np.cos(lean) + (z - cz) * np.sin(lean), -(u - cu) * np.sin(lean) + (z - cz) * np.cos(lean)
    r = np.hypot(a / 0.0085, b / 0.0125)
    lines = 0.75 + 0.25 * np.sin(np.hypot(a, b + 0.010) * 2 * np.pi / 0.0030)
    dirt[:half, half:] += 0.34 * (1 - smooth(r, 0.75, 1.1)) * lines
    dirt[:half, half:] += 0.08 * np.exp(-((a / 0.007) ** 2)) * smooth(cz - z, 0.0, 0.01) * (1 - smooth(cz - z, 0.02, 0.055))  # they slid down a little
save("car_glass", blur(dirt.astype(np.float32), 0.5), quality=94)
