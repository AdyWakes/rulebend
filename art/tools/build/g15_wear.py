"""G15: small signs of use. Everything here has a cause, and nothing lies inside the lane (y from -3.0 to 2.4).

Flat things come from the one atlas of g15_textures.py, each field once. `REMOVED` holds the 10% that went away again.
"""
import math

import bmesh
import bpy
import kit
from g14_equipment import Props
from g15_textures import FIELDS, N
from kit import Build, Nodes, image
from mathutils import Matrix, Vector

UP, UNDER = 0.0006, 0.0003  # metres above the floor
LANE = (-3.0, 2.4)
CABINETS = (1.20, 2.05, 2.90)  # their middle, see g14_equipment.py

# Every item by name, so that it can be counted and taken away.
REMOVED = ("cable_ramp_2", "tape_12", "tape_2", "scuff_2")


def paint(name, rough):
    n = Nodes(name)
    colour = n.tex("wear_atlas", colour=True)
    image("wear_atlas", True).alpha_mode = "CHANNEL_PACKED"
    tint = n.new("ShaderNodeVertexColor", layer_name="Color")
    m = n.set(Base_Color=n.mix(1, colour, tint.outputs[0], "MULTIPLY"), Alpha=colour.node.outputs[1], Roughness=rough, Metallic=0.0)
    m.surface_render_method = "BLENDED"
    return m


def corners(name):
    x, y, w, h = FIELDS[name]
    e = 1.5  # half a pixel more than nothing, against the neighbours
    return (x + e) / N, (y + e) / N, (x + w - e) / N, (y + h - e) / N


class Wear(Build):
    items = []

    def allowed(self, name):
        Wear.items.append(name)
        return name not in REMOVED

    def decal(self, name, matrix, w, h, mat):
        """A flat field in the xy plane of the matrix, looking along +z."""
        if not self.allowed(name):
            return
        u0, v0, u1, v1 = corners(name)
        self.sheet([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], mat, matrix=matrix,
                   uv=[(u0, v0), (u1, v0), (u1, v1), (u0, v1)], tint=1)

    def strip(self, name, rows, mat):
        """A band through rows of points. v goes along a row, u from row to row by length."""
        if not self.allowed(name):
            return
        u0, v0, u1, v1 = corners(name)
        far = [0.0]
        for a, b in zip(rows, rows[1:]):
            far.append(far[-1] + (Vector(a[0]) - Vector(b[0])).length)
        bm = bmesh.new()
        vs = [[bm.verts.new(p) for p in row] for row in rows]
        table = {}
        for i, row in enumerate(vs):
            for k, v in enumerate(row):
                table[tuple(round(c, 5) for c in v.co)] = (u0 + (u1 - u0) * far[i] / far[-1], v0 + (v1 - v0) * k / (len(row) - 1))
        for a, b in zip(vs, vs[1:]):
            for k in range(len(a) - 1):
                bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
        self.add(bm, mat, closed=False, uv=lambda c, n: table[tuple(round(q, 5) for q in c)], tint=1)


def on_floor(x, y, turn, z=UP):
    assert not LANE[0] < y < LANE[1], (x, y)
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z")


def floor(dull, clean):
    b = Wear("wear_floor", "PROPS_STATIC", 170)
    # The cleaning machine: once along the front, once along the back until it turned before the cables.
    for name, path in (("pass_a", [(-14.0, -8.2), (-8, -6.6), (-1, -5.6), (5.5, -5.35), (11.5, -6.0), (16.5, -7.8)]),
                       ("pass_b", [(-22.0, 9.1), (-15, 8.95), (-8, 9.05), (-3, 8.95), (0.2, 8.6), (1.9, 7.4), (2.1, 5.9)])):
        line = smooth_path(path)
        rows = []
        for i, p in enumerate(line):
            d = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
            side = Vector((-d.y, d.x)) * 0.42
            assert not LANE[0] < p.y < LANE[1], p
            rows.append([(p.x - side.x, p.y - side.y, UNDER), (p.x + side.x, p.y + side.y, UNDER)])
        b.strip(name, rows, clean)
    # Tape under the feet of stands that are gone: two old camera places and one at the start.
    rnd, k = b.random, 0
    for x, y, r, turn in ((6.35, 4.35, 0.46, 0.4), (11.75, 4.05, 0.44, 1.3), (-3.9, -3.95, 0.42, 0.9)):
        for i in range(3):
            a = turn + 2 * math.pi * i / 3
            b.decal(f"tape_{k}", on_floor(x + r * math.cos(a), y + r * math.sin(a), a + math.pi / 2 + rnd.gauss(0, 0.10)), 0.20, 0.050, dull)
            k += 1
    # Four pieces around the place of a case that stood in front of the walkway.
    for x, y, turn in ((-3.70, 7.42, 0.0), (-3.90, 7.64, math.pi / 2), (-2.60, 7.40, 0.05), (-2.37, 7.62, math.pi / 2)):
        b.decal(f"tape_{k}", on_floor(x, y, turn + rnd.gauss(0, 0.04)), 0.22, 0.050, dull)
        k += 1
    # Shoes turn at the foot of the stair, at the trolley and behind the first camera.
    b.decal("path", on_floor(-9.95, 10.95, 0.1, 0.0004), 1.90, 1.55, dull)
    for i, (x, y, turn, size) in enumerate(((-9.62, 11.05, 0.2, 0.40), (-9.90, 11.32, 2.9, 0.44), (-10.25, 10.86, 0.7, 0.38), (-10.08, 10.42, 1.9, 0.42), (-10.70, 10.35, 2.4, 0.36),
                                            (5.05, 10.12, 0.1, 0.40), (4.55, 4.75, 1.1, 0.42), (-9.45, 10.40, 1.5, 0.36))):
        b.decal(f"scuff_{i}", on_floor(x, y, turn, UP + 0.0001 * (i + 1)), size, size, dull)
    b.decal("puddle", on_floor(17.02, 11.61, 0.6), 0.50, 0.52, dull)
    return b.done(weighted=False)


