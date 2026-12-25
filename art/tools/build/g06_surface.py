"""G6, option B: the shape of the new car body. Only numpy, no Blender.

The body is one smooth function F(u, v, z): negative inside, zero on the metal. u runs back from the nose (0 to 4 m),
v is the distance from the middle, z is the height. A net of quads is then laid on F = 0, so that its lines follow the
arches, doors, windows and lamps. A net can be coarse or bent, but its points and normals always come from F, so
panels cannot wobble.
"""
import numpy as np

AXLES, WHEEL = (0.75, 3.25), 0.32
WAIST = 0.905  # height of the net line below the windows
SEEN, LIP = 0.346, 0.026  # the opening one sees, 26 mm larger than the tyre, and the pressed lip around it
ARCH = SEEN + LIP  # here the smooth panel ends and the lip begins
P = 3.0  # the curvature of a rounding starts at zero and grows, so reflections do not kink where it begins


# -- small tools ----------------------------------------------------------------------------------
def spline(points):
    """A natural cubic spline, straight outside its ends."""
    x, y = np.array(points, float).T
    n, h = len(x), np.diff(x)
    a, b = np.zeros((n, n)), np.zeros(n)
    a[0, 0] = a[-1, -1] = 1
    for i in range(1, n - 1):
        a[i, i - 1:i + 2] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
        b[i] = 6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1])
    m = np.linalg.solve(a, b)

    def f(t):
        t = np.asarray(t, float)
        k = np.clip(np.searchsorted(x, t) - 1, 0, n - 2)
        c = np.clip(t, x[0], x[-1])
        p, q = x[k + 1] - c, c - x[k]
        s = (m[k] * p ** 3 + m[k + 1] * q ** 3) / (6 * h[k]) + (y[k] / h[k] - m[k] * h[k] / 6) * p + (y[k + 1] / h[k] - m[k + 1] * h[k] / 6) * q
        ends = [(y[1] - y[0]) / h[0] - h[0] * m[1] / 6, (y[-1] - y[-2]) / h[-1] + h[-1] * m[-2] / 6]
        return s + np.minimum(t - x[0], 0) * ends[0] + np.maximum(t - x[-1], 0) * ends[1]
    return f


def step(t):
    """0 to 1 without a kink in the curvature."""
    t = np.clip(t, 0, 1)
    return t * t * t * (t * (6 * t - 15) + 10)


def ramp(t, soft):
    """0 below 0 and t above it, with a soft corner."""
    return soft * np.logaddexp(0, t / soft)


def smax(r, *fs):
    """Cuts shapes with each other and rounds the edge between them by about r."""
    m = np.maximum.reduce(fs)
    q = sum(np.maximum(f + r, 0) ** P for f in fs) ** (1 / P) - r
    return np.where(m > -r, q, m)


def smin(r, *fs):
    return -smax(r, *[-f for f in fs])


# -- the design -----------------------------------------------------------------------------------
top_line = spline([(-0.3, 0.575), (0.0, 0.668), (0.3, 0.752), (0.7, 0.842), (1.05, 0.900), (1.5, 0.930), (2.5, 0.943), (3.5, 0.958), (4.2, 0.962)])
roof_line = spline([(1.3, 1.318), (1.7, 1.356), (2.1, 1.383), (2.5, 1.394), (2.9, 1.390), (3.3, 1.368), (3.7, 1.325)])


def side_low(u, z):
    """Half the width of the lower body: widest at 0.60 m, sills turned in."""
    w = 0.862 - 0.024 * ((u - 2.00) / 2.0) ** 2
    return w - 0.20 * (z - 0.60) ** 2 - 0.20 * ramp(0.385 - z, 0.014)


def top(u, v):
    """Bonnet, and behind it the shelf on which the windows stand."""
    return top_line(u) - 0.060 * (v / 0.8) ** 2


def roof(u, v):
    return roof_line(u) - 0.040 * (v / 0.6) ** 2


def side_high(u, z):
    """Half the width between the windows, which lean in."""
    return 0.768 - 0.036 * ((u - 2.3) / 1.2) ** 2 - 0.33 * (z - 0.93) - 0.13 * (z - 0.93) ** 2


def side(u, z):
    """The whole side is one sheet: a shoulder below the windows leads from the lower body to the upper one. Towards the
    back the upper part comes out to meet the lower one, until the shoulder is gone at the corner."""
    low, away = side_low(u, z), step((u - 2.0) / 1.8)
    plain = side_low(u, 0.80 + 0 * z) - 0.42 * (z - 0.80) - 0.17 * (z - 0.80) ** 2
    high = side_high(u, z) + away * (plain - side_high(u, z))
    return low + (high - low) * step((z - 0.795) / 0.140)


def front(v, z):
    return 0.052 + 0.115 * (v / 0.8) ** 2.3 + 0.24 * (z - 0.50)


def rear(v, z):
    return 3.955 - 0.100 * (v / 0.8) ** 2.6 - 0.13 * (z - 0.50)


def screen(v, z):
    return 1.055 + 1.46 * (z - 0.915) + 0.135 * (v / 0.7) ** 2 + 0.12 * (z - 1.12) ** 2


def hatch(v, z):
    return 3.868 - 0.86 * (z - 0.95) - 0.35 * (z - 0.95) ** 2 - 0.100 * (v / 0.8) ** 2.6


def body(p):
    """Everything is cut from one block, so there is no seam on which a second shape stands. Only the bonnet and the
    windscreen meet in a hollow."""
    u, v, z = p[..., 0], np.abs(p[..., 1]), p[..., 2]
    back = smax(0.11, u - rear(v, z), (u - hatch(v, z)) * 0.73)
    walls = smax(0.21, (v - side(u, z)) * 0.96, front(v, z) - u, back)
    cover = smin(0.045, z - top(u, v), (screen(v, z) - u) * 0.565)
    return smax(0.078, smax(0.036, smax(0.066, walls, cover), 0.20 - z), z - roof(u, v))


SPLIT, LOW_LIP = 0.382, 0.262  # heights of the joints between black bar, painted lower part and black lower lip


