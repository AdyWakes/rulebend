"""G14: the equipment along the lane. Every object uses the one atlas of g14_textures.py."""
import math

import bmesh
import kit
from kit import Build, Nodes, camera, flat
from mathutils import Matrix, Vector

# The squares of the atlas, 1 m each: column and row from the bottom left. Concrete is 2 m wide.
TILES = {"concrete": (0, 0, 2), "plain": (2, 0, 1), "steel": (3, 0, 1), "teal": (0, 1, 1), "grey": (1, 1, 1), "dark": (2, 1, 1), "plastic": (3, 1, 1),
         "rubber": (0, 2, 1), "zinc": (1, 2, 1), "cloth": (2, 2, 1), "white": (3, 2, 1), "cone": (0, 3, 1), "red": (1, 3, 1), "wood": (2, 3, 1)}
# Printed things in the last square, in pixels: left, bottom, width, height.
LABELS = {"leds": (2, 2, 252, 252), "screen": (258, 2, 252, 156), "DATA 1": (4, 258, 248, 46), "DATA 2": (4, 308, 248, 46), "CONTROL": (4, 358, 248, 46),
          "LIGHT GATE": (4, 408, 248, 46), "TOOLS": (4, 458, 248, 46), "07": (340, 172, 90, 76), "blank": (300, 300, 180, 180)}
EDGE = 0.016  # stay away from the neighbours


def material():
    n = Nodes("props_atlas")
    tint = n.new("ShaderNodeVertexColor", layer_name="Color")
    _, rough, metal = n.split(n.tex("props_orm"))
    return n.set(Base_Color=n.mix(1, n.tex("props_color", colour=True), tint.outputs[0], "MULTIPLY"), Roughness=rough, Metallic=metal,
                 Normal=n.normal(n.tex("props_normal"), 1.0))


class Props(Build):
    """Materials are names of squares. Each part is laid flat inside its square, smaller if it does not fit."""

    def __init__(self, name, seed):
        super().__init__(name, "PROPS_STATIC", seed)
        self.atlas = material()

    def add(self, bm, mat, matrix=None, uv=None, tint=None, closed=True):
        if not isinstance(mat, str):
            return super().add(bm, mat, matrix, uv, tint, closed)
        if mat in ("concrete", "plain") and matrix:  # its marks have an up and a down
            bm.transform(matrix)
            matrix = None
        if uv is None:
            bm.normal_update()
            flat_uv = lambda c, a: (c.y, c.z) if a == 0 else (c.x, c.z) if a == 1 else (c.x, c.y)
            axis = lambda n: max(range(3), key=lambda i: abs(n[i]))
            low, high = {}, {}
            for f in bm.faces:
                a = axis(f.normal)
                for v in f.verts:
                    u = flat_uv(v.co, a)
                    low[a] = [min(p, q) for p, q in zip(low.get(a, (9e9, 9e9)), u)]
                    high[a] = [max(p, q) for p, q in zip(high.get(a, (-9e9, -9e9)), u)]
            col, row, wide = TILES[mat]
            place = {}
            for a in low:
                w, h = high[a][0] - low[a][0], high[a][1] - low[a][1]
                s = min(1, (wide - 2 * EDGE) / max(w, 1e-6), (1 - 2 * EDGE) / max(h, 1e-6))
                free = (wide - 2 * EDGE - w * s, 1 - 2 * EDGE - h * s)
                # Concrete keeps its foot at the bottom, where the dirt is.
                place[a] = (s, col + EDGE + free[0] * self.random.random(), row + EDGE + (0 if mat == "concrete" else free[1] * self.random.random()))

            def uv(c, n):
                a = axis(n)
                if a not in place:  # a face that turned over its axis when the normals were set right
                    a = next(iter(place))
                s, x, y = place[a]
                u = flat_uv(c, a)
                return (x + (u[0] - low[a][0]) * s) / 4, (y + (u[1] - low[a][1]) * s) / 4
        super().add(bm, self.atlas, matrix, uv, tint, closed)

    def label(self, name, matrix, w, h=None):
        """A printed face in the xy plane of the matrix, looking along +z."""
        x, y, pw, ph = LABELS[name]
        h = h or w * ph / pw
        u0, v0, u1, v1 = (1536 + x) / 2048, (1536 + y) / 2048, (1536 + x + pw) / 2048, (1536 + y + ph) / 2048
        self.sheet([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], "white", matrix=matrix, uv=[(u0, v0), (u1, v0), (u1, v1), (u0, v1)], tint=1)


def facing(x, y, z):
    """A frame whose z looks at the lane (to -y), with x to the right."""
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.pi / 2, 4, "X")


