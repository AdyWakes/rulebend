"""G6 and G7: turns the nets of g06_surface.py into the panels, glass, lamps and trim of a car.

Everything goes into the collection CAR_B_NEW. The nose is at x = 0 and the car faces +x.
"""
import math

import bmesh
import bpy
import g06_surface as g
import g07_charts as charts
import numpy as np
from kit import Build, text_mesh
from mathutils import Matrix, Vector

HOME = "CAR_B_NEW"
FLIP = np.array([-1.0, -1.0, 1.0])  # (u, v, z) to (x, y, z)
PAINTED = ("wing", "door", "side", "tailgate", "bonnet", "roof", "mask", "flap", "bumper_painted")
GLASS = ("door_glass", "quarter_glass", "hatch_glass", "windscreen")


class Shell:
    """Collects quads with exact normals and makes one object of them."""

    def __init__(self, name):
        self.name, self.p, self.n, self.q, self.m, self.uv, self.count, self.mats = name, [], [], [], [], [], 0, []

    def slot(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def add(self, p, q, mats, n=None, which=None, chart=None, uv=None):
        """which: for each quad a number in the list mats. chart: where the part lies on the texture of the car."""
        p, q = np.asarray(p, float), np.asarray(q)
        if n is None:
            n = np.zeros_like(p)
            d = np.cross(p[q[:, 2]] - p[q[:, 0]], p[q[:, 3]] - p[q[:, 1]])
            for k in range(4):
                np.add.at(n, q[:, k], d)
            n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
        slots = np.array([self.slot(m) for m in (mats if isinstance(mats, list) else [mats])])
        self.p.append(p)
        self.n.append(n)
        self.q.append(q + self.count)
        self.m.append(slots[np.zeros(len(q), int) if which is None else which])
        self.count += len(p)
        self.uv.append(charts.uv(chart, p * FLIP) if chart else np.full((len(p), 2), np.nan) if uv is None else np.asarray(uv, float))

    def done(self):
        p, n = np.concatenate(self.p) * FLIP, np.concatenate(self.n) * FLIP
        q, m = np.concatenate(self.q), np.concatenate(self.m)
        used = np.unique(q)
        new = np.zeros(len(p), int)
        new[used] = np.arange(len(used))
        p, n, q, given = p[used], n[used], new[q], np.concatenate(self.uv)[used]
        away = (np.cross(p[q[:, 2]] - p[q[:, 0]], p[q[:, 3]] - p[q[:, 1]]) * n[q].mean(1)).sum(1) < 0
        q[away] = q[away][:, ::-1]  # a few very small quads at bumper corners
        corner = np.ones(q.shape, bool)  # a triangle is a quad that names one point twice, next to each other
        corner[:, 1:] = q[:, 1:] != q[:, :-1]
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(p.tolist(), [], [f[k].tolist() for f, k in zip(q, corner)])
        for mat in self.mats:
            mesh.materials.append(mat)
        mesh.polygons.foreach_set("material_index", m)
        mesh.polygons.foreach_set("use_smooth", np.ones(len(q), bool))
        uv = mesh.uv_layers.new(name="UVMap")  # without a chart 1 m is 1 tile, from the side or from above
        a = np.abs(n[q].mean(1))
        c = p[q.ravel()]
        flat = np.repeat(a.argmax(1), 4)
        plain = np.where((flat == 1)[:, None], c[:, [0, 2]], np.where((flat == 2)[:, None], c[:, [0, 1]], c[:, [1, 2]]))
        uv.data.foreach_set("uv", np.where(np.isnan(given[q.ravel()]), plain, given[q.ravel()])[corner.ravel()].ravel())
        mesh.update()
        mesh.normals_split_custom_set_from_vertices(n.tolist())
        return put(self.name, mesh)


def put(name, mesh):
    obj = bpy.data.objects.get(name)
    if obj is None:
        obj = bpy.data.objects.new(name, mesh)
        bpy.data.collections[HOME].objects.link(obj)
    else:
        old, obj.data = obj.data, mesh
        bpy.data.meshes.remove(old)
    mesh.name = name
    return obj


def blob(size, power=2.6, cuts=6):
    """A rounded block of quads only: a cube whose points are pushed to |x|^p + |y|^p + |z|^p = 1."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2)
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=cuts, use_grid_fill=True)
    for v in bm.verts:
        c = [math.tan(k * math.pi / 4) for k in v.co]
        r = sum(abs(k) ** power for k in c) ** (1 / power)
        v.co = [k / r * s / 2 for k, s in zip(c, size)]
    return bm


def edge_kinds(part, parts):
    """For border points of a panel: what lies beyond them."""
    points, cells, labels = parts[part]
    nets = [(p[np.unique(c[l == name])], name) for k, (p, c, l) in enumerate(parts) if k != part for name in sorted(set(l.tolist()))]
    pairs = {}
    for cell, label in zip(cells.tolist(), labels.tolist()):
        for k in range(4):
            pairs.setdefault(tuple(sorted((cell[k], cell[(k + 1) % 4]))), []).append(label)
    at = {}
    for (a, b), names in pairs.items():
        for i in (a, b):
            at.setdefault(i, []).append(names)

    def kind(me, ids, where):
        out = []
        for i, w in zip(ids.tolist(), where):
            others = {o for names in at[i] for o in names if o not in me}
            alone = any(len(names) == 1 for names in at[i] if names[0] in me)
            if others - set(GLASS) - {"slot", "intake"}:
                out.append("lens" if any("lamp" in m for m in me) else "gap")
            elif others & set(GLASS):
                out.append("glass")
            elif alone:
                d, name = min((np.linalg.norm(q - w, axis=1).min(), name) for q, name in nets)
                if d > 0.026 or "bumper" in name or "bumper" in str(me) or name == "intake":
                    out.append("free")
                elif name == "windscreen":
                    out.append("glass")
                elif {name, me[0]} == {"side", "roof"}:
                    out.append("gutter")
                else:
                    out.append("lens" if "lamp" in me[0] else "gap")
            else:
                out.append("free")
        return out
    return kind


def body(parts, m):
    shell, glass, trim, lamps = Shell("car_b_body"), Shell("car_b_glass"), Shell("car_b_trim"), Shell("car_b_lamps")
    order = 0
    for k, (points, cells, labels) in enumerate(parts):
        f = g.bumper if "bumper_front" in labels else g.rear_bumper if "bumper_rear" in labels else g.body
        kinds = edge_kinds(k, parts)
        for name in sorted(set(labels.tolist())):
            pick = cells[labels == name]
            order += 1
            if name in PAINTED or name in ("sill", "cowl", "bumper_front", "bumper_rear"):
                mat = m["paint"] if name in PAINTED else m["plastic"] if name == "cowl" else m["bumper"]
                target = shell if name in PAINTED or name == "sill" else trim
                for piece in islands(pick):
                    p, n, q, w = g.panel(f, points, piece, lambda ids, o: kinds([name], ids, o), radius=0.0008 if "bumper" in name else 0.002, nudge=0.0003 * (order % 5))
                    chart, uv = None if name == "cowl" else charts.of_panel(name, "bumper_rear" in labels), None
                    if name == "sill":  # it reaches up a little at the corners of the door, but stays on the black part
                        chart, uv = None, charts.uv("side", np.stack([-p[:, 0], -p[:, 1], np.minimum(p[:, 2], 0.297)], -1))
                    target.add(p, q, [mat, m["seal"]], n, w, chart=chart, uv=uv)
            elif name in GLASS:
                for piece in islands(pick):
                    used = np.unique(piece)
                    p = points.copy()
                    normal = np.zeros_like(p)
                    normal[used] = g.normals(f, p[used])
                    glass.add(p - 0.003 * normal, facing(p, piece, normal), m["glass"], normal)
                    band = 0.034 if name in ("windscreen", "hatch_glass") else 0.0165
                    rubber = [(0.0003, -0.009), (0.0003, 0.0002), (0.0020, 0.0020), (0.0060, 0.0024), (0.0105, 0.0012), (0.0125, -0.0024), (band, -0.0026)]
                    p, q = g.strip(f, points, piece, rubber)
                    trim.add(p, q, m["seal"])
            elif name in ("lamp", "tail_lamp"):
                both = np.isin(labels, (name, name + "_amber"))
                cells2, amber = cells[both], (labels[both] != name)
                for piece, sub in islands(cells2, amber):
                    p, n, q, w = g.panel(f, points, piece, lambda ids, o: kinds([name, name + "_amber"], ids, o), level=-0.0005)
                    w = np.where(w == 1, 2, 0)
                    w[: len(piece)] = sub.astype(int)
                    lens = [m["clear"], m["amber_clear"], m["seal"]] if name == "lamp" else [m["red"], m["amber"], m["seal"]]
                    lamps.add(p, q, lens, n, w)
                    if name == "lamp":  # the housing behind the clear cover
                        rows = [(0.0014, -0.011), (0.006, -0.050)]
                        p, q = g.strip(f, points, piece, rows)
                        lamps.add(p, q, m["housing_dark"])
                        used = np.unique(piece)
                        back = points.copy()
                        normal = np.zeros_like(back)
                        normal[used] = g.normals(f, back[used])
                        lamps.add(back - 0.050 * normal, facing(back, piece, normal), [m["housing"], m["housing_dark"]], normal, sub.astype(int))
            elif name in ("slot", "intake"):
                for piece in islands(pick):
                    used = np.unique(piece)
                    back = points.copy()
                    normal = np.zeros_like(back)
                    normal[used] = g.normals(f, back[used])
                    trim.add(back - 0.0255 * normal, facing(back, piece, normal), m["dark"], normal)
    shell.done(), glass.done(), lamps.done()
    return trim


def facing(p, cells, normal):
    d = np.cross(p[cells[:, 2]] - p[cells[:, 0]], p[cells[:, 3]] - p[cells[:, 1]])
    return np.where((d * normal[cells[:, 0]]).sum(1)[:, None] < 0, cells[:, ::-1], cells)


def islands(cells, extra=None):
    """Splits quads into connected pieces, for example a left and a right door."""
    parent = {i: i for i in np.unique(cells).tolist()}

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for a, b, c, d in cells.tolist():
        r = find(a)
        for k in (b, c, d):
            parent[find(k)] = r
    root = np.array([find(a) for a in cells[:, 0].tolist()])
    out = [(cells[root == r], None if extra is None else extra[root == r]) for r in np.unique(root)]
    return out if extra is not None else [c for c, _ in out]


def bars(shell, parts, m):
    """Fins of the grille and the air intake: thin strips that follow the curve of the front."""
    points, cells, labels = next(k for k in parts if "intake" in k[2])
    hole = points[np.unique(cells[labels == "intake"])]
    across = lambda z: np.abs(hole[np.abs(hole[:, 2] - z) < 0.012][:, 1]).max() - 0.004
    for f, zs, wide in ((g.body, (0.571, 0.588, 0.605), lambda z: 0.322 - (z - 0.553) * 0.2), (g.bumper, (0.292, 0.308, 0.324), across)):
        for z in zs:
            v = np.linspace(-wide(z), wide(z), 17)
            q = g.from_front(f, v, z)
            n = g.normals(f, q) * (1, 1, 0)
            n /= np.linalg.norm(n, axis=1, keepdims=True)
            shape = [(-0.0245, 0.0022), (-0.0080, 0.0028), (-0.0060, 0.0016), (-0.0060, -0.0016), (-0.0080, -0.0028), (-0.0245, -0.0022)]
            rows = [q + n * a + np.array([0, 0, b]) for a, b in shape]
            a = np.arange(16)
            for r in range(len(rows) - 1):
                p = np.concatenate([rows[r], rows[r + 1]])
                shell.add(p, np.stack([a, a + 1, a + 18, a + 17], -1), m["dark"])


# -- things that lie on a surface --------------------------------------------------------------------------
def on(kind, a, b, side=1):
    """Points and normals where flat coordinates meet the car. "side": (u, z), "front", "nose", "tail": (v, z), "top": (u, v)."""
    a, b = np.broadcast_arrays(np.asarray(a, float), np.asarray(b, float))
    if kind == "side":
        f, q = g.body, g.from_side(g.body, a, b)
        turn = np.array([1, side, 1])
        return q * turn, g.normals(f, q) * turn
    if kind == "top":
        f, q = g.body, g.from_above(g.body, a, np.abs(b))
        s = np.where(b < 0, -1, 1)
    else:
        f = {"front": g.body, "nose": g.bumper, "tail": g.rear_bumper}[kind]
        q, s = (g.from_back if kind == "tail" else g.from_front)(f, np.abs(a), b), np.where(a < 0, -1, 1)
    n = g.normals(f, q)
    q[:, 1] *= s
    n[:, 1] *= s
    return q, n


def pad(shell, kind, centre, size, rings, mat, power=2.0, count=24, side=1, uv=None, chart=None):
    """A round or square cover that follows the surface. rings: (part of the size, height), from the middle outwards.
    uv(x, y) with x and y from -1 to 1, x to the right of someone who looks at the car."""
    t = np.linspace(0, 2 * math.pi, count + 1)[:-1] + math.pi / count
    r = (np.abs(np.cos(t)) ** power + np.abs(np.sin(t)) ** power) ** (-1 / power)
    x, y = r * np.cos(t), r * np.sin(t)
    ps, ns, us = [], [], []
    for scale, height in rings:
        s = scale if scale > 0 else 1e-3
        q, n = on(kind, centre[0] + s * x * size[0] / 2, centre[1] + s * y * size[1] / 2, side)
        ps.append(q + n * height)
        ns.append(n)
        way = -side if kind == "side" else -1 if kind == "front" or kind == "nose" else 1
        us.append(np.stack([way * s * x, s * y], -1))
    a = np.arange(count)
    b = (a + 1) % count
    quads = np.concatenate([np.stack([k * count + a, k * count + b, (k + 1) * count + b, (k + 1) * count + a], -1) for k in range(len(rings) - 1)])
    p, n, u = np.concatenate(ps), np.concatenate(ns), np.concatenate(us)
    flat = len({h for _, h in rings}) == 1
    if not flat:
        n = None
    q0 = facing(p, quads, np.concatenate(ns))
    shell.add(p, q0, mat, n, uv=None if uv is None else np.stack(uv(u[:, 0], u[:, 1]), -1), chart=chart)


def covers(shell, m):
    """Small covers in the bumpers: where fog lamps would be, and over the thread for a towing eye."""
    lid = [(0.0, 0.0012), (0.88, 0.0012), (0.98, 0.0004), (0.985, -0.003)]
    for s in (-1, 1):
        pad(shell, "nose", (s * 0.590, 0.312), (0.150, 0.074), [(0.0, 0.0010), (0.84, 0.0010), (0.88, 0.0030), (0.97, 0.0030), (1.0, 0.0018), (1.0, -0.004)], m["plastic"], power=4.5)
    for kind, v in (("nose", -0.395), ("tail", 0.395)):
        pad(shell, kind, (v, 0.447), (0.060, 0.060), lid, m["plastic"], power=6, count=20)
        pad(shell, kind, (v, 0.447), (0.065, 0.065), [(0.90, 0.0003), (1.0, 0.0003)], m["seal"], power=6, count=20)


def stickers(m):
    """The marks of a test car. Each is a thin foil, 0.6 mm above the paint. Texture: car_stickers, 2048 x 512."""
    shell, high = Shell("car_b_stickers"), 0.0006
    target = lambda x, y: ((256 + 190 * x) / 2048, (256 + 190 * y) / 512)
    foil = [(0.0, high), (0.5, high), (1.0, high)]
    for s in (1, -1):  # 1 is the right side
        for u in (1.115, 1.640, 2.165, 2.690):
            pad(shell, "side", (u, 0.602), (0.120, 0.120), foil, m["sticker"], side=s, uv=target)
        # The number, drawn as letters so that its edges stay sharp
        bm = text_mesh("07", 0.066)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        xy = np.array([v.co[:2] for v in bm.verts])
        faces = np.array([[v.index for v in f.verts] + [f.verts[2].index] for f in bm.faces])
        bm.free()
        xy -= (xy.max(0) + xy.min(0)) / 2
        q, n = on("side", 3.545 - s * xy[:, 0], 0.770 + xy[:, 1], s)
        shell.add(q + n * high, faces, m["sticker"], n, uv=np.full((len(q), 2), (900 / 2048, 300 / 512)))
        # Measuring tape along the sill, 1.70 m long, zero on the left of whoever reads it
        u = np.linspace(1.150, 2.850, 18)
        rows = [on("side", u, 0 * u + z, s) for z in (0.2550, 0.2816)]
        p, n = np.concatenate([q + k * high for q, k in rows]), np.concatenate([k for _, k in rows])
        a = np.arange(17)
        x = (2.850 - u if s > 0 else u - 1.150) / 1.70
        shell.add(p, facing(p, np.stack([a, a + 1, a + 19, a + 18], -1), n), m["sticker"], n, uv=np.concatenate([np.stack([x, 0 * x + v], -1) for v in (0.5 / 512, 31.5 / 512)]))
    pad(shell, "top", (0.600, 0.0), (0.150, 0.150), foil, m["sticker"], uv=target)
    shell.done()


def rubbing_strip(shell, m):
    """A black strip at bumper height, cut at the door gaps. It breaks up the plain side, as on many small cars."""
    shape = [(-0.0165, -0.001), (-0.0160, 0.0050), (-0.0110, 0.0085), (0.0, 0.0095), (0.0110, 0.0085), (0.0160, 0.0050), (0.0165, -0.001)]
    for s in (-1, 1):
        for u0, u1 in ((1.128, 1.226), (1.238, 2.434), (2.446, 2.872)):
            u = np.concatenate([[u0, u0 + 0.003], np.linspace(u0 + 0.008, u1 - 0.008, max(3, int((u1 - u0) / 0.10))), [u1 - 0.003, u1]])
            q = g.from_side(g.body, u, 0.470 + 0 * u)
            n = g.normals(g.body, q)
            low = np.ones(len(u))
            low[[0, -1]], low[[1, -2]] = 0.0, 0.75  # rounded ends
            rows = [q + n * np.minimum(h, 0.0095 * low - 0.001 * (low == 0))[:, None] + np.array([0, 0, z]) for z, h in shape]
            a, k = np.arange(len(u) - 1), len(u)
            quads = np.concatenate([np.stack([r * k + a, r * k + a + 1, (r + 1) * k + a + 1, (r + 1) * k + a], -1) for r in range(len(rows) - 1)])
            p = np.concatenate(rows) * (1, s, 1)
            foil = np.stack([0.10 + p[:, 0] - 1.10, 2.7615 + p[:, 2] - 0.470], -1) / charts.ATLAS  # the black bar of the bumper
            shell.add(p, quads if s > 0 else quads[:, ::-1], m["bumper"], uv=foil)


def fittings(m):
    """Everything that is bolted onto the body. Here x runs forwards."""
    b = Build("car_b_fittings", HOME, 61)
    for s in (-1, 1):  # s = -1 is the right side
        # Mirror: a rounded housing on a short foot, with the glass towards the driver
        at = Vector((-1.452, s * 0.880, 0.992))
        turn = Matrix.Translation(at) @ Matrix.Rotation(s * math.radians(-9), 4, "Z") @ Matrix.Rotation(math.radians(-4), 4, "Y")
        b.add(blob((0.105, 0.195, 0.122), 3.0, 6), m["paint"], turn)
        b.box((-0.0455, 0, 0.002), (0.020, 0.160, 0.092), m["mirror"], 0.009, 3, matrix=turn)
        foot = blob((0.085, 0.120, 0.040), 2.6, 3)
        b.add(foot, m["plastic"], Matrix.Translation((-1.440, s * 0.790, 0.946)) @ Matrix.Rotation(s * math.radians(20), 4, "X"))
        # Door handle: a bar over a hollow
        q = g.from_side(g.body, [2.300], [0.752])[0]
        b.add(blob((0.150, 0.010, 0.040), 5, 3), m["dark"], Matrix.Translation((-q[0], s * (q[1] - 0.0035), q[2] - 0.004)))
        b.add(blob((0.168, 0.020, 0.021), 4, 4), m["plastic"], Matrix.Translation((-q[0], s * (q[1] + 0.012), q[2] + 0.006)))
        # Round reflectors and bulbs behind the clear covers
        for v, r in ((0.462, 0.058), (0.588, 0.054)):
            c = g.from_front(g.body, [v], [0.585])[0]
            m4 = Matrix.Translation((-c[0] - 0.016, s * c[1], c[2])) @ Matrix.Rotation(math.radians(90), 4, "Y")
            bowl = [(r * t, -0.030 + 0.030 * t * t) for t in np.linspace(0.16, 1, 6)] + [(r * 1.06, 0.001), (r * 1.06, -0.004)]
            b.lathe(bowl, m["chrome"], n=24, matrix=m4, closed=False)
            b.lathe([(0, 0.006), (0.007, 0.004), (0.010, -0.004), (0.010, -0.030)], m["bulb"], n=10, matrix=m4, closed=False)
        # Wheel housing
        for axle in g.AXLES:
            # A liner of rough plastic. It starts behind the pressed lip of the panel.
            n = 20
            bm = bmesh.new()
            rows = [[bm.verts.new((-axle + r * math.cos(t), s * y, 0.32 + r * math.sin(t))) for t in np.linspace(-0.28, math.pi + 0.28, n + 1)] for y, r in ((0.829, 0.3475), (0.810, 0.352), (0.50, 0.360))]
            for row, inner in zip(rows, rows[1:]):
                for i in range(n):
                    bm.faces.new((row[i], row[i + 1], inner[i + 1], inner[i]))
            bm.faces.new(rows[-1])
            b.add(bm, m["liner"], closed=False)
    # Wipers rest on the black panel below the windscreen.
    for v0, v1, foot in ((0.50, -0.14, 0.42), (-0.10, -0.60, -0.10)):
        v = np.linspace(v0, v1, 9)
        z = np.linspace(0.965, 0.955, 9)
        q = g.from_front(g.body, np.abs(v), z)
        n = g.normals(g.body, q)
        q[:, 1] *= np.sign(v + 1e-9)
        n[:, 1] *= np.sign(v + 1e-9)
        blade = [(p + k * 0.007) * g_flip for p, k in zip(q, n)]
        b.tube(blade, 0.0042, m["plastic"], n=6)
        root = g.from_above(g.body, [1.075 + 0.1 * foot ** 2], [abs(foot)])[0] * (1, np.sign(foot + 1e-9), 1)
        mid = blade[4] + np.array([0.004, 0, 0.012])
        b.tube([root * g_flip + (0, 0, 0.004), root * g_flip + (0, 0, 0.022), mid], 0.0048, m["plastic"], n=6)
        b.cyl(root * g_flip - (0, 0, 0.004), root * g_flip + (0, 0, 0.018), 0.012, m["plastic"], n=14, bevel=0.002)
    small_parts(b, m)
    # Number plates without a number, for G8
    b.box((0.0025, 0, 0.447), (0.006, 0.44, 0.098), m["plate"], 0.0025, 1)
    q = g.from_back(g.body, [0.0], [0.660])[0]
    b.box((-q[0] - 0.002, 0, 0.660), (0.010, 0.44, 0.098), m["plate"], 0.003, 2, rot=(0, -0.13, 0))
    b.box((-q[0] + 0.004, 0, 0.728), (0.034, 0.50, 0.022), m["plastic"], 0.006, 3)
    b.lathe([(0.021, -0.16), (0.024, -0.16), (0.024, 0.0), (0.0225, 0.0015), (0.021, 0.0), (0.021, -0.15)], m["steel"], n=24, closed=False,
            matrix=Matrix.Translation((-3.965, -0.46, 0.236)) @ Matrix.Rotation(math.radians(-90), 4, "Y"))
    # Floor pan, so that light does not shine through the car
    b.span((-3.93, -0.10), (-0.50, 0.50), (0.222, 0.232), m["dark"], bevel=0.003)
    b.span((-2.87, -1.13), (-0.775, 0.775), (0.224, 0.236), m["dark"], bevel=0.003)
    obj = b.done(angle=40)
    # The painted mirrors lie on a plain part of the texture.
    me = obj.data
    layer, slot = me.uv_layers["UVMap"].data, me.materials.find(m["paint"].name)
    for f in me.polygons:
        if f.material_index == slot:
            axis = max(range(3), key=lambda k: abs(f.normal[k]))
            for k in f.loop_indices:
                c = me.vertices[me.loops[k].vertex_index].co
                q = (c.x + 1.452, abs(c.y) - 0.880, c.z - 0.992)
                a, d = [q[k2] for k2 in range(3) if k2 != axis]
                layer[k].uv = ((4.35 + a) / charts.ATLAS, (1.2 + d) / charts.ATLAS)


g_flip = FLIP


def small_parts(b, m):
    """What every real car has and a model often forgets: indicator, lock, washers, rear wiper, aerial."""
    for s in (-1, 1):
        q, n = (x[0] for x in rail_side([1.130], [0.722]))
        turn = Matrix.Rotation(-s * math.atan2(n[0], n[1]), 4, "Z")
        b.add(blob((0.052, 0.010, 0.022), 4, 3), m["amber"], Matrix.Translation(Vector((-q[0], s * (q[1] + 0.001), q[2]))) @ turn)
        q, n = (x[0] for x in rail_side([2.372], [0.706]))
        at, out = Vector((-q[0], s * q[1], q[2])), Vector((-n[0], s * n[1], n[2]))
        b.lathe([(0.0105, -0.002), (0.0105, 0.0012), (0.0085, 0.0024), (0.0, 0.0020)], m["steel"], n=16, closed=False, matrix=Matrix.Translation(at) @ out.to_track_quat("Z", "Y").to_matrix().to_4x4())
        q = g.from_above(g.body, [0.905], [0.300])[0]
        b.add(blob((0.026, 0.020, 0.012), 3, 3), m["plastic"], Matrix.Translation((-q[0], s * q[1], q[2] + 0.002)))
    # Rear wiper, parked along the lower edge of the window
    v = np.linspace(-0.02, 0.36, 8)
    q = g.from_back(g.body, np.abs(v), 0.985 + 0 * v)
    n = g.normals(g.body, q)
    q[:, 1] *= np.sign(v + 1e-9)
    n[:, 1] *= np.sign(v + 1e-9)
    b.tube([(p + k * 0.008) * FLIP for p, k in zip(q, n)], 0.0045, m["plastic"], n=6)
    foot = g.from_back(g.body, [0.0], [0.925])[0]
    fn = g.normals(g.body, foot[None])[0]
    b.cyl(foot * FLIP - fn * FLIP * 0.004, foot * FLIP + fn * FLIP * 0.022, 0.016, m["plastic"], n=16, bevel=0.003)
    b.tube([(foot + fn * 0.018) * FLIP, (q[4] + n[4] * 0.020) * FLIP], 0.0050, m["plastic"], n=6)
    # Aerial at the back of the roof
    q = g.from_above(g.body, [3.080], [0.0])[0] * FLIP
    b.add(blob((0.060, 0.036, 0.026), 2.4, 3), m["plastic"], Matrix.Translation(Vector(q) + Vector((0, 0, 0.004))))
    b.tube([Vector(q) + Vector((0, 0, 0.012)), Vector(q) + Vector((-0.115, 0, 0.215))], 0.0026, m["plastic"], n=6)


def rail_side(u, z):
    q = g.from_side(g.body, u, z)
    return q, g.normals(g.body, q)


def interior(m):
    """A plain placeholder until G8: floor, dashboard, wheel, seats and bench."""
    b = Build("car_b_interior", HOME, 62)
    dark, cloth = m["inside"], m["cloth"]
    b.span((-2.80, -1.16), (-0.74, 0.74), (0.300, 0.330), dark, bevel=0.01)
    b.span((-3.70, -2.78), (-0.60, 0.60), (0.300, 0.330), dark, bevel=0.01)
    b.span((-3.72, -3.05), (-0.62, 0.62), (0.33, 0.70), dark, bevel=0.02)
    b.span((-1.30, -1.16), (-0.70, 0.70), (0.33, 0.70), dark, bevel=0.02)
    side = [(-1.62, 0.70), (-1.18, 0.62), (-1.06, 0.80), (-1.14, 0.892), (-1.36, 0.905), (-1.50, 0.885), (-1.60, 0.80)]
    b.prism(side, 1.40, dark, matrix=Matrix.Translation((0, 0.70, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X"), bevel=0.02, seg=3)
    b.add(blob((0.24, 0.34, 0.075), 3.2, 3), dark, Matrix.Translation((-1.52, 0.36, 0.905)))
    for y in (-0.36, 0.36):
        b.add(blob((0.54, 0.50, 0.19), 3.4, 4), cloth, Matrix.Translation((-2.08, y, 0.500)) @ Matrix.Rotation(-0.10, 4, "Y"))
        b.add(blob((0.17, 0.49, 0.64), 3.4, 4), cloth, Matrix.Translation((-2.405, y, 0.800)) @ Matrix.Rotation(-0.30, 4, "Y"))
        b.add(blob((0.10, 0.27, 0.17), 3.0, 3), cloth, Matrix.Translation((-2.535, y, 1.165)) @ Matrix.Rotation(-0.25, 4, "Y"))
        b.span((-2.33, -1.86), (y - 0.20, y + 0.20), (0.33, 0.44), dark, bevel=0.01)
    b.add(blob((0.50, 1.20, 0.18), 4.0, 4), cloth, Matrix.Translation((-2.98, 0, 0.53)))
    b.add(blob((0.17, 1.20, 0.56), 4.0, 4), cloth, Matrix.Translation((-3.27, 0, 0.80)) @ Matrix.Rotation(-0.32, 4, "Y"))
    m4 = Matrix.Translation((-1.70, 0.36, 0.835)) @ Matrix.Rotation(math.radians(-64), 4, "Y")
    ring = [(0.178 + 0.0145 * math.cos(t), 0.0145 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 9)]
    b.lathe(ring, dark, n=28, matrix=m4, closed=False)
    b.add(blob((0.13, 0.13, 0.05), 3.0, 3), dark, m4 @ Matrix.Translation((0, 0, -0.012)))
    for t in (0.2, math.pi - 0.2, -math.pi / 2):
        b.box((0.112, 0, -0.008), (0.135, 0.030, 0.012), dark, 0.004, matrix=m4 @ Matrix.Rotation(t + math.pi / 2, 4, "Z"))
    b.cyl(m4 @ Vector((0, 0, -0.02)), m4 @ Vector((0, 0, -0.24)), 0.03, dark, n=14)
    b.add(blob((0.030, 0.235, 0.062), 3.0, 3), dark, Matrix.Translation((-1.76, 0, 1.262)))
    b.done(angle=40)


def build(parts, materials):
    trim = body(parts, materials)
    bars(trim, parts, materials)
    rubbing_strip(trim, materials)
    covers(trim, materials)
    trim.done()
    stickers(materials)
    fittings(materials)
    interior(materials)
