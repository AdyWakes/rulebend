"""G9: one tyre, one rim with its brake disc, and one caliper, for all four wheels.

The wheel is built around z (outwards), then turned so that it stands on the right side of the car: the axle
is y, the outside looks to -y. The origin of every part is the middle of the axle.

G7 made the wheels lighter, from 13,548 to under 6,000 triangles each: fewer steps around, fewer points where the line is
nearly straight, and nothing inside that no one can see. The outline and the textures did not change.
"""
import math

import bmesh
import bpy
import kit
from kit import Build, Nodes, camera, flat, linear, palette, textured
from mathutils import Matrix, Vector

RADIUS, WIDTH, PITCHES = 0.32, 0.185, 60
OUT = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
# (radius, distance from the middle) of one half
HALF = [(0.3200, 0.0), (0.3200, 0.016), (0.3196, 0.036), (0.3188, 0.0565), (0.3120, 0.0585), (0.3105, 0.070), (0.3060, 0.0800), (0.2990, 0.0862),
        (0.2880, 0.0902), (0.2720, 0.0922), (0.2600, 0.0925), (0.2440, 0.0912), (0.2300, 0.0880), (0.2180, 0.0830), (0.2080, 0.0765), (0.2005, 0.0690)]
PROFILE = [(r, -z) for r, z in HALF[:0:-1]] + HALF
STEPS = 48  # around the tyre and the rim
# The points of HALF that the mesh keeps, on the side one sees and on the inner side
SEEN, HIDDEN = (0, 2, 3, 4, 5, 7, 8, 10, 12, 14, 15), (15, 13, 10, 8, 6, 4, 3)
MESH = [(HALF[k][0], -HALF[k][1]) for k in HIDDEN] + [HALF[k] for k in SEEN]


def lengths():
    s = [0.0]
    for (r0, z0), (r1, z1) in zip(PROFILE, PROFILE[1:]):
        s.append(s[-1] + math.hypot(r1 - r0, z1 - z0))
    return s


def tyre_material():
    n = Nodes("tyre")
    paint = n.new("ShaderNodeVertexColor", layer_name="Color")
    _, r, _ = n.split(n.tex("tyre_orm"))
    return n.set(Base_Color=n.mix(1, n.tex("tyre_color", colour=True), paint.outputs[0], "MULTIPLY"), Roughness=r, Metallic=0.0,
                 Normal=n.normal(n.tex("tyre_normal"), 1.0))