def extra():
    return {"green": flat("prop_lamp_green", (0.10, 0.85, 0.30), 0.4, emit=2.2), "amber": flat("prop_lamp_amber", (1.0, 0.45, 0.06), 0.4, emit=1.6),
            "lens": flat("prop_lens", (0.012, 0.010, 0.022), 0.04, coat=1.0)}


def tripod(b, h, r, spread=0.40, legs=0.3):
    """Three legs in two parts from a hub at height h, with a brace and rubber feet."""
    hub = h
    b.cyl((0, 0, hub - 0.10), (0, 0, hub + 0.02), r * 2.6, "dark", n=16, bevel=0.006)
    b.cyl((0, 0, hub - 0.42 * h), (0, 0, hub + 0.03), r * 1.1, "zinc", n=12)
    for i in range(3):
        a = legs + 2 * math.pi * i / 3
        d = Vector((math.cos(a), math.sin(a), 0))
        top, foot = d * r * 2.2 + Vector((0, 0, hub - 0.05)), d * spread + Vector((0, 0, 0.02))
        mid = top.lerp(foot, 0.52)
        b.tube([top, mid], r, "dark", n=10)
        b.tube([top.lerp(foot, 0.40), foot], r * 0.72, "zinc", n=8)
        b.cyl(mid.lerp(top, 0.05), mid.lerp(foot, 0.03), r * 1.35, "plastic", n=10, bevel=0.003)
        b.cyl(foot + Vector((0, 0, -0.02)), foot + Vector((0, 0, 0.025)), r * 1.5, "rubber", n=10, bevel=0.005)
        b.tube([top.lerp(foot, 0.55), Vector((0, 0, foot.z + (hub - foot.z) * 0.62))], r * 0.45, "dark", n=6)


def sack(b, m, long, wide, high):
    """A bag of sand that lies on the floor: flat below, round above, with folds near its sewn ends."""
    bm = bmesh.new()
    n, rings = 18, 13
    phase = b.random.random() * 6
    rows = []
    for i in range(rings):
        t = -1 + 2 * i / (rings - 1)
        full = max(0.0, 1 - abs(t) ** 3.2) ** 0.5
        w, h = wide / 2 * (0.62 + 0.38 * full), 0.007 + (high - 0.007) * full * (1 + 0.10 * math.sin(5 * t + phase))
        row = []
        for k in range(n):
            a = 2 * math.pi * k / n
            c, s = math.cos(a), math.sin(a)
            fold = 1 + 0.12 * math.sin(a * 6 + phase) * abs(t) ** 2 + 0.05 * math.sin(6 * t + 2 * a + phase)
            z = h * (0.32 + 0.68 * max(s, 0) ** 0.8 * fold) if s > 0 else h * 0.32 * (1 - min(1, -2.2 * s))
            row.append(bm.verts.new((long / 2 * t, w * math.copysign(abs(c) ** 0.8, c) * fold, max(0.001, z))))
        rows.append(row)
    for p, q in zip(rows, rows[1:]):
        for k in range(n):
            bm.faces.new((p[k], p[(k + 1) % n], q[(k + 1) % n], q[k]))
    bm.faces.new(rows[0][::-1])
    bm.faces.new(rows[-1])
    b.add(bm, "cloth", m)


def bags(b, spread, turn):
    """Two bags of sand over one leg, joined by a strap, so the stand cannot fall over."""
    m = Matrix.Rotation(turn, 4, "Z") @ Matrix.Translation((spread * 0.92, 0, 0))
    for s in (-1, 1):
        sack(b, m @ Matrix.Translation((0.01 * s, s * 0.105, 0)) @ Matrix.Rotation(0.10 * s, 4, "Z"), 0.36, 0.185, 0.088)
    for x in (-0.075, 0.055):  # two flat straps, that lie on the bags
        z = 0.115 if x < 0 else 0.088
        way = [(-0.165, 0.074), (-0.105, 0.089), (-0.035, z), (0.035, z), (0.105, 0.089), (0.165, 0.074)]
        for (y0, z0), (y1, z1) in zip(way, way[1:]):
            b.box((x, (y0 + y1) / 2, (z0 + z1) / 2), (0.026, math.hypot(y1 - y0, z1 - z0) + 0.002, 0.004), "plastic", bevel=0.001, seg=1, rot=(math.atan2(z1 - z0, y1 - y0), 0, 0), matrix=m)


