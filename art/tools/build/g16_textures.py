"""G16: the cover of a lamp that is off. Run without a window:

    blender -b --factory-startup --python art/tools/build/g16_textures.py

Same layout as lamp_cover: u along the lamp, v around the cover, 0.5 is its lowest line.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import noise, save, smooth

W, H, CHIPS = 1024, 64, 42  # one LED chip each 3.5 cm
u, v = np.meshgrid((np.arange(W) + 0.5) / W, (np.arange(H) + 0.5) / H)
side = np.abs(v - 0.5) * 2  # 0 at the bottom, 1 at the edge of the tray
end = np.minimum(u, 1 - u)

# Opal plastic lets about 60% through, so an unlit one is a middle grey and not white. One sees a hint of what is behind it.
grey = 0.555 + 0.012 * noise((H, W), 1, 1.6, 2, 40)
board = (1 - smooth(side, 0.22, 0.50)) * smooth(end, 0.022, 0.040)
grey = grey + 0.075 * board
chip = np.exp(-(((u * CHIPS) % 1 - 0.5) / 0.20) ** 2) * np.exp(-((side / 0.24) ** 2)) * board
grey = grey - 0.05 * chip
tray = smooth(side, 0.74, 0.97)  # the dark gap where the cover sits in the tray
ends = 1 - smooth(end, 0.0, 0.016)
shade = (1 - 0.55 * tray) * (1 - 0.5 * ends)
dust = 0.02 * smooth(noise((H, W), 2, 1.2, 3, 90), 0.4, 2.0) * smooth(side, 0.3, 0.9)
save("lamp_cover_off", np.clip(np.stack([(grey + 0.030 * chip) * shade + dust, (grey + 0.012 * chip) * shade + dust, (grey - 0.085 * chip - 0.012) * shade + dust], -1), 0, 1), quality=95)