def tyre():
    mat = tyre_material()
    b = Build("tyre", "CAR", 91)
    s = lengths()
    v_of = {(round(r, 5), round(z, 5)): t / s[-1] for (r, z), t in zip(PROFILE, s)}

    circle = kit.around()
    turn = lambda c, n: circle(c, n)[0]

    b.lathe(MESH, mat, n=STEPS, matrix=OUT, closed=False, uv=lambda c, n: (turn(c, n), v_of[(round(math.hypot(c.x, c.y), 5), round(c.z, 5))]))
    # The outer tread blocks. Their tops follow the round shoulder.
    top = [(0.3190, 0.0585), (0.3165, 0.0700), (0.3115, 0.0795), (0.3035, 0.0862), (0.2960, 0.0888)]
    foot = [(0.3110, 0.0585), (0.3095, 0.0700), (0.3050, 0.0785), (0.2980, 0.0845), (0.2940, 0.0872)]
    pitch = 2 * math.pi / PITCHES
    bm = bmesh.new()
    angle_of = {}  # the real angle of each corner, so that no block is torn at the seam
    key = lambda c: (round(c.x, 5), round(c.y, 5), round(c.z, 5))
    for side, keep in ((-1, (0, 4)), (1, (0, 1, 2, 4))):
        for i in range(PITCHES):
            wide = 0.445 * pitch * (1.0 if i % 3 else 0.93)  # three pitch lengths keep a tyre quiet
            rows = []
            for line, grow in ((top, 0.94), (foot, 1.06)):
                rows.append([[bm.verts.new((r * math.cos(a), r * math.sin(a), side * z)) for a in
                              ((i + 0.5 + side * 0.16 * k / 4) * pitch - wide * grow, (i + 0.5 + side * 0.16 * k / 4) * pitch + wide * grow)] for k, (r, z) in enumerate(line) if k in keep])
            t, f = rows
            for line in t + f:
                for v in line:
                    a = math.atan2(v.co.y, v.co.x)
                    angle_of[key(v.co)] = a + 2 * math.pi * round(((i + 0.5) * pitch - a) / (2 * math.pi))
            faces = [(t[k][0], t[k][1], t[k + 1][1], t[k + 1][0]) for k in range(len(keep) - 1)]
            faces += [(f[k][j], t[k][j], t[k + 1][j], f[k + 1][j]) for k in range(len(keep) - 1) for j in (0, 1)]
            faces += [(f[0][0], f[0][1], t[0][1], t[0][0])]
            for q in faces:
                face = bm.faces.new(q)
                face.normal_update()
                c = face.calc_center_median()
                mid = (i + 0.5) * pitch
                inside = Vector((0.300 * math.cos(mid), 0.300 * math.sin(mid), side * 0.070))
                if face.normal.dot(c - inside) < 0:
                    face.normal_flip()
    v0, v1 = v_of[(0.3188, 0.0565)], v_of[(0.2880, 0.0902)]
    b.add(bm, mat, OUT, closed=False, uv=lambda c, n: (angle_of[key(c)] / (2 * math.pi), 0.5 + math.copysign(1, c.z) * (v0 - 0.5 + (v1 - v0) * min(1, max(0, (abs(c.z) - 0.0585) / 0.031)))),
          tint=lambda w: 1.0)
    obj = b.done(angle=35)
    # A standing tyre: 2 cm of it are flat, and the sides bulge a little above that.
    flat_at = -math.sqrt(RADIUS ** 2 - 0.01 ** 2)
    obj.shape_key_add(name="Basis")
    key = obj.shape_key_add(name="flat_contact")
    for v, k in zip(obj.data.vertices, key.data):
        x, y, z = v.co
        r = math.hypot(x, z)
        if z < -0.15:
            near = math.exp(-((x / 0.075) ** 2)) * math.exp(-(((r - 0.27) / 0.03) ** 2))
            y += math.copysign(0.0035, y) * near * min(1, abs(y) / 0.08)
        k.co = (x, y, max(z, flat_at))
    key.value = 1.0
    return obj


def spoke(b, angle, front, rest):
    #        radius width  face   depth
    table = [(0.040, 0.054, 0.0500, 0.034), (0.085, 0.033, 0.0520, 0.029), (0.120, 0.0285, 0.0545, 0.026), (0.158, 0.0315, 0.0600, 0.026),
             (0.174, 0.0400, 0.0640, 0.030), (0.1900, 0.0720, 0.0680, 0.036)]
    bm = bmesh.new()
    rings = []
    for r, w, f, d in table:
        h = w / 2
        shape = [(-h + 0.0045, f), (h - 0.0045, f), (h - 0.0013, f - 0.0014), (h, f - 0.0045), (h - 0.002, f - d), (-h + 0.002, f - d), (-h, f - 0.0045), (-h + 0.0013, f - 0.0014)]
        rings.append([bm.verts.new((r, t, z)) for t, z in shape])
    for p, q in zip(rings, rings[1:]):
        for i in range(8):
            j = (i + 1) % 8
            bm.faces.new((p[i], q[i], q[j], p[j])).material_index = 0 if i == 0 else 1
    # Both ends are open: they are inside the hub and inside the rim.
    # Brake dust stays in the corners at both ends of a spoke.
    dust = lambda w: 0.50 + 0.50 * min(1, max(0, (math.hypot(w.x, w.z) - 0.055) / 0.03)) * min(1, max(0.15, (0.186 - math.hypot(w.x, w.z)) / 0.022))
    bm.normal_update()
    b.add(bm, [front, rest], OUT @ Matrix.Rotation(angle, 4, "Z"), tint=dust, closed=False)