def cable(b, points, r=0.0055, tape=()):
    """A cable on the floor. tape: indexes of the points where grey tape holds it."""
    b.tube(points, r, "plastic", n=6, smooth=2)
    for i in tape:
        p, q = Vector(points[i]), Vector(points[i + 1])
        d = (q - p).normalized()
        at = p.lerp(q, 0.5)
        turn = math.atan2(d.y, d.x) + b.random.gauss(0, 0.08)
        m = Matrix.Translation((at.x, at.y, 0)) @ Matrix.Rotation(turn, 4, "Z")
        # Tape goes up and over the cable.
        prof = [(-0.12, 0.0012), (-0.018, 0.0016), (-0.006, 2 * r + 0.0015), (0.006, 2 * r + 0.0015), (0.018, 0.0016), (0.12, 0.0012)]
        bm = bmesh.new()
        rows = [[bm.verts.new((x, y, z)) for y, z in prof] for x in (-0.026, 0.026)]
        for k in range(len(prof) - 1):
            bm.faces.new((rows[0][k], rows[1][k], rows[1][k + 1], rows[0][k + 1]))
        b.add(bm, "grey", m, closed=False)


def floor_path(points, step=0.55, sway=0.03, rnd=None):
    """Points along a rough path, with the small bends of a cable that was laid by hand."""
    out = []
    for p, q in zip(points, points[1:]):
        p, q = Vector(p), Vector(q)
        n = max(1, round((q - p).length / step))
        side = Vector((-(q - p).y, (q - p).x)).normalized()
        out += [p.lerp(q, i / n) + side * (rnd.gauss(0, sway) if i else 0) for i in range(n)]
    out.append(Vector(points[-1]))
    return [(v.x, v.y, 0.0058) for v in out]


def high_speed_camera(i, x, y, h, aim, floor, p):
    """h: height of the lens. aim: the place on the lane it looks at. floor: the way of its cable."""
    b = Props(f"highspeed_camera_{i}", 140 + i)
    tripod(b, h - 0.20, 0.0165, 0.30 + 0.12 * h, 0.5 + 0.6 * i)
    bags(b, 0.30 + 0.12 * h, 0.5 + 0.6 * i + (0 if i != 2 else 2 * math.pi / 3))
    d = Vector((aim[0] - x, aim[1] - y))
    turn = math.atan2(d.y, d.x) - math.pi / 2
    tilt = math.atan2(aim[2] - h, d.length)
    head = Matrix.Translation((0, 0, h)) @ Matrix.Rotation(turn, 4, "Z")
    b.cyl((0, 0, -0.18), (0, 0, -0.135), 0.036, "dark", n=16, bevel=0.004, matrix=head)
    b.box((0, 0, -0.115), (0.085, 0.10, 0.045), "dark", bevel=0.007, matrix=head)
    b.tube([(0.03, -0.05, -0.12), (0.05, -0.16, -0.18), (0.055, -0.30, -0.24)], 0.008, "zinc", n=8, smooth=1, matrix=head)
    b.cyl((0.0545, -0.27, -0.228), (0.056, -0.36, -0.265), 0.014, "rubber", n=10, bevel=0.004, matrix=head)
    m = head @ Matrix.Rotation(tilt, 4, "X")
    b.box((0, 0, -0.083), (0.06, 0.14, 0.014), "zinc", bevel=0.002, matrix=m)
    b.box((0, 0, 0), (0.110, 0.225, 0.135), "grey", bevel=0.007, matrix=m)
    for k in range(10):  # the body is a cooler: these cameras get hot
        y0 = -0.085 + k * 0.0155
        b.box((0, y0, 0.004), (0.136, 0.0045, 0.118), "dark", bevel=0.0012, seg=1, matrix=m)
        b.box((0, y0, 0.0725), (0.095, 0.0045, 0.020), "dark", bevel=0.0012, seg=1, matrix=m)
    b.box((0, 0.108, 0), (0.118, 0.016, 0.142), "dark", bevel=0.004, matrix=m)
    b.tube([(0, -0.085, 0.075), (0, -0.085, 0.118), (0, 0.075, 0.118), (0, 0.075, 0.075)], 0.0075, "plastic", n=8, smooth=2, matrix=m)
    lens = m @ kit.frame((0, 0.115, 0.0), (0, 0.30, 0.0))
    b.lathe([(0, 0), (0.040, 0), (0.040, 0.020), (0.045, 0.022), (0.045, 0.060), (0.0425, 0.062), (0.0425, 0.070), (0.046, 0.072), (0.046, 0.110),
             (0.050, 0.118), (0.050, 0.150), (0.0465, 0.150), (0.0445, 0.134), (0, 0.134)], "plastic", n=24, matrix=lens)
    b.lathe([(0.0445, 0.1345), (0.030, 0.1395), (0.015, 0.142), (0, 0.143)], p["lens"], n=24, matrix=lens, closed=False)
    b.lathe([(0.0462, 0.026), (0.0462, 0.032)], "white", n=24, matrix=lens, closed=False)
    b.box((-0.035, -0.114, 0.035), (0.010, 0.006, 0.010), p["green"], bevel=0.002, matrix=m)
    b.cyl((0.02, -0.11, -0.03), (0.02, -0.145, -0.03), 0.011, "zinc", n=10, matrix=m)
    back = (m @ Vector((0.02, -0.145, -0.03, 1))).xyz
    behind = Vector((back.x, back.y, 0)).normalized()
    foot = floor[0]
    lead = [tuple(back), tuple(back + behind * 0.07 + Vector((0, 0, -0.05))), (behind.x * 0.17, behind.y * 0.17, h * 0.55), (behind.x * 0.22, behind.y * 0.22, 0.10)]
    way = [(q[0] - x, q[1] - y) for q in floor]
    pts = floor_path([(behind.x * 0.30, behind.y * 0.30)] + way, rnd=b.random)
    cable(b, lead + pts, tape=range(6, len(lead) + len(pts) - 2, 3))
    obj = b.done()
    obj.location = (x, y, 0)
    return obj


