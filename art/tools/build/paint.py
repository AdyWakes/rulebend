"""Makes textures out of numbers with numpy, so that nothing has to be licensed.

All noise is made in the frequency domain, so every texture repeats without a seam.
"""
import os

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TEXTURES = os.path.join(os.path.dirname(os.path.dirname(HERE)), "textures")


def noise(size, seed, slope=1.5, low=1, high=None):
    """Mean 0, spread 1. low and high: waves per tile. A higher slope is smoother."""
    h, w = (size, size) if isinstance(size, int) else size
    rng = np.random.default_rng(seed)
    spectrum = np.fft.rfft2(rng.standard_normal((h, w), dtype=np.float32))
    fy, fx = np.fft.fftfreq(h)[:, None] * h, np.fft.rfftfreq(w)[None, :] * w
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1
    gain = f ** -slope
    gain *= f >= low
    if high:
        gain *= np.exp(-((f / high) ** 4))
    gain[0, 0] = 0
    out = np.fft.irfft2(spectrum * gain, s=(h, w)).astype(np.float32)
    return out / out.std()


def blur(a, radius):
    """Repeats at the edges. radius in pixels."""
    h, w = a.shape
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.rfftfreq(w)[None, :]
    return np.fft.irfft2(np.fft.rfft2(a) * np.exp(-2 * (np.pi * radius) ** 2 * (fx * fx + fy * fy)), s=(h, w)).astype(np.float32)


def smooth(a, low, high):
    t = np.clip((a - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def stamps(size, seed, count, radius, stretch=1.8, soft=0.35):
    """Round grains, as coverage and as one random number per grain."""
    rng = np.random.default_rng(seed)
    cover, value = np.zeros((size, size), np.float32), np.zeros((size, size), np.float32)
    for _ in range(count):
        r = rng.uniform(*radius)
        k = int(np.ceil(r * stretch)) + 1
        y, x = np.mgrid[-k:k + 1, -k:k + 1].astype(np.float32)
        a, s = rng.uniform(0, np.pi), rng.uniform(1, stretch)
        u, v = (x * np.cos(a) + y * np.sin(a)) / s, -x * np.sin(a) + y * np.cos(a)
        angle = np.arctan2(v, u)
        edge = r * (1 + 0.14 * np.sin(3 * angle + rng.uniform(0, 6)) + 0.08 * np.sin(5 * angle + rng.uniform(0, 6)))
        c = np.clip((edge - np.hypot(u, v)) / (soft * r) + 0.5, 0, 1)
        cy, cx = rng.integers(0, size, 2)
        at = np.ix_((np.arange(-k, k + 1) + cy) % size, (np.arange(-k, k + 1) + cx) % size)
        value[at] = np.where(c > 0.5, rng.uniform(-1, 1), value[at])
        cover[at] = np.maximum(cover[at], c)
    return cover, value


def scratches(size, seed, count, length, width=0.7, curve=0.15):
    rng = np.random.default_rng(seed)
    out = np.zeros((size, size), np.float32)
    for _ in range(count):
        n = int(rng.uniform(*length))
        a, bend = rng.uniform(0, 2 * np.pi), rng.uniform(-curve, curve) / max(n, 1)
        t = np.arange(0, n, 0.5)
        angle = a + bend * t
        x, y = rng.uniform(0, size) + np.cumsum(np.cos(angle)) * 0.5, rng.uniform(0, size) + np.cumsum(np.sin(angle)) * 0.5
        s = np.sin(np.pi * t / n) * rng.uniform(0.3, 1)
        for oy in (0, 1):
            for ox in (0, 1):
                iy, ix = np.floor(y).astype(int) + oy, np.floor(x).astype(int) + ox
                w = (1 - np.abs(y - iy)) * (1 - np.abs(x - ix))
                np.maximum.at(out, (iy % size, ix % size), (w * s).astype(np.float32))
    return blur(out, width) if width > 0.7 else out


def normal(height, strength):
    """height in pixels. y is up, as in OpenGL, Blender and Three.js."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 0.5 * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * 0.5 * strength
    n = np.stack([-dx, -dy, np.ones_like(height)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * 0.5 + 0.5


def save(name, *channels, quality=92, exact=False):
    """exact: PNG, for masks. JPEG blurs what differs between the channels.

    Rows go from the bottom up, as v does. Values are what is stored: sRGB for colours."""
    a = channels[0] if len(channels) == 1 else np.stack(channels, -1)
    if a.ndim == 2:
        a = np.repeat(a[..., None], 3, -1)
    h, w = a.shape[:2]
    image = bpy.data.images.new(name, w, h, alpha=a.shape[2] == 4)
    image.colorspace_settings.name = "Non-Color"
    pixels = np.ones((h, w, 4), np.float32)
    pixels[..., :a.shape[2]] = np.clip(a, 0, 1)
    image.pixels.foreach_set(pixels.ravel())
    os.makedirs(TEXTURES, exist_ok=True)
    path = os.path.join(TEXTURES, name + (".png" if exact else ".jpg"))
    image.filepath_raw, image.file_format = path, "PNG" if exact else "JPEG"
    image.save(quality=quality)
    bpy.data.images.remove(image)
    print("DONE", name, w, h, os.path.getsize(path) // 1024, "KB")


def grey(hex_colour):
    return np.array([int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)


def letters(words, height, over=4):
    """Letters as coverage 0 to 1, `height` pixels high for a capital. Rows go from the bottom up."""
    import bmesh
    from kit import text_mesh
    bm = text_mesh(words, height * over)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    pts = np.array([[v.co.x, v.co.y] for f in bm.faces for v in f.verts], np.float32).reshape(-1, 3, 2)
    bm.free()
    low = np.floor(pts.min((0, 1)) / over) * over - over
    size = (np.ceil((pts.max((0, 1)) - low) / over).astype(int) + 1) * over
    pts -= low
    out = np.zeros((size[1], size[0]), bool)
    for a, b, c in pts:
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int)
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
        x, y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
        e = [(q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]) for p, q in ((a, b), (b, c), (c, a))]
        out[y0:y1, x0:x1] |= (e[0] >= 0) & (e[1] >= 0) & (e[2] >= 0) | (e[0] <= 0) & (e[1] <= 0) & (e[2] <= 0)
    return out.reshape(size[1] // over, over, size[0] // over, over).mean((1, 3)).astype(np.float32)