def rim(p):
    front = textured("wheel_machined", "#B7B9BA", "coat", scale=2.5, metal=1.0, rough=-0.10, bump=0.006)
    rest = textured("wheel_dark", "#34373A", "coat", scale=2.5, rough=-0.06, bump=0.03, coat=0.3)
    scrape = textured("wheel_kerb_mark", "#8D8F90", "steel", scale=9, metal=1.0, rough=0.28, bump=1.2)
    b = Build("wheel_rim", "CAR", 92)
    ring = [(0.2035, 0.0735), (0.2010, 0.0765), (0.1965, 0.0768), (0.1930, 0.0740), (0.1900, 0.0660), (0.1810, 0.0500), (0.1755, 0.0200),
            (0.1755, -0.0300), (0.1900, -0.0700), (0.2035, -0.0735)]  # the tyre covers the outside of the rim
    deep = lambda w: 0.55 + 0.45 * min(1, max(0, (-w.y + 0.02) / 0.08))
    b.lathe(ring, [front, rest], n=STEPS, matrix=OUT, mats=[0, 0, 0] + [1] * 6, tint=deep, closed=False)
    for i in range(5):
        spoke(b, math.radians(90 + 72 * i), front, rest)
    b.lathe([(0.070, -0.030), (0.070, 0.030), (0.061, 0.0512), (0.058, 0.0524), (0.0365, 0.0524), (0.0330, 0.046)],
            [front, rest], n=30, matrix=OUT, mats=[1, 1, 0, 0, 1], tint=0.85, closed=False)
    b.lathe([(0.0332, 0.046), (0.0315, 0.0520), (0.0295, 0.0548), (0.0240, 0.0560), (0, 0.0562)], p["plastic"], n=24, matrix=OUT, closed=False)
    for i in range(4):
        a = math.radians(45 + 90 * i)
        m = OUT @ Matrix.Translation((0.0475 * math.cos(a), 0.0475 * math.sin(a), 0.0522))
        b.lathe([(0.0075, 0.0005), (0.0112, 0.0002)], p["hole"], n=12, matrix=m, closed=False)
        b.lathe([(0.0090, 0), (0.0090, 0.0060), (0.0078, 0.0085), (0, 0.0088)], p["zinc"], n=6, matrix=m @ Matrix.Rotation(i * 0.7, 4, "Z"), closed=False)
    a = math.radians(90 + 36)  # the valve sits between two spokes
    m = OUT @ Matrix.Translation((0.1800 * math.cos(a), 0.1800 * math.sin(a), 0.048)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(-0.42, 4, "Y")
    b.lathe([(0.0062, -0.006), (0.0058, 0.008), (0.0036, 0.022), (0.0044, 0.0245), (0.0044, 0.035), (0, 0.036)], p["rubber"], n=7, matrix=m, closed=False)
    # One kerb mark: 24 degrees of the lip lost their shine.
    bm = bmesh.new()
    rng = b.random
    n = 12
    rows = [[], []]
    for i in range(n + 1):
        t = math.radians(-64 + 24 * i / n)
        fade = max(0.0, math.sin(math.pi * i / n)) ** 0.5
        for row, r, z in ((0, 0.2030 - 0.0012 * (1 - fade), 0.0748), (1, 0.2030 - (0.0028 + 0.0030 * rng.random()) * fade - 0.0004, 0.0773)):
            rows[row].append(bm.verts.new((r * math.cos(t), r * math.sin(t), z)))
    for i in range(n):
        bm.faces.new((rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]))
    b.add(bm, scrape, OUT, closed=False)
    # Brake disc: the pads keep the ring bright, the rest is coated grey.
    ring_steel = textured("brake_ring", "#A9AAAA", "coat", scale=2, metal=1.0, rough=-0.10, bump=0.006)
    b.lathe([(0.0700, -0.030), (0.0760, -0.0425), (0.0800, -0.0420), (0.1260, -0.0420), (0.1275, -0.0435), (0.1275, -0.0630), (0.0700, -0.0630)],
            [ring_steel, p["zinc"]], n=32, matrix=OUT, mats=[1, 1, 0, 1, 1, 0], closed=False)
    return b.done(angle=38)