def work_light(x, y, turn, p):
    b = Props("work_light", 144)
    tripod(b, 1.05, 0.017, 0.46, 0.2)
    b.cyl((0, 0, 1.0), (0, 0, 1.72), 0.0135, "zinc", n=12)
    b.cyl((0, 0, 1.04), (0, 0, 1.10), 0.024, "plastic", n=12, bevel=0.004)
    b.cyl((0.0, 0, 1.07), (0.06, 0, 1.07), 0.008, "plastic", n=8)
    b.tube([(-0.255, 0, 1.96), (-0.255, 0, 1.74), (0.255, 0, 1.74), (0.255, 0, 1.96)], 0.011, "dark", n=8, smooth=1)
    m = Matrix.Translation((0, 0, 1.96)) @ Matrix.Rotation(-0.28, 4, "X")
    b.box((0, 0, 0), (0.46, 0.045, 0.34), "dark", bevel=0.009, seg=3, matrix=m)
    b.box((0, -0.024, 0), (0.43, 0.006, 0.31), "zinc", bevel=0.002, matrix=m)
    for s in (-1, 1):
        b.label("leds", m @ facing(s * 0.102, -0.0275, 0), 0.196, 0.28)
        b.cyl((s * 0.228, 0, 0), (s * 0.285, 0, 0), 0.020, "plastic", n=12, bevel=0.003, matrix=m)
    b.box((0, -0.0285, 0), (0.425, 0.002, 0.305), "grey", bevel=0.0005, matrix=m @ Matrix.Translation((0, 0.030, 0)))
    for k in range(13):
        b.box((-0.19 + k * 0.0317, 0.036, 0), (0.004, 0.032, 0.29), "dark", bevel=0.001, seg=1, matrix=m)
    # Its cable hangs in loops over the knob, because nobody uses it now.
    for k in range(4):
        r = 0.115 + 0.008 * k
        b.tube([(0.05 + 0.006 * k, r * math.sin(a) * 0.62, 0.90 + r * math.cos(a) * 1.25) for a in [2 * math.pi * i / 14 for i in range(15)]], 0.0055, "plastic", n=6)
    obj = b.done()
    obj.location, obj.rotation_euler = (x, y, 0), (0, 0, turn)


def barrier():
    """2 m long, 0.85 m high. The foot has two openings for the forks of a lift truck."""
    b = Props("concrete_barrier", 145)
    along = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # an outline in y and z, pushed along x
    for x0, x1 in ((-1.0, -0.62), (-0.36, 0.36), (0.62, 1.0)):
        b.box(((x0 + x1) / 2, 0, 0.0475), (x1 - x0, 0.45, 0.095), "plain", bevel=0.010, seg=2, tint=0.93)
    side = [(-0.225, 0.082), (0.225, 0.082), (0.225, 0.13), (0.135, 0.30), (0.095, 0.85), (-0.095, 0.85), (-0.135, 0.30), (-0.225, 0.13)]
    b.prism(side, 2.0, "concrete", matrix=Matrix.Translation((-1.0, 0, 0)) @ along, bevel=0.013, seg=3)
    # Steel eyes to lift it, and loops at the ends to join two of them.
    for s in (-1, 1):
        b.tube([(s * 0.55 - 0.06, 0, 0.835), (s * 0.55 - 0.055, 0, 0.905), (s * 0.55 + 0.055, 0, 0.905), (s * 0.55 + 0.06, 0, 0.835)], 0.0085, "steel", n=8, smooth=2, tint=0.7)
        for z in (0.36, 0.62):
            z += 0.02 * s
            b.tube([(s * 0.99, -0.045, z), (s * 1.045, -0.04, z), (s * 1.045, 0.04, z), (s * 0.99, 0.045, z)], 0.007, "steel", n=6, smooth=1, tint=0.65)
    return b.done()


