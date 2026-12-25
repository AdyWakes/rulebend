"""G7: where each panel of the car lies on its 2048 texture. Only numpy.

The texture is ATLAS metres wide and high, and every chart keeps its real size on it (441 pixels per metre). So wear
can be painted in metres. x runs forwards, y to the left and z up; u = -x runs back from the nose.
"""
import numpy as np

ATLAS = 4.64
ORDER = ("right", "left", "front", "rear", "roof", "bonnet", "tailgate", "mask", "plain")
# left, bottom, width, height of each rectangle in metres
BOX = {"right": (0, 0, 4.06, 1.26), "left": (0, 1.26, 4.06, 1.26), "front": (0, 2.52, 2.32, 0.36), "rear": (2.32, 2.52, 2.32, 0.36), "roof": (0, 2.88, 1.95, 1.22),
       "bonnet": (1.95, 2.88, 1.50, 1.22), "tailgate": (3.45, 2.88, 1.19, 1.34), "mask": (0, 4.10, 1.40, 0.24), "plain": (4.06, 0, 0.58, 2.52)}
LOW = 0.215  # height above the ground at the lower edge of the side charts


def place(chart, p):
    """Points on the car to metres on the texture."""
    u, y, z = -p[..., 0], p[..., 1], p[..., 2]
    v = np.abs(y)
    if chart in ("right", "left"):
        # The shoulder looks up. There the texture also follows the way inwards, otherwise it would be stretched.
        t = np.clip((z - 0.62) / 0.08, 0, 1)
        return np.stack([u + 0.03, BOX[chart][1] + z - LOW + 0.8 * np.clip(0.86 - v, 0, 0.13) * t], -1)
    if chart == "front":
        return np.stack([1.16 + np.sign(y) * (v + 0.75 * np.maximum(u - 0.03, 0)), 2.54 + z - 0.20], -1)
    if chart == "rear":
        return np.stack([3.48 - np.sign(y) * (v + 0.75 * np.maximum(3.97 - u, 0)), 2.54 + z - 0.20], -1)
    if chart == "roof":
        return np.stack([u - 1.60, 3.49 + y], -1)
    if chart == "bonnet":
        return np.stack([2.70 + y, 2.92 + u - 0.08], -1)
    if chart == "tailgate":
        return np.stack([3.50 + z - 0.50, 3.55 + y], -1)
    if chart == "mask":
        return np.stack([0.70 + y, 4.12 + z - 0.49], -1)
    return np.stack([4.35 + 0.1 * p[..., 0], 1.2 + 0.1 * (y + z)], -1)


def of_panel(name, back=False):
    """The chart of a panel. The sides are split by `uv`."""
    if name.startswith("bumper") or name == "intake":
        return "rear" if back else "front"
    return {"bonnet": "bonnet", "cowl": "bonnet", "roof": "roof", "tailgate": "tailgate", "mask": "mask", "plain": "plain"}.get(name, "side")


def uv(chart, p):
    """Texture coordinates 0 to 1. For a side, the middle of the part decides between right and left."""
    if chart == "side":
        chart = "right" if p[..., 1].mean() < 0 else "left"
    return place(chart, p) / ATLAS
