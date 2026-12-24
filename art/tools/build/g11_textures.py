"""G11: the picture on the screen before a run of mission 2. The browser draws the live one in G25.

It shows what is given and the target. It never shows the friction that is needed.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import grey, letters, save

W, H = 2048, 820
a = np.ones((H, W, 3), np.float32) * grey("#0F1A1E")
white, soft, goal = grey("#EDF1F2"), grey("#9FB4BA"), grey("#E5A823")


def write(words, height, y, colour, left=None, right=None):
    """y: the middle of the line, from the top."""
    m = letters(words, height)
    h, w = m.shape
    x = left if right is None else right - w
    y0 = H - y - h // 2
    part = a[y0:y0 + h, x:x + w]
    part += (colour - part) * m[..., None]


a[H - 176:, :] = grey("#1F4650")
write("ON THE LINE", 92, 90, white, left=70)
write("TEST 2", 92, 90, soft, right=W - 70)
for y, name, value, colour in ((288, "SPEED", "12 m/s", white), (488, "GRAVITY", "9.8 m/s²", white), (700, "STOP AT", "10 to 12 m", goal)):
    write(name, 104, y, soft if colour is white else goal, left=70)
    write(value, 122, y, colour, right=W - 70)
for y in (388, 588):
    a[H - y - 2:H - y + 2, 70:W - 70] = grey("#2B4048")
save("screen_mission_2", a)