def cabinet(i, x, name, p):
    """0.8 x 0.6 x 1.95 m on a plinth. The front looks at the lane."""
    b = Props(f"server_cabinet_{i}", 150 + i)
    w, d, y = 0.80, 0.60, -0.30
    b.box((0, 0, 0.05), (w - 0.04, d - 0.05, 0.10), "dark", bevel=0.003)
    b.box((0, 0.008, 1.025), (w, d - 0.016, 1.85), "teal", bevel=0.004)
    b.box((0, y - 0.004, 1.025), (w - 0.012, 0.022, 1.82), "teal", bevel=0.004)  # the door
    f = y - 0.015
    if i < 3:  # behind these bars are the computers
        b.box((0, f - 0.0005, 1.02), (0.62, 0.002, 1.36), "plastic")
        for k in range(12):
            z = 0.42 + k * 0.112
            b.box((0, f - 0.003, z), (0.58, 0.004, 0.088), "dark", bevel=0.001, seg=1)
            if b.random.random() < 0.7:
                b.box((-0.25, f - 0.007, z), (0.010, 0.005, 0.010), p["green"])
            if b.random.random() < 0.25:
                b.box((-0.225, f - 0.007, z), (0.010, 0.005, 0.010), p["amber"])
        for k in range(17):
            b.box((-0.304 + k * 0.038, f - 0.013, 1.02), (0.005, 0.006, 1.37), "dark", seg=1)
        for z in (0.335, 0.79, 1.25, 1.705):
            b.box((0, f - 0.013, z), (0.635, 0.008, 0.016), "dark", bevel=0.001, seg=1)
    else:
        b.box((0, f - 0.004, 1.50), (0.46, 0.014, 0.30), "dark", bevel=0.004)
        b.label("screen", facing(0, f - 0.0115, 1.50), 0.40, 0.247)
        for k, lamp in enumerate(("green", "green", "amber")):
            b.cyl((-0.17 + 0.075 * k, f, 1.26), (-0.17 + 0.075 * k, f - 0.012, 1.26), 0.014, "zinc", n=14)
            b.cyl((-0.17 + 0.075 * k, f - 0.010, 1.26), (-0.17 + 0.075 * k, f - 0.018, 1.26), 0.010, p[lamp], n=12, bevel=0.003)
        for k in range(2):
            b.cyl((0.10 + 0.075 * k, f, 1.26), (0.10 + 0.075 * k, f - 0.022, 1.26), 0.013, "plastic", n=14, bevel=0.003)
        for k in range(9):
            b.box((0, f - 0.003, 0.36 + k * 0.032), (0.46, 0.010, 0.013), "plastic", bevel=0.002, seg=1, rot=(0.5, 0, 0))
    b.label(name, facing(0, f - 0.0015, 1.84), 0.30)
    b.box((0.345, f - 0.022, 1.05), (0.022, 0.018, 0.20), "zinc", bevel=0.005)
    for z in (0.965, 1.135):
        b.box((0.345, f - 0.008, z), (0.018, 0.018, 0.014), "zinc", bevel=0.002)
    for z in (0.30, 1.05, 1.78):  # hinges
        b.cyl((-w / 2 - 0.002, f - 0.004, z - 0.035), (-w / 2 - 0.002, f - 0.004, z + 0.035), 0.008, "zinc", n=8)
    for s in (-1, 1):  # vents in the sides
        for k in range(9):
            b.box((s * (w / 2 + 0.0005), 0.02, 1.60 + 0.022 * k), (0.004, 0.26, 0.010), "plastic")
    # Cables leave through the roof and go up to the tray.
    for k in range(3 if i < 3 else 2):
        cx, r = -0.18 + 0.13 * k, (0.012, 0.009, 0.014)[k]
        if i == 2:  # they pass the clock on its left
            cx = -0.34 + 0.07 * k
        b.cyl((cx, 0.05, 1.945), (cx, 0.05, 1.985), r * 1.9, "plastic", n=12, bevel=0.004)
        b.tube([(cx, 0.05, 1.97), (cx + 0.01, 0.06, 2.5), (cx * 0.6, 0.16 + 0.02 * k, 3.4), (cx * 0.6 + 0.02, 0.17 + 0.02 * k, 5.0), (cx * 0.6 + 0.03, 0.17 + 0.03 * k, 5.53), (cx * 0.6 + 0.35, 0.17 + 0.03 * k, 5.53)], r, "plastic", n=8, smooth=2)
    obj = b.done()
    obj.location = (x, 11.30, 0)