def bumper(p, back=False):
    """A black bar that stands out, with a painted part and a thin black lip below it. Its furthest point is u = 0 in
    front and u = 4 behind."""
    u, v, z = p[..., 0], np.abs(p[..., 1]), p[..., 2]
    face = 0.003 * np.minimum(((z - 0.445) / 0.050) ** 2, 4) + 0.020 * step((SPLIT + 0.006 - z) / 0.012) + 0.20 * ramp(SPLIT - 0.02 - z, 0.012)
    face = face - 0.012 * step((LOW_LIP + 0.006 - z) / 0.012)
    sweep = 0.110 * (v / 0.8) ** 2.3
    end = (face + sweep - u) if not back else (u - (4.0 - face - sweep * 0.72))
    side = v - (side_low(u, 0.50 + 0 * z) + 0.004 - 0.4 * face)
    return smax(0.015, smax(0.20, side, end), z - 0.512, 0.212 - z)


def rear_bumper(p):
    return bumper(p, True)


# -- working with F ---------------------------------------------------------------------------------
def gradient(f, p, h=2e-4):
    return np.stack([(f(p + h * e) - f(p - h * e)) / (2 * h) for e in np.eye(3)], -1)


def project(f, p, level=0.0, times=12, quick=False):
    """Moves points straight onto the surface. quick: slopes from one side, for the way there."""
    p = np.array(p, float)
    for _ in range(times):
        here = f(p)
        g = np.stack([(f(p + 2e-4 * e) - here) / 2e-4 for e in np.eye(3)], -1) if quick else gradient(f, p)
        s = ((here - level) / np.maximum((g * g).sum(-1), 0.05))[..., None] * g
        size = np.linalg.norm(s, axis=-1, keepdims=True)
        p -= s * np.minimum(1, 0.04 / np.maximum(size, 1e-12))
    return p


def normals(f, p):
    g = gradient(f, p)
    return g / np.linalg.norm(g, axis=-1, keepdims=True)


def cast(f, start, direction, far=1.6):
    """Where rays from outside first meet the surface."""
    start, direction = np.broadcast_arrays(np.asarray(start, float), np.asarray(direction, float))
    at = lambda t: f(start + t[:, None] * direction)
    ts = np.linspace(0, far, 100)
    inside = np.stack([at(np.full(len(start), t)) for t in ts]) < 0
    first = np.argmax(inside, 0)
    if not inside.any(0).all():
        raise ValueError(f"{(~inside.any(0)).sum()} rays miss, the first from {start[~inside.any(0)][0]}")
    lo, hi = ts[np.maximum(first - 1, 0)], ts[first]
    for _ in range(30):
        mid = (lo + hi) / 2
        deep = at(mid) < 0
        lo, hi = np.where(deep, lo, mid), np.where(deep, mid, hi)
    return start + lo[:, None] * direction


def from_side(f, u, z):
    u, z = np.broadcast_arrays(np.asarray(u, float), np.asarray(z, float))
    return cast(f, np.stack([u, 0 * u + 1.2, z], -1), (0, -1, 0), 1.2)


def from_front(f, v, z):
    v, z = np.broadcast_arrays(np.asarray(v, float), np.asarray(z, float))
    return cast(f, np.stack([0 * v - 0.3, v, z], -1), (1, 0, 0), 2.6)


def from_back(f, v, z):
    v, z = np.broadcast_arrays(np.asarray(v, float), np.asarray(z, float))
    return cast(f, np.stack([0 * v + 4.3, v, z], -1), (-1, 0, 0), 2.0)


def from_above(f, u, v):
    u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
    return cast(f, np.stack([u, v, 0 * u + 1.6], -1), (0, 0, -1), 1.2)


def around(f, angle, z, back=False):
    """Points on a corner of the car, by their angle: 0 is the middle of the front (or back), 90 the side."""
    a, z = np.broadcast_arrays(np.radians(np.asarray(angle, float)), np.asarray(z, float))
    d = np.stack([(np.cos(a) if back else -np.cos(a)), np.sin(a), 0 * a], -1)
    o = np.stack([0 * a + (3.2 if back else 0.8), 0 * a, z], -1)
    return cast(f, o + 1.6 * d, -d, 1.6)


# -- lines ------------------------------------------------------------------------------------------
def even(line, n, power=1.0):
    """n + 1 points at equal distances on a line of many points."""
    line = np.asarray(line, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    t = np.linspace(0, 1, n + 1) ** power * s[-1]
    return np.stack([np.interp(t, s, line[:, k]) for k in range(line.shape[1])], -1)


def through(points, n=120):
    """A smooth line through a few points."""
    points = np.asarray(points, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))])
    t = np.linspace(0, s[-1], n)
    return np.stack([spline(list(zip(s, points[:, k])))(t) for k in range(points.shape[1])], -1)


