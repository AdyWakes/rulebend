"""G9: the tyre. u runs once around, v from the inner to the outer edge along the surface."""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from g09_wheels import PITCHES, PROFILE, lengths
from paint import blur, letters, noise, normal, save, smooth

W, H = 2048, 512
s = np.array(lengths())
at = (np.arange(H) + 0.5) / H * s[-1]
radius = np.interp(at, s, [r for r, _ in PROFILE])[:, None]
z = np.interp(at, s, [q for _, q in PROFILE])[:, None]
u = (np.arange(W) + 0.5)[None, :] / W
px = H / s[-1]  # pixels per metre
tread = (np.abs(z) < 0.0572) & (radius > 0.315)
side = np.abs(z) > 0.0595

height = np.zeros((H, W), np.float32)
dark = np.zeros((H, W), np.float32)


def groove(distance, half, depth=1.0):
    """distance in metres from the middle line of the groove."""
    global height, dark
    cut = np.where(tread, 1 - smooth(np.abs(distance), half * 0.75, half * 1.25), 0).astype(np.float32)
    height = np.minimum(height, -cut * depth * 6)
    dark = np.maximum(dark, cut * depth)


around = 2 * np.pi * 0.32
for middle in (-0.034, 0.0, 0.034):
    groove(z - middle, 0.0045)
pitch = around / PITCHES
wave = lambda shift, slope, every=1: ((u * around + shift + slope * z) / (pitch * every) + 0.5) % 1 * pitch * every - pitch * every / 2
outer, inner = np.abs(z) > 0.040, (np.abs(z) > 0.006) & (np.abs(z) < 0.028)
groove(np.where(outer, wave(0, 0.35), 1), 0.0024, 0.9)
groove(np.where(inner & (np.abs(z) > 0.013), wave(0.012, -0.5), 1), 0.0016, 0.7)
groove(np.where(inner, wave(0.004, 0.6), 1), 0.0006, 0.5)

# Moulded lines and words on the sides.
raised = np.zeros((H, W), np.float32)
words_only = np.zeros((H, W), np.float32)
for r, wide in ((0.2835, 0.0008), (0.2795, 0.0008), (0.2245, 0.0010), (0.2210, 0.0010), (0.2170, 0.0010)):
    raised += np.where(side, np.exp(-(((radius - r) / wide) ** 2)), 0)
teeth = np.where(side & (np.abs(radius - 0.2895) < 0.0035), (np.sin(u * 2 * np.pi * 360) > 0), 0)
raised = np.maximum(raised, 0.8 * teeth)
for words, high, where, face in (("TEST TYRE", 0.021, 0.25, 1), ("185/70 R15", 0.019, 0.75, 1), ("RULEBEND LAB", 0.012, 0.50, 1), ("TREAD WEAR 300", 0.009, 0.0, 1), ("185/70 R15", 0.019, 0.25, -1)):
    a = letters(words, high * px)
    a = a[::-1, ::-1] if face > 0 else a  # letters stand on the rim, read from outside
    middle = int(np.argmin(np.abs(radius[:, 0] - 0.2520) + (np.sign(z[:, 0]) != face)))
    rows = middle - a.shape[0] // 2 + np.arange(a.shape[0])
    cols = (int(where * W) - a.shape[1] // 2 + np.arange(a.shape[1])) % W
    raised[np.ix_(rows, cols)] = np.maximum(raised[np.ix_(rows, cols)], a)
    words_only[np.ix_(rows, cols)] = np.maximum(words_only[np.ix_(rows, cols)], a)
height = height + 2.4 * blur(raised, 0.6)

slow, fine = noise((H * 4, W), 1, 1.5, 3, 120)[:H], noise((H * 4, W), 2, 0.7, 80)[:H]
colour = 0.195 + 0.010 * slow + 0.006 * fine
colour = colour + 0.055 * tread * smooth(slow + 0.4 * fine, -1.5, 1.5) * (1 - dark)  # the running surface is grey from the floor
scuff = np.exp(-(((radius - 0.303) / 0.011) ** 2)) * (np.abs(z) > 0.05) * smooth(slow + 0.7 * fine, -0.4, 1.4)
colour = colour + 0.13 * scuff
colour = colour + 0.030 * (side & (radius < 0.235)) * smooth(slow, -1, 2)  # brake dust and floor dust near the rim
colour = colour + 0.045 * blur(raised, 0.6)  # hands and cloths rub the raised letters
colour = colour + 0.20 * words_only * smooth(slow + 0.6 * fine, -2.2, 0.8)  # painted letters, half worn off
colour = colour * (1 - 0.62 * dark)
colour = np.where(side | tread, colour, colour * 0.6)
save("tyre_color", np.stack([colour * 1.02, colour, colour * 0.97], -1))
save("tyre_orm", 1 - 0.5 * dark, 0.78 + 0.03 * slow + 0.05 * scuff - 0.07 * raised + 0.05 * tread, np.zeros_like(colour))
save("tyre_normal", normal(blur(height, 0.7) + 0.10 * fine, 0.8))