def light_gate(p):
    """At x = 0 a beam crosses the lane. The time the car needs to pass gives its speed."""
    b = Props("light_gate_post", 154)
    b.box((0, 0, 0.007), (0.20, 0.20, 0.014), "teal", bevel=0.003)
    for sx in (-0.075, 0.075):
        for sy in (-0.075, 0.075):
            b.bolt((sx, sy, 0.014), (0, 0, 1), 0.008, "zinc")
    b.box((0, 0, 0.21), (0.045, 0.045, 0.40), "grey", bevel=0.004)
    b.box((0, 0.008, 0.37), (0.066, 0.075, 0.13), "dark", bevel=0.008, seg=3)
    b.lathe([(0, 0), (0.024, 0), (0.024, 0.020), (0.0195, 0.020), (0.0185, 0.008), (0, 0.008)], "plastic", n=18, matrix=kit.frame((0, 0.045, 0.385), (0, 1, 0.385)))
    b.lathe([(0.0185, 0.009), (0.010, 0.013), (0, 0.014)], p["lens"], n=18, matrix=kit.frame((0, 0.045, 0.385), (0, 1, 0.385)), closed=False)
    b.box((0, 0.008, 0.4365), (0.016, 0.016, 0.006), p["green"], bevel=0.002)
    b.label("LIGHT GATE", facing(0, -0.0302, 0.375), 0.060, 0.013)
    b.cyl((0.022, 0.0, 0.41), (0.022, 0.0, 0.55), 0.0032, "plastic", n=6)  # it talks by radio, so no cable crosses the lane
    source = b.done()
    source.location = (0, -3.5, 0)
    kit.copy("light_gate_post_far", "PROPS_STATIC", source, (0, 3.5, 0), (0, 0, math.pi))


