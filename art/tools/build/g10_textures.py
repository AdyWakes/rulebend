"""G10: yellow and black edges, and the twist of a steel cable."""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import blur, noise, normal, save, scratches, smooth

n = 1024  # 1 m
x, y = np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n)
slow, fine = noise(n, 1, 1.5, 3, 80), noise(n, 2, 0.8, 80)
stripe = smooth(np.abs(((x + y) * 7) % 1 - 0.5) + 0.004 * fine, 0.235, 0.265)[..., None]
colour = np.array([0.70, 0.52, 0.17]) * (1 + 0.03 * slow)[..., None] * (1 - stripe) + np.array([0.12, 0.12, 0.12]) * stripe
marks = np.maximum(scratches(n, 3, 90, (30, 260), 1.2), 0.8 * smooth(fine + 0.9 * slow, 2.3, 2.9))[..., None]
save("hazard_color", colour + (np.array([0.42, 0.41, 0.40]) - colour) * np.clip(marks * 1.1, 0, 1))

n = 256  # u once around, v one turn of the six strands
u, v = np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n)
t = ((u + v) * 6) % 1
wires = 0.12 * np.cos(2 * np.pi * (u * 36 - v * 12))
height = (np.sqrt(np.clip(1 - (2 * t - 1) ** 2, 0, 1)) * 9 + wires * 6).astype(np.float32)
save("rope_normal", normal(blur(height, 0.8), 0.35))