def loop(sides, radii, n=14):
    """Four flat lines that meet at corners. Rounds the corners and returns four lines that each run from the
    middle of one rounding to the middle of the next. Corner k is the start of side k."""
    sides = [even(s, 200) for s in sides]

    def cut(line, r, end):
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
        s = s[-1] - s if end else s
        return line[s >= r]
    curves = []
    for k in range(4):
        before, after, r = sides[k - 1], sides[k], radii[k]
        if r == 0:
            curves.append((after[:1], after[:1]))
            continue
        a, b, c = cut(before, r, True)[-1], after[0], cut(after, r, False)[0]
        t = np.linspace(0, 1, 2 * n + 1)[:, None]
        # Between a circle and a corner, as pressed steel has it.
        q = (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * (a + 0.6 * (b - a)) + 3 * (1 - t) * t * t * (c + 0.6 * (b - c)) + t ** 3 * c
        curves.append((q[:n + 1], q[n:]))
    out = []
    for k in range(4):
        m = cut(sides[k], radii[k], False) if radii[k] else sides[k]
        end = radii[(k + 1) % 4]
        m = m[: len(m) - (len(sides[k]) - len(cut(sides[k], end, True)))] if end else m
        out.append(np.concatenate([curves[k][1], m, curves[(k + 1) % 4][0]]))
    return out


# -- nets -------------------------------------------------------------------------------------------
class Net:
    """A net of quads. Some points are fixed on lines, the others spread evenly over the surface."""

    def __init__(self, f, cols, rows):
        self.f, self.nc, self.nr = f, cols, rows
        self.p = np.zeros((cols + 1, rows + 1, 3))
        self.fixed = np.zeros((cols + 1, rows + 1), bool)
        self.label = np.full((cols, rows), "", dtype=object)
        self.mirror = []  # columns on the middle line of the car

    def set(self, path, line, power=1.0):
        """Puts a line on the net points between two corners of the net, a straight run of a row or a column."""
        (i0, j0), (i1, j1) = path
        n = max(abs(i1 - i0), abs(j1 - j0))
        ii = np.linspace(i0, i1, n + 1).round().astype(int)
        jj = np.linspace(j0, j1, n + 1).round().astype(int)
        self.p[ii, jj] = even(line, n, power)
        self.fixed[ii, jj] = True

    def paint(self, i, j, label):
        self.label[i[0]:i[1], j[0]:j[1]] = label

    def solve(self, rounds=30):
        nc, nr = self.nc, self.nr
        idx = np.arange((nc + 1) * (nr + 1)).reshape(nc + 1, nr + 1)
        on = self.label != ""
        cells = np.stack([idx[:-1, :-1][on], idx[1:, :-1][on], idx[1:, 1:][on], idx[:-1, 1:][on]], -1)
        e = np.concatenate([cells[:, [k, (k + 1) % 4]] for k in range(4)])
        e = np.unique(np.sort(e, 1), axis=0)
        a, b = np.concatenate([e[:, 0], e[:, 1]]), np.concatenate([e[:, 1], e[:, 0]])
        flip = np.zeros(len(a), bool)
        for col, inner in self.mirror:
            both = np.isin(a, idx[col]) & np.isin(b, idx[inner])
            a, b, flip = np.concatenate([a, a[both]]), np.concatenate([b, b[both]]), np.concatenate([flip, np.ones(both.sum(), bool)])
        x = self.p.reshape(-1, 3)
        fixed = self.fixed.ravel().copy()
        used = np.zeros(len(x), bool)
        used[cells.ravel()] = True
        free = used & ~fixed
        degree = np.maximum(np.bincount(a, minlength=len(x)), 1)[:, None]
        sign = np.where(flip, -1.0, 1.0)

        def total(q):
            w = q[b].copy()
            w[:, 1] *= sign
            return np.stack([np.bincount(a, w[:, k], len(x)) for k in range(3)], -1)
        # First without the surface: conjugate gradients for "every point is the mean of its neighbours".
        x[free] = x[used & fixed].mean(0)
        r = (total(x) - degree * x) * free[:, None]
        d, rr = r.copy(), (r * r).sum(0)
        for _ in range(900):
            q = (degree * d - total(d)) * free[:, None]
            alpha = rr / np.maximum((d * q).sum(0), 1e-30)
            x += alpha * d
            r -= alpha * q
            new = (r * r).sum(0)
            if new.max() < 1e-14:
                break
            d, rr = r + new / np.maximum(rr, 1e-30) * d, new
        x[free] = project(self.f, x[free], times=25)
        for _ in range(rounds):
            for _ in range(4):
                mean = total(x) / degree
                x[free] += 0.7 * (mean[free] - x[free])
            x[free] = project(self.f, x[free], times=2, quick=True)
        x[free] = project(self.f, x[free], times=10)
        for col, _ in self.mirror:
            x[idx[col], 1] = 0
        self.p = x.reshape(nc + 1, nr + 1, 3)
        return x, cells, self.label[on]


def patch(f, bottom, right, top_, left, label, rounds=30):
    """A net with four sides. bottom and top run the same way, left and right too."""
    n = Net(f, len(bottom) - 1, len(left) - 1)
    n.label[:] = label
    n.p[:, 0], n.p[:, -1], n.p[0, :], n.p[-1, :] = bottom, top_, left, right
    n.fixed[:, [0, -1]] = n.fixed[[0, -1], :] = True
    return n.solve(rounds)


def both_sides(points, cells, labels):
    """Adds the other half of the car and joins the two at the middle line."""
    used = np.unique(cells)
    new = np.full(len(points), -1)
    new[used] = np.arange(len(used))
    p, c = points[used], new[cells]
    middle = np.abs(p[:, 1]) < 1e-7
    other = np.where(middle, np.arange(len(p)), len(p) + np.cumsum(~middle) - 1)
    q = p[~middle] * (1, -1, 1)
    return np.concatenate([p, q]), np.concatenate([c, other[c][:, ::-1]]), np.concatenate([labels, np.where(labels == "flap", "side", labels)])


# -- the car ------------------------------------------------------------------------------------------
def side_net():
    """One net for everything from the grille over the side to the tailgate."""
    c = dict(zip("mid slot lamp wing arch_a arch_b door pillar_b arch_c arch_d tail hatch glass end".split(),
                 np.cumsum([0, 8, 2, 10, 6, 16, 5, 22, 10, 16, 6, 7, 2, 10])))
    r = dict(bottom=0, sill=2, bumper=8, arch=14, waist=25, win=26, win_top=35, door_top=37, ditch=39)
    slot0, slot1, tail0, tail1 = 12, 19, 12, 21  # rows of the grille and of the tail lamp
    pillar = c["door"] - 3
    quarter = c["arch_c"] + 11
    flap = (c["arch_c"] + 8, c["arch_c"] + 13), (16, 22)
    n = Net(body, c["end"], r["ditch"])
    n.mirror = [(0, 1), (c["end"], c["end"] - 1)]

    # Which panel is where
    n.paint((c["arch_b"], c["arch_c"]), (0, r["bumper"]), "side")
    n.paint((c["arch_b"], c["arch_c"]), (0, r["sill"]), "sill")
    n.paint((0, c["arch_a"]), (r["bumper"], r["arch"]), "wing")
    n.paint((c["arch_b"], c["arch_c"]), (r["bumper"], r["arch"]), "side")
    n.paint((c["arch_d"], c["end"]), (r["bumper"], r["arch"]), "side")
    n.paint((0, c["end"]), (r["arch"], r["waist"]), "side")
    n.paint((c["arch_b"], c["door"]), (r["sill"], r["arch"]), "wing")
    n.paint((0, c["door"]), (r["arch"], r["waist"]), "wing")
    n.paint((0, c["lamp"]), (r["bumper"], r["waist"]), "mask")
    n.paint((0, c["slot"]), (slot0, slot1), "slot")
    n.paint((c["lamp"], c["wing"]), (r["bumper"], r["waist"]), "lamp")
    n.paint((c["wing"] - 2, c["wing"]), (r["bumper"], r["waist"]), "lamp_amber")
    n.paint((pillar, c["end"]), (r["waist"], r["ditch"]), "side")
    n.paint((c["door"], c["pillar_b"]), (r["sill"], r["door_top"]), "door")
    n.paint((c["door"] + 2, c["pillar_b"] - 2), (r["win"], r["win_top"]), "door_glass")
    n.paint((c["pillar_b"] + 2, quarter), (r["win"], r["win_top"]), "quarter_glass")
    n.paint((c["hatch"], c["end"]), (r["bumper"], r["ditch"]), "tailgate")
    n.paint((c["glass"], c["end"]), (r["win"] + 1, r["win_top"] + 1), "hatch_glass")
    n.paint((c["tail"], c["hatch"]), (tail0, tail1), "tail_lamp")
    n.paint((c["tail"], c["hatch"]), (tail0, tail0 + 2), "tail_lamp_amber")
    n.paint(*flap, "flap")

    # Arches: circles around the axles
    def arch(axle, start, end):
        a = np.radians(np.linspace(start, end, 160))
        return from_side(body, axle - ARCH * np.cos(a), WHEEL + ARCH * np.sin(a))
    low = np.degrees(np.arcsin((0.235 - WHEEL) / ARCH))
    high = np.degrees(np.arcsin((0.505 - WHEEL) / ARCH))

    def along(line, path):
        """One line over several runs of the net."""
        counts = [max(abs(b[0] - a[0]), abs(b[1] - a[1])) for a, b in zip(path, path[1:])]
        pts, k = even(line, sum(counts)), 0
        for a, b, m in zip(path, path[1:], counts):
            n.set((a, b), pts[k:k + m + 1])
            k += m
    def pinned(line, path, us):
        """One line over several runs, which meet at the given u."""
        cuts = [0] + [int(np.argmin(np.abs(line[:, 0] - u))) for u in us] + [len(line) - 1]
        for a, b, i, j in zip(path, path[1:], cuts, cuts[1:]):
            n.set((a, b), line[i:j + 1])
    along(arch(AXLES[0], high, 180 - low), [(c["arch_a"], r["bumper"]), (c["arch_a"], r["arch"]), (c["arch_b"], r["arch"]), (c["arch_b"], 0)])
    along(arch(AXLES[1], low, 180 - high), [(c["arch_c"], 0), (c["arch_c"], r["arch"]), (c["arch_d"], r["arch"]), (c["arch_d"], r["bumper"])])
    ends = AXLES[0] + ARCH * np.cos(np.radians(low)), AXLES[1] - ARCH * np.cos(np.radians(low))
    n.set(((c["arch_b"], 0), (c["arch_c"], 0)), from_side(body, np.linspace(*ends, 200), 0.235))

    # The front: bumper, lamp, grille, bonnet
    def corner(point, z, back=False):
        return np.degrees(np.arctan2(point[1], (point[0] - 3.2) if back else (0.8 - point[0])))
    a_front = corner(n.p[c["arch_a"], r["bumper"]], 0.505)
    lamp_in = lambda z: corner(from_front(body, [0.375], [z])[0], z)
    slant = np.linspace(0, 1, 40)
    lamp_out = around(body, 50.5 + 3.0 * slant ** 1.5, 0.505 + 0.157 * slant)
    bonnet_z = 0.664
    for z, row in ((0.505, r["bumper"]), (bonnet_z, r["waist"])):
        n.set(((0, row), (c["lamp"], row)), around(body, np.linspace(0, lamp_in(z), 60), z))
        out = corner(lamp_out[0] if row == r["bumper"] else lamp_out[-1], z)
        zz = z if row == r["bumper"] else bonnet_z + (0.662 - bonnet_z) * slant
        n.set(((c["lamp"], row), (c["wing"], row)), around(body, lamp_in(z) + (out - lamp_in(z)) * slant, zz))
    n.set(((c["wing"], r["bumper"]), (c["arch_a"], r["bumper"])), around(body, np.linspace(corner(lamp_out[0], 0), a_front, 60), 0.505))
    n.set(((c["lamp"], r["bumper"]), (c["lamp"], r["waist"])), from_front(body, 0.375, np.linspace(0.505, bonnet_z, 40)))
    n.set(((c["wing"], r["bumper"]), (c["wing"], r["waist"])), lamp_out)
    line = np.linspace(0, 1, 60)[:, None]
    flat = lambda *q: even(np.array(q, float), 60)
    s = loop([flat((-0.33, 0.553), (0.33, 0.553)), flat((0.33, 0.553), (0.315, 0.622)), flat((0.315, 0.622), (-0.315, 0.622)), flat((-0.315, 0.622), (-0.33, 0.553))], [0.018] * 4)
    half = lambda q: q[q[:, 0] >= 0]
    on_front = lambda q: from_front(body, q[:, 0], q[:, 1])
    n.set(((0, slot0), (c["slot"], slot0)), on_front(np.concatenate([[(0, 0.553)], half(s[0])])))
    n.set(((c["slot"], slot0), (c["slot"], slot1)), on_front(s[1]))
    n.set(((c["slot"], slot1), (0, slot1)), on_front(np.concatenate([half(s[2]), [(0, 0.622)]])))

    # The gap beside the bonnet, then beside the black panel below the windscreen, up to the windscreen
    tip = n.p[c["wing"], r["waist"]]
    foot = from_front(body, [0.660], [0.925])[0]
    edge = project(body, through([tip, (0.245, 0.785, 0.712), (0.34, 0.752, 0.752), (0.50, 0.722, 0.790), (0.75, 0.706, 0.832), (1.02, 0.697, 0.872), (1.10, 0.688, 0.885), foot], 260))
    n.set(((c["wing"], r["waist"]), (pillar, r["waist"])), edge)

    # Windscreen pillar and door. The door is drawn in the side view (u, z).
    ws_v = lambda z: 0.660 - 0.285 * (z - 0.925)
    z = np.linspace(0.925, 1.292, 80)
    post = from_front(body, ws_v(z), z)
    n.set(((pillar, r["waist"]), (pillar, r["ditch"])), post)
    ws_u = lambda t: np.interp(t, post[:, 2], post[:, 0])
    roof_at = lambda u: roof(u, 0.56 + 0 * u)
    door_z, glass_z = (lambda u: roof_at(u) - 0.048), (lambda u: roof_at(u) - 0.080)

    def meet(line_u, line_z):
        """Height at which a slanted line meets a top edge."""
        t = np.linspace(1.15, 1.34, 400)
        return t[np.argmin(np.abs(t - line_z(line_u(t))))]
    df = lambda t: ws_u(t) + 0.088
    t1 = meet(df, door_z)
    front_line = np.concatenate([[(1.232, 0.300), (1.232, 0.80)], np.stack([df(np.linspace(0.955, t1, 60)), np.linspace(0.955, t1, 60)], -1)])
    bend = through([(1.232, 0.80), (1.238, 0.862), (df(0.93) - 0.012, 0.925), (df(0.975), 0.975)], 60)
    front_line = np.concatenate([[(1.232, 0.300)], bend, np.stack([df(np.linspace(0.98, t1, 60)), np.linspace(0.98, t1, 60)], -1)])
    back_u = lambda t: 2.440 - 0.05 * np.maximum(t - 0.90, 0)
    top_u = np.linspace(df(t1), back_u(1.31), 80)
    back_line = np.stack([back_u(np.linspace(0.300, door_z(back_u(1.31)), 80)), np.linspace(0.300, door_z(back_u(1.31)), 80)], -1)
    s = loop([flat((1.232, 0.300), (2.440, 0.300)), back_line, np.stack([top_u, door_z(top_u)], -1)[::-1], front_line[::-1]], [0.035, 0.035, 0.030, 0.045])
    on_side = lambda q: from_side(body, q[:, 0], q[:, 1])
    split = lambda q, at: (q[q[:, 1] <= at], q[q[:, 1] >= at])
    n.set(((c["door"], r["sill"]), (c["pillar_b"], r["sill"])), on_side(s[0]))
    lo, hi = split(s[1], WAIST)
    n.set(((c["pillar_b"], r["sill"]), (c["pillar_b"], r["waist"])), on_side(lo))
    n.set(((c["pillar_b"], r["waist"]), (c["pillar_b"], r["door_top"])), on_side(np.concatenate([lo[-1:], hi])))
    n.set(((c["pillar_b"], r["door_top"]), (c["door"], r["door_top"])), on_side(s[2]))
    lo, hi = split(s[3][::-1], WAIST)
    n.set(((c["door"], r["sill"]), (c["door"], r["waist"])), on_side(lo))
    n.set(((c["door"], r["waist"]), (c["door"], r["door_top"])), on_side(np.concatenate([lo[-1:], hi])))

    # Side windows
    ring = lambda i0, i1, j0, j1: (((i0, j0), (i1, j0)), ((i1, j0), (i1, j1)), ((i1, j1), (i0, j1)), ((i0, j1), (i0, j0)))
    wf = lambda t: ws_u(t) + 0.150
    t2 = meet(wf, glass_z)
    zs = np.linspace(0.932, t2, 60)
    bu = lambda t: 2.372 - 0.05 * (t - 0.93)
    zb = np.linspace(0.937, glass_z(2.36), 60)
    tu = np.linspace(wf(t2), bu(zb[-1]), 60)
    i0, i1 = c["door"] + 2, c["pillar_b"] - 2
    s = loop([flat((wf(0.932), 0.932), (2.372, 0.937)), np.stack([bu(zb), zb], -1), np.stack([tu, glass_z(tu)], -1)[::-1], np.stack([wf(zs), zs], -1)[::-1]], [0.030, 0.028, 0.028, 0.040])
    for (a, b), q in zip(ring(i0, i1, r["win"], r["win_top"]), s):
        n.set((a, b), on_side(q))
    qu = np.linspace(2.492, 3.235, 60)
    rz = np.linspace(0.946, glass_z(3.235), 60)
    ru = 3.470 - 0.235 * ((rz - rz[0]) / (rz[-1] - rz[0])) ** 1.12
    i0, i1 = c["pillar_b"] + 2, quarter
    zf = np.linspace(0.938, glass_z(2.492), 60)
    s = loop([flat((2.512, 0.938), (3.470, 0.946)), np.stack([ru, rz], -1), np.stack([qu, glass_z(qu)], -1)[::-1], np.stack([2.512 - 0.05 * (zf - 0.93), zf], -1)[::-1]], [0.028, 0.055, 0.050, 0.028])
    for (a, b), q in zip(ring(i0, i1, r["win"], r["win_top"]), s):
        n.set((a, b), on_side(q))

    # Fuel flap. Only the right side has one, see both_sides.
    s = loop([flat((3.230, 0.728), (3.372, 0.728)), flat((3.372, 0.728), (3.372, 0.850)), flat((3.372, 0.850), (3.230, 0.850)), flat((3.230, 0.850), (3.230, 0.728))], [0.026] * 4)
    for (a, b), q in zip(ring(*flap[0], *flap[1]), s):
        n.set((a, b), on_side(q))

    # The gutter beside the roof, and the gap around the tailgate
    hatch_v = spline([(0.505, 0.600), (0.70, 0.602), (0.85, 0.618), (0.93, 0.638), (0.99, 0.642), (1.10, 0.614), (1.29, 0.528)])
    zz = np.linspace(0.505, 1.292, 200)
    gap = from_back(body, hatch_v(zz), zz)
    a_tail = corner(gap[0], 0, True)
    n.set(((c["hatch"], tail1), (c["hatch"], r["waist"])), gap[(gap[:, 2] >= 0.845) & (gap[:, 2] <= WAIST + 0.022)])
    n.set(((c["hatch"], r["waist"]), (c["hatch"], r["ditch"])), gap[gap[:, 2] >= WAIST + 0.020])
    n.set(((c["hatch"], r["bumper"]), (c["hatch"], tail0)), gap[gap[:, 2] <= 0.641])
    n.set(((c["hatch"], tail0), (c["hatch"], tail1)), gap[(gap[:, 2] >= 0.638) & (gap[:, 2] <= 0.848)])
    head = post[-1]
    gutter = project(body, through([head, head + (0.09, 0.006, 0.030), (2.05, 0.567, 1.345), (2.6, 0.568, 1.358), (3.1, 0.560, 1.342), gap[-1] + (-0.10, 0.012, 0.022), gap[-1]], 260))
    pinned(gutter, [(pillar, r["ditch"]), (c["pillar_b"], r["ditch"]), (quarter, r["ditch"]), (c["hatch"], r["ditch"])], [2.415, 3.215])
    v = np.linspace(gap[-1][1], 0, 80)
    lid = through([gap[-1], gap[-1] + (-0.020, -0.045, 0.020), (3.475, 0.30, 1.345), (3.492, 0.0, 1.352)], 120)
    lid = project(body, lid)
    lid[-1, 1] = 0
    n.set(((c["hatch"], r["ditch"]), (c["end"], r["ditch"])), lid)

    # The back: bumper, tail lamps, rear window
    a_back = corner(n.p[c["arch_d"], r["bumper"]], 0, True)
    lamp_edge = lambda t: 56.5 + 0.0 * t
    n.set(((c["arch_d"], r["bumper"]), (c["hatch"], r["bumper"])), around(body, np.linspace(a_back, a_tail, 90), 0.505, True))
    n.set(((c["hatch"], r["bumper"]), (c["end"], r["bumper"])), around(body, np.linspace(a_tail, 0, 90), 0.505, True))
    for row, h in ((tail0, 0.640), (tail1, 0.846)):
        q = around(body, np.linspace(lamp_edge(h), corner(n.p[c["hatch"], row], 0, True), 60), np.linspace(h, n.p[c["hatch"], row][2], 60), True)
        n.set(((c["tail"], row), (c["hatch"], row)), q)
    h = np.linspace(0.640, 0.846, 40)
    n.set(((c["tail"], tail0), (c["tail"], tail1)), around(body, lamp_edge(h), h, True))
    low_z, top_z = (lambda v: 0.985 + 0.012 * (v / 0.58) ** 2), (lambda v: 1.300 - 0.022 * (v / 0.5) ** 2)
    v0, v1 = 0.585, 0.482
    vv = np.linspace(-1, 1, 160)
    s = loop([np.stack([-v0 * vv, low_z(v0 * vv)], -1), flat((-v0, low_z(v0)), (-v1, top_z(v1))), np.stack([v1 * vv, top_z(v1 * vv)], -1), flat((v1, top_z(v1)), (v0, low_z(v0)))], [0.045] * 4)
    on_back = lambda q: from_back(body, q[:, 0], q[:, 1])
    a, b = r["win"] + 1, r["win_top"] + 1
    lower = np.concatenate([half(s[0]), [(0, low_z(0))]])
    upper = np.concatenate([[(0, top_z(0))], half(s[2])])
    n.set(((c["glass"], a), (c["end"], a)), on_back(lower))
    n.set(((c["end"], b), (c["glass"], b)), on_back(upper))
    n.set(((c["glass"], b), (c["glass"], a)), on_back(s[3]))

    # A level line below the windows
    door_foot, back_foot = n.p[c["door"], r["waist"]], n.p[c["pillar_b"], r["waist"]]
    n.set(((pillar, r["waist"]), (c["door"], r["waist"])), project(body, np.linspace(foot, door_foot, 40)))
    u = np.linspace(door_foot[0], back_foot[0], 60)
    waist = lambda u: from_side(body, u, WAIST + 0 * u)
    n.set(((c["door"], r["waist"]), (c["pillar_b"], r["waist"])), np.concatenate([[door_foot], waist(u[4:-4]), [back_foot]]))
    u = np.linspace(back_foot[0], 3.62, 60)
    end = n.p[c["hatch"], r["waist"]]
    turn = project(body, through([waist(u[-9:-8])[0], waist(u[-1:])[0], end + (-0.045, 0.050, -0.006), end], 60))
    pinned(np.concatenate([[back_foot], waist(u[4:-9]), turn]), [(c["pillar_b"], r["waist"]), (quarter, r["waist"]), (c["hatch"], r["waist"])], [3.462])
    lines = {"bonnet_front": n.p[:c["wing"] + 1, r["waist"]].copy(), "bonnet_side": edge, "post": post, "gutter": gutter, "lid": lid, "foot": foot}
    return n, lines, c, r


def full_width(half_line):
    """A line from the middle to the right becomes one from left to right."""
    q = np.asarray(half_line)
    return np.concatenate([q[::-1] * (1, -1, 1), q[1:]])


def body_jobs():
    """All panels of the body, as jobs for `run`."""
    n, k, c, r = side_net()
    jobs = [("net", n)]
    mid = lambda q: np.concatenate([[q[0] * (1, 0, 1)], q[1:]]) if abs(q[0][1]) < 1e-3 else q

    # Bonnet: front edge, the two sides, and a curved back edge in front of the windscreen
    v_side = 0.697
    cut = np.argmin(np.abs(k["bonnet_side"][:, 0] - 1.03))
    side = even(k["bonnet_side"][:cut + 1], 20)
    corner = side[-1]
    v = np.linspace(0, corner[1], 80)
    back = from_above(body, corner[0] - 0.075 * (1 - (v / corner[1]) ** 2), v)
    front_line = full_width(even(mid(k["bonnet_front"]), 14))
    jobs.append((body, front_line, side, full_width(even(back, 14)), side * (1, -1, 1), "bonnet"))

    # Windscreen and the black panel below it
    foot = k["post"][0]
    v = np.linspace(0, foot[1], 80)
    ws_low = from_front(body, v, 0.932 - 0.007 * (v / foot[1]) ** 2)
    ws_low[-1] = foot
    head = k["post"][-1]
    v = np.linspace(0, head[1], 80)
    ws_top = from_front(body, v, 1.322 + (head[2] - 1.322) * (v / head[1]) ** 2)
    ws_top[-1] = head
    post = even(k["post"], 10)
    jobs.append((body, full_width(even(ws_low, 10)), post, full_width(even(ws_top, 10)), post * (1, -1, 1), "windscreen"))
    link = even(k["bonnet_side"][cut:], 3)
    link[0], link[-1] = corner, foot
    jobs.append((body, full_width(even(back, 10)), link, full_width(even(ws_low, 10)), link * (1, -1, 1), "cowl"))

    # Roof
    gutter = even(k["gutter"], 24)
    jobs.append((body, full_width(even(ws_top, 10)), gutter, full_width(even(mid(k["lid"][::-1]), 10)), gutter * (1, -1, 1), "roof"))
    return jobs


def bumper_skin(back=False):
    f = rear_bumper if back else bumper
    a_end, way = (AXLES[1], 1) if back else (AXLES[0], -1)
    low, high, edge, hide = 0.212, 0.512, 0.018, 0.040
    # Heights of the rows: lower lip, intake, joint, bar with its middle at the furthest point
    z = np.array([low + edge, 0.246, LOW_LIP, 0.276, 0.297, 0.318, 0.340, 0.362, SPLIT, 0.398, 0.421, 0.445, 0.470, high - edge])
    cols, face = 24, len(z) - 1
    joints = 4 + int(np.argmin(np.abs(z - LOW_LIP))), 4 + int(np.argmin(np.abs(z - SPLIT)))
    ends = from_side(f, a_end + way * np.sqrt((SEEN + 0.001) ** 2 - (z - WHEEL) ** 2), z)
    n = Net(f, cols, face + 8)
    n.label[:] = "bumper_rear" if back else "bumper_front"
    n.paint((0, cols), joints, "bumper_painted")
    n.mirror = [(0, 1)]
    angle = lambda q: np.degrees(np.arctan2(q[1], (q[0] - 3.2) if back else (0.8 - q[0])))
    dense = np.linspace(0, 1, 90)
    for row, k, up in ((4, 0, -1), (face + 4, face, 1)):
        # The edges of the bar are fixed: a row where the face ends, two on the rounding, two on the flat part.
        line = around(f, dense * angle(ends[k]), z[k], back)
        line[-1] = ends[k]
        base = even(line, cols)
        flat = normals(f, base) * (1, 1, 0)
        flat[0, 1] = 0
        flat /= np.linalg.norm(flat, axis=1, keepdims=True)
        n.p[:, row], n.fixed[:, row] = base, True
        for m, (turn, away) in enumerate(((35, 0), (68, 0), (90, 0.010), (90, hide))):
            t = np.radians(turn)
            q = base - flat * edge + (flat * np.cos(t) + np.array([0, 0, up]) * np.sin(t)) * edge - flat * away
            n.p[:, row + up * (m + 1)], n.fixed[:, row + up * (m + 1)] = project(f, q), True
    n.p[cols, 4:face + 5], n.fixed[cols, 4:face + 5] = ends, True
    for row in range(5, face + 4):  # every row keeps its height, so joints are level and no net line crosses a step
        k = row - 4
        line = around(f, dense * angle(ends[k]), z[k], back)
        line[-1] = ends[k]
        n.p[:, row], n.fixed[:, row] = even(line, cols), True
    if not back:  # air intake
        n.paint((0, 11), (7, 10), "intake")
    return n


# -- panel edges ----------------------------------------------------------------------------------------
def border(cells):
    """The outer edge of a set of quads, as (corner, next corner) with the panel on the left."""
    e = np.concatenate([cells[:, [k, (k + 1) % 4]] for k in range(4)])
    there = {(a, b) for a, b in e.tolist()}
    return [(a, b) for a, b in e.tolist() if (b, a) not in there]


# Half the gap, depth of the turned edge, and whether a dark strip closes the gap
EDGES = {"gap": (0.0020, 0.014, True), "gutter": (0.0045, 0.006, True), "glass": (0.0, 0.012, False), "free": (0.0, 0.026, False), "lens": (0.0012, 0.012, True)}


def panel(f, points, cells, kind_of, radius=0.002, level=0.0, nudge=0.0):
    """One panel with a rounded edge that turns in. kind_of(border points) names the edge of each, see EDGES.
    Returns points, normals, quads and a kind per quad (0 panel, 1 dark strip)."""
    used = np.unique(cells)
    new = np.full(len(points), -1)
    new[used] = np.arange(len(used))
    p, c = points[used].copy(), new[cells]
    n = normals(f, p)
    # all quads must look outwards
    d = np.cross(p[c[:, 2]] - p[c[:, 0]], p[c[:, 3]] - p[c[:, 1]])
    c = np.where((d * n[c[:, 0]]).sum(1)[:, None] < 0, c[:, ::-1], c)
    edge = border(c)
    after = dict(edge)
    before = {b: a for a, b in edge}
    assert len(after) == len(edge), "a panel touches itself at one point"
    ids = np.array(list(after))
    nxt, prv = np.array([after[i] for i in ids]), np.array([before[i] for i in ids])
    o, no = p[ids], n[ids]
    unit = lambda q: q / np.maximum(np.linalg.norm(q, axis=-1, keepdims=True), 1e-12)
    m1, m2 = unit(np.cross(no, o - p[prv])), unit(np.cross(no, p[nxt] - o))
    inward = (m1 + m2) / np.maximum(1 + (m1 * m2).sum(1), 0.35)[:, None]
    # Around a wheel the edge does not turn in: a pressed lip follows, see below.
    axle = np.where(o[:, :1] < 2, AXLES[0], AXLES[1])[:, 0]
    arch = (np.abs(np.hypot(o[:, 0] - axle, o[:, 2] - WHEEL) - ARCH) < 0.002) & (f is body)
    place = {i: k for k, i in enumerate(ids)}
    follow, lead = np.array([place[i] for i in nxt]), np.array([place[i] for i in prv])
    lip = arch & arch[follow]  # the edge from here to the next point
    into = lip[lead]
    inward = np.where(lip[:, None], np.where(into[:, None], 0 * m1, m1), np.where(into[:, None], m2, inward))
    g, turn, floor = (np.array(k) for k in zip(*[EDGES[k] for k in kind_of(used[ids], o)]))
    g, turn = g[:, None], turn[:, None] + nudge
    p[ids] = o + inward * (g + radius)
    p = project(f, p, times=4)
    n = normals(f, p)
    p = p + level * n
    base, bn = o + level * no, no
    side = unit(inward)
    rows = [(p[ids], n[ids])]
    rows.append((base + inward * g - bn * radius, -side))
    rows.append((base + inward * g - bn * turn, -side))
    kinds = [0, 0]
    if floor.any():
        rows.append((base + inward * g - bn * (turn - 0.0002), bn))
        rows.append((base - inward * (g + 0.0006) - bn * (turn - 0.0002), bn))
        kinds += [None, 1]
    P_, N_, Q_, K_ = [p], [n], [c], [np.zeros(len(c), int)]
    index = [ids]
    count = len(p)
    for q, m in rows[1:]:
        P_.append(q)
        N_.append(m)
        index.append(np.arange(count, count + len(ids)))
        count += len(ids)
    for k, kind in enumerate(kinds):
        if kind is None:
            continue
        a, b = index[k], index[k + 1]
        closed = floor & floor[follow]
        here = (closed if kind else np.ones(len(ids), bool)) & ~lip
        Q_.append(np.stack([a[follow], a, b, b[follow]], -1)[here])
        # The walls of a gap are out of the light, and dust makes them dark. At the arches they stay painted.
        K_.append(np.where(closed[here], 1, 0) if k == 1 else np.full(here.sum(), kind))
    if lip.any():
        # (distance towards the axle, height above the panel, lean of the normal in degrees)
        start, up = p[ids], n[ids]
        to = np.stack([axle, start[:, 1], np.full(len(ids), WHEEL)], -1) - start
        to = unit(to - (to * up).sum(1)[:, None] * up)
        before_ = ids
        for d, h, lean in ((0.008, 0.0022, 24), (0.017, 0.0058, 9), (0.0235, 0.0054, -30), (LIP, 0.0028, -80), (LIP, -0.022, -90)):
            t = np.radians(lean)
            P_.append(start + to * d + up * h)
            N_.append(up * np.cos(t) - to * np.sin(t))
            now = np.arange(count, count + len(ids))
            count += len(ids)
            Q_.append(np.stack([before_[follow], before_, now, now[follow]], -1)[lip])
            K_.append(np.zeros(lip.sum(), int))
            before_ = now
    return np.concatenate(P_), np.concatenate(N_), np.concatenate(Q_), np.concatenate(K_)


def strip(f, points, cells, profile):
    """A rubber profile along the edge of a window. profile: (distance inwards, height) from the outside in."""
    used = np.unique(cells)
    new = np.full(len(points), -1)
    new[used] = np.arange(len(used))
    p, c = points[used], new[cells]
    n = normals(f, p)
    d = np.cross(p[c[:, 2]] - p[c[:, 0]], p[c[:, 3]] - p[c[:, 1]])
    c = np.where((d * n[c[:, 0]]).sum(1)[:, None] < 0, c[:, ::-1], c)
    after = dict(border(c))
    ids = [next(iter(after))]
    while after[ids[-1]] != ids[0]:
        ids.append(after[ids[-1]])
    ids = np.array(ids)
    o, no = p[ids], n[ids]
    unit = lambda q: q / np.maximum(np.linalg.norm(q, axis=-1, keepdims=True), 1e-12)
    m1, m2 = unit(np.cross(no, o - np.roll(o, 1, 0))), unit(np.cross(no, np.roll(o, -1, 0) - o))
    inward = (m1 + m2) / np.maximum(1 + (m1 * m2).sum(1), 0.35)[:, None]
    rows = [o + inward * a + no * h for a, h in profile]
    k = len(ids)
    a = np.arange(k)
    quads = [np.stack([r * k + (a + 1) % k, r * k + a, (r + 1) * k + a, (r + 1) * k + (a + 1) % k], -1) for r in range(len(rows) - 1)]
    return np.concatenate(rows), np.concatenate(quads)


def run(job):
    """Points, quads and the name of the panel of each quad."""
    if job[0] == "net":
        return both_sides(*job[1].solve())
    if job[0] == "bumper":
        return both_sides(*bumper_skin(job[1]).solve())
    return patch(*job)


def make(path):
    """Solves all nets, several at a time, and keeps them in a file for Blender."""
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(4) as pool:
        bars = [pool.submit(run, ("bumper", back)) for back in (False, True)]
        parts = [f.result() for f in [pool.submit(run, job) for job in body_jobs()] + bars]
    np.savez_compressed(path, **{f"{name}{i}": a.astype(str) if name == "l" else a for i, part in enumerate(parts) for name, a in zip("pcl", part)})
    return parts


def load(path):
    d = np.load(path)
    return [(d[f"p{i}"], d[f"c{i}"], d[f"l{i}"]) for i in range(len(d.files) // 3)]


if __name__ == "__main__":
    import sys
    for pts, cells, labels in make(sys.argv[1]):
        f = {"bumper_front": bumper, "intake": bumper, "bumper_painted": bumper, "bumper_rear": rear_bumper}.get(str(labels[0]), body)
        q = pts[cells]
        n = normals(f, q.mean(1))
        turn = lambda k: (np.cross(q[:, (k + 1) % 4] - q[:, k], q[:, k - 1] - q[:, k]) * n).sum(1)
        t = np.stack([turn(k) for k in range(4)], 1)
        t = t * np.sign(np.median(t, 1))[:, None]
        bad = (t < -1e-7).any(1)
        print(sorted(set(labels.tolist())), len(cells), "quads, off by", f"{np.abs(f(pts)).max():.5f}", "u %.3f to %.3f, v to %.3f, z %.3f to %.3f" % (pts[:, 0].min(), pts[:, 0].max(), pts[:, 1].max(), pts[:, 2].min(), pts[:, 2].max()),
              "| folded:", int(bad.sum()), [(labels[i], *q[i].mean(0).round(2).tolist()) for i in np.flatnonzero(bad)[:6]])