def smooth_path(points, step=6):
    """A soft curve through 2D points."""
    p = [Vector(q) for q in points]
    p = [p[0] * 2 - p[1]] + p + [p[-1] * 2 - p[-2]]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for i in range(step):
            t = i / step
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [p[-2]]


def above(dull):
    """Dust on the duct and on the cabinets, and the streaks below the air valve."""
    b = Wear("wear_dust", "PROPS_STATIC", 171)
    r = 0.36 + 0.0135  # just outside the joints of the duct, see g05_roof.py
    ring = [(9.75 + r * math.cos(a), 8.95 + r * math.sin(a)) for a in (math.radians(180 - 160 * k / 10 - 10) for k in range(11))]
    b.strip("duct", [[(x, y, z) for y, z in ring] for x in (59.0, -29.2)], dull)
    for i, x in enumerate(CABINETS):
        b.decal(f"dust_{i}", Matrix.Translation((x, 11.306, 1.9506)), 0.785, 0.570, dull)
    # The drops fall on the upper edge of the kick plate and run down its face. The wall above lies further back.
    plate = ray((17.0, 11.5, 0.80), (0, 1, 0))
    top = next(z / 100 for z in range(90, 143) if ray((17.0, 11.5, z / 100), (0, 1, 0)) > plate + 0.004)
    b.decal("streak", Matrix.Translation((17.0, plate - 0.0012, top - 0.405)) @ Matrix.Rotation(math.pi / 2, 4, "X"), 0.24, 0.80, dull)
    return b.done(weighted=False)


def ray(start, way):
    """How far a line gets, as the y of the first thing it meets. The decals of an older build do not count."""
    start, graph = Vector(start), bpy.context.evaluated_depsgraph_get()
    while True:
        hit, at, _, _, obj, _ = bpy.context.scene.ray_cast(graph, start, Vector(way))
        assert hit, start
        if not obj.name.startswith("wear_"):
            return at.y
        start = at + Vector(way) * 1e-4


def ramps():
    """Rubber ramps over the camera cables, where people cross behind the lane."""
    b = Props("cable_ramps", 172)
    lid = (0.36, 0.37, 0.37)  # grey: yellow belongs to goals
    for i, (x, y, way) in enumerate(((3.80, 7.85, (-0.70, 3.10)), (8.09, 7.90, (-0.20, 3.40)), (13.10, 7.95, (-0.20, 3.60)))):
        name = f"cable_ramp_{i + 1}"
        Wear.items.append(name)
        if name in REMOVED:
            continue
        m = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.atan2(way[1], way[0]) + b.random.gauss(0, 0.02), 4, "Z")  # its x follows the cable
        across = m @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
        for k in (-1, 0):
            part = across @ Matrix.Translation((0.004 * k, 0, 0.452 * k + 0.002))
            b.prism([(0.150, 0.0), (0.150, 0.007), (0.060, 0.046), (-0.060, 0.046), (-0.150, 0.007), (-0.150, 0.0)], 0.446, "rubber", matrix=part, bevel=0.003, seg=1)
            b.box((0, 0.0468, 0.223), (0.096, 0.0045, 0.434), "white", bevel=0.0015, seg=1, matrix=part, tint=lid)
            for s in (-1, 1):
                for j in range(5):  # ribs against slipping
                    b.box((s * 0.104, 0.0285, 0.045 + 0.089 * j), (0.074, 0.006, 0.012), "rubber", rot=(0, 0, -s * 0.409), matrix=part)
            for z in (0.055, 0.391):
                b.box((0, 0.0495, z), (0.030, 0.002, 0.014), "dark", matrix=part)  # where the lid is lifted
    return b.done()