def workshop(p):
    b = Props("tool_trolley", 155)
    b.box((0, 0, 0.50), (0.70, 0.44, 0.72), "teal", bevel=0.006)
    b.box((0, 0, 0.872), (0.73, 0.47, 0.022), "dark", bevel=0.004)
    for x0, x1, y0, y1 in ((-0.365, 0.365, -0.235, -0.225), (-0.365, 0.365, 0.225, 0.235), (-0.365, -0.355, -0.235, 0.235), (0.355, 0.365, -0.235, 0.235)):
        b.span((x0, x1), (y0, y1), (0.88, 0.918), "dark", bevel=0.002)
    z = 0.835
    for h in (0.085, 0.085, 0.085, 0.14, 0.24):
        z -= h
        b.box((0, -0.226, z + h / 2), (0.655, 0.018, h - 0.007), "teal", bevel=0.003)
        b.box((0, -0.243, z + h - 0.022), (0.60, 0.018, 0.010), "zinc", bevel=0.003)
    b.label("TOOLS", facing(0, -0.2358, 0.285), 0.22)
    for sx in (-0.28, 0.28):
        for sy in (-0.16, 0.16):
            b.box((sx, sy, 0.125), (0.05, 0.035, 0.03), "zinc", bevel=0.002)
            b.cyl((sx, sy - 0.016, 0.052), (sx, sy + 0.016, 0.052), 0.052, "rubber", n=18, bevel=0.007)
            for s in (-0.022, 0.022):
                b.box((sx, sy + s, 0.085), (0.034, 0.003, 0.08), "zinc")
    b.tube([(0.35, -0.17, 0.80), (0.43, -0.17, 0.80), (0.43, 0.17, 0.80), (0.35, 0.17, 0.80)], 0.011, "zinc", n=8, smooth=2)
    # On top: a box, a hammer and two spanners.
    b.box((-0.20, 0.08, 0.945), (0.24, 0.17, 0.12), "red", bevel=0.006)
    b.box((-0.20, 0.08, 0.972), (0.246, 0.176, 0.006), "dark", bevel=0.001)
    b.tube([(-0.25, 0.08, 1.005), (-0.24, 0.08, 1.035), (-0.16, 0.08, 1.035), (-0.15, 0.08, 1.005)], 0.006, "dark", n=6, smooth=1)
    b.cyl((0.02, -0.12, 0.899), (0.27, -0.02, 0.899), 0.013, "wood", n=10)
    b.cyl((0.245, 0.03, 0.902), (0.285, -0.065, 0.902), 0.019, "steel", n=12, bevel=0.003)
    for k in range(2):
        a, c = Vector((-0.02 + 0.06 * k, 0.13, 0.889)), Vector((0.20 + 0.05 * k, 0.15 + 0.03 * k, 0.889))
        b.tube([a, c], 0.0065, "steel", n=6)
        for q in (a, c):
            b.cyl(q - Vector((0, 0, 0.004)), q + Vector((0, 0, 0.004)), 0.015, "steel", n=6)
    o = b.done()
    o.location, o.rotation_euler = (5.05, 10.75, 0), (0, 0, -0.10)

    b = Props("spare_tyres", 156)
    half = [(0.205, 0.012), (0.225, 0.004), (0.265, 0.000), (0.295, 0.010), (0.312, 0.030), (0.318, 0.050), (0.312, 0.052), (0.312, 0.060), (0.320, 0.062), (0.3205, 0.088), (0.314, 0.090)]
    prof = half + [(r, 0.185 - z) for r, z in half[::-1]] + [(0.205, 0.150), (0.225, 0.140), (0.28, 0.120), (0.285, 0.0925), (0.28, 0.065), (0.225, 0.045), (0.205, 0.035), (0.205, 0.012)]
    for k, (dx, dy) in enumerate(((0, 0), (0.022, -0.012))):
        b.lathe(prof, "rubber", n=40, matrix=Matrix.Translation((dx, dy, 0.187 * k)), closed=False)
    o = b.done()
    o.location = (6.35, 10.95, 0)

    b = Props("cable_reel", 157)
    axle = kit.frame((0, -0.17, 0.33), (0, 0.17, 0.33))
    disc = [(0.055, 0.0), (0.225, 0.0), (0.238, -0.008), (0.250, 0.0), (0.250, 0.010), (0.225, 0.012), (0.055, 0.012), (0.055, 0.0)]
    for z in (0.045, 0.283):
        b.lathe(disc, "dark", n=32, matrix=axle @ Matrix.Translation((0, 0, z)), closed=False)
    b.cyl((0, -0.19, 0.33), (0, 0.19, 0.33), 0.055, "zinc", n=18, bevel=0.004)
    wound = [(0.06, 0.060)]
    for k in range(14):
        z = 0.060 + 0.0158 * k
        big = 0.196 if k % 5 != 3 else 0.186
        wound += [(big - 0.004, z + 0.001), (big, z + 0.008), (big - 0.004, z + 0.015)]
    b.lathe(wound + [(0.06, 0.282)], "plastic", n=32, matrix=axle, closed=False)
    for y in (-0.19, 0.19):
        b.tube([(-0.24, y, 0.016), (-0.17, y, 0.03), (0, y, 0.36), (0, y, 0.36), (0.17, y, 0.03), (0.24, y, 0.016)], 0.0125, "teal", n=8, smooth=1)
    for x in (-0.235, 0.235):
        b.cyl((x, -0.20, 0.016), (x, 0.20, 0.016), 0.0125, "teal", n=8)
    b.tube([(0, -0.19, 0.36), (0, -0.19, 0.62), (0, 0.19, 0.62), (0, 0.19, 0.36)], 0.0125, "teal", n=8, smooth=2)
    b.cyl((0.13, -0.135, 0.42), (0.13, -0.205, 0.42), 0.012, "plastic", n=10, bevel=0.003)
    b.tube([(0.17, -0.02, 0.42), (0.26, 0.0, 0.20), (0.33, 0.02, 0.02), (0.45, 0.10, 0.008), (0.52, 0.28, 0.008), (0.40, 0.36, 0.008)], 0.0075, "plastic", n=6, smooth=3)
    o = b.done()
    o.location, o.rotation_euler = (7.35, 10.85, 0), (0, 0, 0.35)

    b = Props("traffic_cone", 158)
    b.box((0, 0, 0.0145), (0.27, 0.27, 0.023), "rubber", bevel=0.007)
    skin = lambda z: 0.100 - 0.080 * (z - 0.026) / 0.424
    zs = [0.026, 0.20, 0.20, 0.31, 0.31, 0.45]
    b.lathe([(0.115, 0.024), (0.103, 0.034)] + [(skin(z), z) for z in (0.045, 0.20)], "cone", n=28, closed=False)
    b.lathe([(skin(0.20), 0.20), (skin(0.20) + 0.0008, 0.201), (skin(0.31) + 0.0008, 0.309), (skin(0.31), 0.31)], "white", n=28, closed=False)
    b.lathe([(skin(0.31), 0.31), (skin(0.446), 0.446), (0.016, 0.452), (0.012, 0.448), (0.012, 0.40)], "cone", n=28, closed=False)
    source = b.done()
    source.location, source.rotation_euler = (14.05, 6.15, 0), (0, 0, 0.3)
    for k, (x, y, turn) in enumerate(((13.75, 7.0, 1.1), (25.35, 6.2, 0.7), (25.6, 6.95, 2.0))):
        kit.copy(f"traffic_cone_{k + 2}", "PROPS_STATIC", source, (x, y, 0), (0, 0, turn))

    b = Props("broom", 159)
    foot, top = Vector((0, -0.42, 0.10)), Vector((0.10, 0.0, 1.47))
    b.cyl(foot, top, 0.0125, "wood", n=10, bevel=0.004)
    m = Matrix.Translation((0, -0.425, 0.092)) @ Matrix.Rotation(-0.10, 4, "X")
    b.box((0, 0, 0), (0.42, 0.065, 0.035), "wood", bevel=0.006, matrix=m)
    for k in range(18):
        for s in (-0.018, 0.018):
            b.box((-0.195 + k * 0.0229, s, -0.052), (0.015, 0.018, 0.075), "plastic", rot=(s * 7, (k - 8.5) * 0.012, 0), matrix=m)
    o = b.done()
    o.location = (8.30, 11.965, 0)

    b = Props("small_bin", 160)
    b.lathe([(0, 0.012), (0.135, 0.012), (0.142, 0.0), (0.148, 0.012), (0.172, 0.40), (0.178, 0.402), (0.178, 0.418), (0.168, 0.418), (0.143, 0.03), (0, 0.03)], "dark", n=32)
    b.lathe([(0.1695, 0.30), (0.181, 0.395), (0.184, 0.424), (0.166, 0.428), (0.158, 0.33), (0.10, 0.27), (0, 0.255)], "plastic", n=24, closed=False)
    for k, (x, y, z, s) in enumerate(((0.03, 0.02, 0.30, 0.055), (-0.06, -0.03, 0.29, 0.05), (0.02, -0.08, 0.285, 0.045))):
        b.box((x, y, z), (s * 1.6, s * 1.3, s * 1.2), "white", bevel=s * 0.42, seg=1, rot=(k, k * 2 + 0.4, 1.3 * k))
    o = b.done()
    o.location = (9.35, 11.35, 0)


