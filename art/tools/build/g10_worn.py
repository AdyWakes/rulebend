"""G10: powder coat on machines that people work with. Chips down to primer and steel, and rubbed places. 2 m."""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import blur, noise, normal, save, scratches, smooth, stamps

N = 1024
slow, mid, fine = noise(N, 41, 1.7, 1, 40), noise(N, 42, 1.3, 6, 90), noise(N, 43, 0.8, 60)
chip = smooth(0.75 * mid + 0.55 * fine + 0.45 * slow, 2.55, 2.75)  # few, in groups
marks = np.maximum(scratches(N, 44, 170, (30, 380), 0.9), 0.7 * scratches(N, 45, 60, (120, 700), 1.6))
rubbed = smooth(slow + 0.35 * mid, 0.5, 2.3)
dust = smooth(-slow + 0.5 * mid, 0.6, 2.6)
colour = 0.90 + 0.020 * slow + 0.008 * fine + 0.10 * rubbed
colour = np.stack([colour] * 3, -1)
# The map is multiplied with a dark paint, so it cannot show bright steel. It goes to its brightest there.
colour = np.clip(colour + (0.55 * marks + 0.5 * chip)[..., None] * 0.25, 0, 1)
save("worn_color", colour)
save("worn_orm", np.ones((N, N), np.float32), np.clip(0.45 + 0.05 * slow - 0.09 * rubbed + 0.16 * marks + 0.12 * dust + 0.02 * fine, 0, 1), np.zeros((N, N), np.float32))
save("worn_normal", normal(1.2 * noise(N, 46, 1.2, 60, 260) - 6 * blur(chip, 0.8) - 1.5 * marks, 1.0))
save("worn_mask", np.clip(0.9 * chip + 0.75 * marks * smooth(fine, -0.5, 1.5) + 0.0 * dust, 0, 1), 0.55 * dust, rubbed)