def caliper(p):
    """Stands still while the wheel turns, so it is an object of its own. It sits behind the axle."""
    b = Build("brake_caliper", "CAR", 93)

    def arc(r0, r1, half, n=6):
        a = [math.pi - half + 2 * half * i / n for i in range(n + 1)]
        return [(r1 * math.cos(t), r1 * math.sin(t)) for t in a] + [(r0 * math.cos(t), r0 * math.sin(t)) for t in a[::-1]]

    b.prism(arc(0.086, 0.146, 0.44), 0.050, p["beam"], matrix=OUT @ Matrix.Translation((0, 0, -0.082)))
    b.prism(arc(0.092, 0.140, 0.36), 0.020, p["beam"], matrix=OUT @ Matrix.Translation((0, 0, -0.036)), bevel=0.005, seg=1)
    for s in (-1, 1):
        a = math.pi + s * 0.26
        c = Vector((0.115 * math.cos(a), 0.115 * math.sin(a), -0.017))
        b.bolt(OUT @ c, (0, -1, 0), 0.007, p["zinc"], washer=False)
    return b.done()


def car_box(p):
    """The blockout body again, now with wheel arches."""
    roof = [(-4, 0.94), (-3.8, 0.98), (-3.05, 1.4), (-1.7, 1.4), (-1.05, 0.94), (0, 0.72)]
    xs = {x for x, _ in roof}
    for x in (-3.25, -0.75):
        xs |= {round(x + 0.375 * math.cos(math.pi * i / 16), 5) for i in range(17)}

    def low(x):
        near = min(abs(x + 3.25), abs(x + 0.75))
        return max(0.25, 0.32 + math.sqrt(max(0, 0.375 ** 2 - near ** 2))) if near <= 0.37501 else 0.25

    def high(x):
        return next(z0 + (z1 - z0) * (x - x0) / (x1 - x0) for (x0, z0), (x1, z1) in zip(roof, roof[1:]) if x0 <= x <= x1)

    b = Build("block_car", "CAR")
    bm = bmesh.new()
    rings = [[bm.verts.new((x, y, z)) for y, z in ((-0.85, low(x)), (0.85, low(x)), (0.85, high(x)), (-0.85, high(x)))] for x in sorted(xs)]
    for p0, p1 in zip(rings, rings[1:]):
        for i in range(4):
            bm.faces.new((p0[i], p0[(i + 1) % 4], p1[(i + 1) % 4], p1[i]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1][::-1])
    b.add(bm, flat("block_light", "#DADAD6", 0.5))
    b.span((-3.75, -0.25), (-0.62, 0.62), (0.22, 0.73), p["plastic"])
    b.done(angle=15, weighted=False)


def build(box=True):
    """box=False makes only the wheels again."""
    p = palette()
    if box:
        car_box(p)
    t, r, c = tyre(), rim(p), caliper(p)
    # The rims are turned to different angles, so that no two wheels look the same.
    for name, x, y, turn in (("front_right", -0.75, -0.76, 17), ("rear_right", -3.25, -0.76, 131), ("front_left", -0.75, 0.76, 76), ("rear_left", -3.25, 0.76, 205)):
        first = name == "front_right"
        yaw = math.pi if y > 0 else 0
        at = (x, y, RADIUS)
        kit.copy("tyre" if first else "tyre_" + name, "CAR", t, at, (0, 0, yaw))
        o = kit.copy("wheel_rim" if first else "wheel_rim_" + name, "CAR", r, at)
        o.rotation_euler = (Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(math.radians(turn), 4, "Y")).to_euler()
        # On the left side the caliper would point forwards, so there it is turned around the axle.
        o = kit.copy("brake_caliper" if first else "brake_caliper_" + name, "CAR", c, at)
        o.rotation_euler = (Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(yaw, 4, "Y")).to_euler()
    camera("REVIEW_WHEEL", (-0.12, -2.45, 0.60), (-0.74, -0.80, 0.33), 58)