def rag():
    """A cloth that somebody dropped over the front edge of the trolley."""
    if "rag" in REMOVED:
        return None
    b = Props("trolley_rag", 173)
    path = [(-0.045, 0.8865), (-0.095, 0.892), (-0.150, 0.8875), (-0.200, 0.900), (-0.226, 0.922), (-0.246, 0.916), (-0.262, 0.885), (-0.266, 0.835), (-0.267, 0.780), (-0.264, 0.725), (-0.262, 0.690)]
    bm = bmesh.new()
    rows, across = [], 21
    for i, (y, z) in enumerate(path):
        t = i / (len(path) - 1)
        hang = max(0.0, (t - 0.45) / 0.55)
        row = []
        for k in range(across):
            s = k / (across - 1) - 0.5
            # It is bunched on the edge, and opens again below. The folds start there and get wider.
            wide = 0.30 * (1 - 0.42 * math.exp(-(((t - 0.45) / 0.28) ** 2)))
            fold = math.sin(s * 19 + 0.6 * math.sin(5 * t)) + 0.55 * math.sin(s * 33 + 2.0 - 1.5 * t)
            corner = 0.075 * max(0.0, 1 - abs(s - 0.14) * 3.2) + 0.018 * math.sin(s * 7 + 1)
            row.append(bm.verts.new((-0.205 + s * wide + 0.030 * t + 0.004 * math.sin(s * 40) * hang,
                                     y - 0.0115 * (fold + 1.55) * min(1, hang * 2.5),
                                     z + 0.0062 * (fold + 1.55) * (1 - min(1, hang * 2.5)) * (0.35 + t) - corner * hang ** 1.5)))
        rows.append(row)
    for a, c in zip(rows, rows[1:]):
        for k in range(across - 1):
            bm.faces.new((a[k], c[k], c[k + 1], a[k + 1]))
    bm.normal_update()
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.0022)

    def grease(v):  # hands and oil leave two dark places
        d = 0.80 * math.exp(-(((v.x + 0.150) / 0.036) ** 2 + ((v.z - 0.775) / 0.050) ** 2)) + 0.65 * math.exp(-(((v.x + 0.245) / 0.030) ** 2 + ((v.z - 0.725) / 0.034) ** 2))
        return tuple(c * (1 - min(0.75, d)) for c in (0.36, 0.45, 0.54))

    b.add(bm, "white", tint=grease)
    o = b.done(angle=80)
    o.location, o.rotation_euler = (5.05, 10.75, 0), (0, 0, -0.10)  # as the trolley
    return o


def clipboard(dull):
    """It hangs on the door of the control cabinet, below the lamps."""
    if "clipboard" in REMOVED:
        return None
    b = Props("clipboard", 174)
    m = Matrix.Rotation(0.025, 4, "Y")
    b.box((0, 0, 0), (0.235, 0.004, 0.335), "wood", bevel=0.0015, seg=1, matrix=m)
    b.box((0, -0.007, 0.150), (0.105, 0.011, 0.028), "zinc", bevel=0.003, matrix=m)
    b.box((0, -0.014, 0.158), (0.060, 0.006, 0.016), "zinc", bevel=0.002, matrix=m)
    b.cyl((0, 0.006, 0.176), (0, -0.016, 0.176), 0.005, "zinc", n=8)
    b.box((0, -0.0006, 0.170), (0.030, 0.003, 0.030), "zinc", bevel=0.001, seg=1, matrix=m)
    b.tube([(0.095, -0.006, 0.140), (0.102, -0.010, 0.02), (0.096, -0.008, -0.07)], 0.0018, "dark", n=5, matrix=m, smooth=1)  # the string of its pen
    b.cyl((0.096, -0.007, -0.065), (0.088, -0.007, -0.195), 0.0042, "plastic", n=8, matrix=m)
    u0, v0, u1, v1 = corners("sheet")
    w, h = 0.205 / 2, 0.2915 / 2
    face = m @ Matrix.Translation((0, -0.0032, -0.012)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    b.sheet([(-w, -h, 0), (w, -h, 0), (w, h, 0), (-w, h, 0)], dull, matrix=face, uv=[(u0, v0), (u1, v0), (u1, v1), (u0, v1)], tint=1)
    o = b.done()
    o.location = (CABINETS[2] - 0.055, 10.9815, 0.925)
    return o


def build():
    Wear.items = []
    dull, clean = paint("wear_dull", 0.80), paint("wear_clean", 0.32)
    made = [floor(dull, clean), above(dull), ramps(), rag(), clipboard(dull)]
    names = Wear.items + ["rag", "clipboard"]
    assert len(set(names)) == len(names) and set(REMOVED) <= set(names)
    kit.camera("REVIEW_WEAR_STAIR", (-12.6, 8.2, 1.7), (-9.8, 11.0, 0.1), 30)
    kit.camera("REVIEW_WEAR_TROLLEY", (4.2, 8.1, 1.55), (4.0, 10.9, 0.95), 30)
    kit.camera("REVIEW_WEAR_VALVE", (15.8, 9.4, 1.5), (17.0, 11.9, 0.75), 34)
    kit.camera("REVIEW_WEAR_RAMP", (2.4, 5.7, 1.25), (4.0, 8.0, 0.0), 30)
    left = [n for n in names if n not in REMOVED]
    return {"items": len(names), "removed": list(REMOVED), "left": len(left), "objects": [o.name for o in made if o]}
