"""G5: how the frosted lamp cover glows, and the seam of a spiral duct."""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import noise, normal, save, smooth

# Lamp cover: 1.5 m long (u), once around (v). The light strip sits in the middle and stops 5 cm before the caps.
w, h = 512, 64
x = np.minimum(np.arange(w) + 0.5, w - np.arange(w) - 0.5)[None, :] / w * 1.5
v = ((np.arange(h) + 0.5) / h * 2 - 1)[:, None]
glow = (0.16 + 0.84 * smooth(x, 0.0, 0.17)) * (0.42 + 0.58 * np.exp(-((v / 0.62) ** 2)))
glow = glow * (1 + 0.012 * noise((h * 8, w), 1, 1.2, 4)[:h])
save("lamp_cover", np.clip(np.stack([glow, glow ** 1.03, glow ** 1.09], -1), 0, 1))

# Spiral duct: u once around, v 1 m along. A folded seam climbs 12.5 cm per turn.
n = 512
u, z = np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n)
d = np.abs((z * 8 + u) % 1 - 0.5) * 0.125
save("duct_normal", normal((np.exp(-((d / 0.006) ** 2)) * 1.6 + 0.10 * noise(n, 2, 1.8, 2, 30)).astype(np.float32), 0.8))