def build():
    kit.remove("block_barriers", "block_cabinets", "block_camera_stands")
    p = extra()
    high_speed_camera(1, 4.2, 3.7, 1.35, (2.6, 0, 0.6), [(4.1, 6.5), (3.4, 9.6), (2.95, 10.92)], p)
    high_speed_camera(2, 8.3, 3.6, 1.00, (8.0, 0, 0.45), [(8.2, 6.0), (8.0, 9.4), (6.9, 10.35), (3.6, 10.30), (2.2, 10.92)], p)
    high_speed_camera(3, 13.6, 3.5, 1.60, (11.4, 0, 0.3), [(13.2, 6.0), (13.0, 9.6), (11.6, 11.10), (9.0, 10.80), (7.62, 10.86)], p)
    work_light(10.7, 5.3, 0.12, p)
    source = barrier()
    source.location, source.rotation_euler = (15.0, 6.62, 0), (0, 0, 0.010)
    for k, (x, y, turn) in enumerate(((17.13, 6.64, math.pi - 0.012), (19.24, 6.60, 0.006), (21.38, 6.65, math.pi + 0.016), (23.50, 6.61, -0.014))):
        kit.copy(f"concrete_barrier_{k + 2}", "PROPS_STATIC", source, (x, y, 0), (0, 0, turn))
    for i, (x, name) in enumerate(((1.20, "DATA 1"), (2.05, "DATA 2"), (2.90, "CONTROL"))):
        cabinet(i + 1, x, name, p)
    light_gate(p)
    workshop(p)
    camera("REVIEW_EQUIPMENT", (4.9, 6.1, 1.75), (4.8, 11.2, 0.95), 20)
    camera("REVIEW_CAMERA", (2.75, 2.05, 1.45), (4.28, 3.75, 0.80), 26)
    camera("REVIEW_BARRIER", (12.4, 3.3, 1.5), (15.4, 6.5, 0.62), 28)
    camera("REVIEW_GATE", (-0.62, -4.50, 0.75), (0.10, -3.2, 0.25), 32)
