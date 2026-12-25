"""G5: trusses, deck, purlins, duct, sprinkler pipes, cable reels, and the 116 light fittings with their lights."""
import math

import bmesh
import bpy
import kit
from kit import Build, Nodes, camera, linear, palette, textured
from mathutils import Matrix, Vector

ROWS = (-7.5, -2.5, 2.5, 7.5)
COLUMNS = range(-27, 58, 3)
WARM = (15, 2.5)  # this fitting got a different replacement
LOW, HIGH = 10.2, 11.62  # truss chords


def angle_bar(b, a, c, size, mat, up=(1, 0, 0), t=0.008, flip=1):
    """Angle steel from a to c. One leg points along `up`."""
    a, c, up = Vector(a), Vector(c), Vector(up)
    z = (c - a).normalized()
    x = (up - z * up.dot(z)).normalized()
    y = z.cross(x) * flip
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = a
    outline = [(0, 0), (size, 0), (size, t), (t, t), (t, size), (0, size)]
    b.prism(outline if flip == 1 else outline[::-1], (c - a).length, mat, matrix=m)


def truss(p):
    b = Build("roof_truss", "ROOM_STATIC", 31)
    y0, y1 = -13.63, 11.63
    n = 12
    step = (y1 - y0) / n
    for side in (-1, 1):  # chords: two angles, back to back, with the gusset plates between them
        angle_bar(b, (side * 0.006, y0, LOW), (side * 0.006, y1, LOW), 0.08, p["beam"], up=(side, 0, 0), flip=-side)
        angle_bar(b, (side * 0.006, y0, HIGH), (side * 0.006, y1, HIGH), 0.08, p["beam"], up=(side, 0, 0), flip=side)
    for i in range(n + 1):
        y = y0 + i * step
        low = i % 2 == 0
        z = LOW + 0.05 if low else HIGH - 0.05
        s = 1 if low else -1
        w = 0.19 if 0 < i < n else 0.12
        shape = [(-w, -0.05 * s), (w, -0.05 * s), (w, 0.05 * s), (w * 0.55, 0.17 * s), (-w * 0.55, 0.17 * s), (-w, 0.05 * s)]
        if s < 0:
            shape = shape[::-1]
        m = Matrix.Translation((-0.005, y, z)) @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
        b.prism(shape, 0.010, p["beam"], matrix=m)
        if i < n:
            a, c = (0.005, y, z), (0.005, y + step, HIGH - 0.05 if low else LOW + 0.05)
            angle_bar(b, a, c, 0.06, p["beam"], t=0.006)
        if 0 < i < n:
            angle_bar(b, (-0.045, y, LOW + 0.02), (-0.045, y, HIGH - 0.02), 0.04, p["beam"], up=(1, 0, 0), t=0.005)
    for y in (y0, y1):  # end plates, on the columns
        b.box((0, y, (LOW + HIGH) / 2), (0.22, 0.02, HIGH - LOW + 0.24), p["beam"])
    return b.done()


def deck(p):
    dark = textured("roof_deck", "#3A3F42", "coat")
    b = Build("roof_deck", "ROOM_STATIC", 32)
    bm = bmesh.new()
    line = []
    for i in range(300):  # trapezoid ribs of 6 cm, one each 30 cm
        x = -30 + 0.3 * i
        line += [(x, 12.0), (x + 0.12, 12.0), (x + 0.15, 11.94), (x + 0.27, 11.94)]
    line.append((60, 12.0))
    rows = [[bm.verts.new((x, y, z)) for x, z in line] for y in (-14, 12)]
    for i in range(len(line) - 1):
        bm.faces.new((rows[0][i], rows[1][i], rows[1][i + 1], rows[0][i + 1]))
    b.add(bm, dark, closed=False)
    b.done()
    b = Build("roof_purlins", "ROOM_STATIC", 33)
    c = [(0, 0), (0.07, 0), (0.07, 0.018), (0.066, 0.018), (0.066, 0.004), (0.004, 0.004), (0.004, 0.216), (0.066, 0.216), (0.066, 0.202), (0.07, 0.202), (0.07, 0.22), (0, 0.22)]
    along = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    for k in range(10):
        b.prism(c, 90, p["zinc"], matrix=Matrix.Translation((-30, -12.5 + 2.5 * k, 11.715)) @ along)
    b.done()


def around(axis_y, axis_z):
    """Texture coordinates for a duct along x: once around, and 1 m per tile. The face normal closes the seam."""
    def uv(c, n):
        a, f = math.atan2(c.y, c.x), math.atan2(n.y, n.x)
        while a - f > math.pi:
            a -= 2 * math.pi
        while a - f < -math.pi:
            a += 2 * math.pi
        return a / math.pi, c.z  # 2 units for 2.26 m
    return uv


def duct(p):
    skin = textured("duct_steel", "#A3A8AA", "coat", metal=1.0, rough=-0.06, normal="duct_normal", bump=1.0)
    b = Build("roof_duct", "ROOM_STATIC", 34)
    y, z, r = 9.75, 8.95, 0.36
    m = kit.frame((-29.2, y, z), (60, y, z))
    profile, at = [(0, 0), (r, 0)], 0.0
    while at < 86:  # 3 m lengths, joined by bands
        at += 3
        profile += [(r, at - 0.05), (r + 0.012, at - 0.045), (r + 0.012, at + 0.045), (r, at + 0.05)]
    profile += [(r, 88.2), (0, 88.2)]
    b.lathe(profile, skin, n=28, matrix=m, uv=around(y, z))
    for i in range(29):
        x = -27.7 + 3 * i
        b.lathe([(r + 0.002, 0), (r + 0.007, 0), (r + 0.007, 0.04), (r + 0.002, 0.04), (r + 0.002, 0)], p["zinc"], n=28, matrix=kit.frame((x, y, z), (x + 1, y, z)))
        for s in (-1, 1):
            b.box((x + 0.02, y + s * (r + 0.03), z), (0.04, 0.06, 0.03), p["zinc"])
            b.cyl((x + 0.02, y + s * (r + 0.045), z - 0.03), (x + 0.02, y + s * (r + 0.045), 11.75), 0.005, p["zinc"], n=5)
    for i in range(15):  # air comes out towards the hall, below the middle
        x = -27 + 6 * i + 1.5
        t = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(35), 4, "X")
        b.box((0, -r - 0.012, 0), (0.85, 0.06, 0.20), p["grey"], matrix=t, bevel=0.004, seg=1)
        b.box((0, -r - 0.040, 0), (0.79, 0.006, 0.15), p["hole"], matrix=t)
        for k in range(5):
            b.box((0, -r - 0.045, -0.06 + 0.03 * k), (0.79, 0.014, 0.003), p["grey"], matrix=t, rot=(0.5, 0, 0))
    b.done()


def sprinklers(p):
    red = textured("pipe_red", "#6E2B25", "coat")
    b = Build("sprinkler_pipes", "ROOM_STATIC", 35)
    z, main = 10.0, 5.2
    grey = p["zinc"]
    b.cyl((-29.5, main, z), (59.5, main, z), 0.045, grey, n=12)
    for i in range(29):  # couplings
        b.cyl((-27.06 + 3 * i, main, z), (-26.94 + 3 * i, main, z), 0.058, red, n=12)
    for x in range(-27, 58, 6):
        b.cyl((x, -12.5, z + 0.1), (x, 10.6, z + 0.1), 0.021, grey, n=8)
        b.cyl((x, main, z), (x, main, z + 0.1), 0.028, red, n=8)
        for k in range(7):
            y = -11.5 + 3.4 * k
            b.cyl((x, y, z + 0.1), (x, y, z - 0.02), 0.012, grey, n=6)
            b.cyl((x, y, z - 0.02), (x, y, z - 0.055), 0.010, p["steel"], n=6, r2=0.005)
            b.cyl((x, y, z - 0.058), (x, y, z - 0.062), 0.024, p["steel"], n=8)
        for y in (-10, 0, 10):
            b.cyl((x + 0.03, y, z + 0.1), (x + 0.03, y, 11.75), 0.005, p["zinc"], n=5)
    for x in range(-30, 61, 6):  # clamps under the trusses
        b.box((min(max(x, -29.7), 59.7), main, 10.12), (0.05, 0.13, 0.22), p["zinc"], bevel=0.004, seg=1)
    b.done()


def reel(p):
    """A spring reel: the cable goes down to where a hand reaches it."""
    b = Build("cable_reel_hanging", "PROPS_STATIC", 36)
    side = kit.frame((0, -0.075, 0), (0, 1, 0))
    b.lathe([(0, 0), (0.17, 0), (0.19, 0.012), (0.19, 0.030), (0.12, 0.036), (0.12, 0.114), (0.19, 0.120), (0.19, 0.138), (0.17, 0.150), (0, 0.150)], p["teal"], n=32, matrix=side)
    b.lathe([(0.121, 0.040), (0.160, 0.040), (0.160, 0.110), (0.121, 0.110)], p["rubber"], n=32, matrix=side)
    b.cyl((0, -0.10, 0), (0, 0.10, 0), 0.035, p["zinc"], n=16, bevel=0.004)
    for s in (-1, 1):
        b.box((0, s * 0.092, 0.13), (0.05, 0.006, 0.30), p["zinc"], bevel=0.002, seg=1)
    b.box((0, 0, 0.28), (0.05, 0.19, 0.008), p["zinc"], bevel=0.002, seg=1)
    b.tube([(0, 0, 0.28), (0, 0, 4.35)], 0.005, p["zinc"], n=6)
    b.tube([(0.150, 0, 0), (0.154, 0, -0.4), (0.150, 0.01, -2.4), (0.152, 0, -4.0)], 0.008, p["rubber"], n=8, smooth=2)
    b.lathe([(0, 0), (0.03, 0.012), (0.036, 0.04), (0.03, 0.07), (0, 0.082)], p["rubber"], n=16, matrix=Matrix.Translation((0.152, 0, -3.72)))
    b.box((0.152, 0, -4.06), (0.075, 0.075, 0.15), p["plastic"], bevel=0.010)
    b.box((0.152, -0.040, -4.07), (0.055, 0.010, 0.06), p["blue"], bevel=0.003)
    first = b.done(origin=(0, 0, 0))
    for i, (x, turn) in enumerate(((-10.2, 0.5), (24.6, -0.35), (37, 0.2))):
        kit.copy("cable_reel_hanging" if i == 0 else f"cable_reel_hanging_{i + 1}", "PROPS_STATIC", first, (x, 8.9, 7.15), (0, 0, turn))


def cover_material(name, tint, strength):
    n = Nodes(name)
    glow = n.mix(1, n.tex("lamp_cover", (1, 1), colour=True), tint, "MULTIPLY")
    m = n.set(Base_Color=(0.75, 0.75, 0.74, 1), Roughness=0.5)
    n.link(glow, n.bsdf.inputs["Emission Color"])
    n.bsdf.inputs["Emission Strength"].default_value = strength
    return m


def fitting(p, name, cover):
    """1.5 m, 12 cm wide. The origin is the middle of the lower side."""
    b = Build(name, "ROOM_STATIC", 37)
    body, half = 0.064, 0.735
    outline = [(-body, 0.045), (-body, 0.075), (-0.045, 0.098), (0.045, 0.098), (body, 0.075), (body, 0.045)]
    along = Matrix(((0, 0, 1, -half), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    b.prism(outline[::-1], 2 * half, p["pale"], matrix=along, ends=False)  # the caps hide its ends
    bm = bmesh.new()  # the frosted cover: a flat arch
    arc = [(-0.060 * math.cos(math.pi * i / 10), 0.047 - 0.047 * math.sin(math.pi * i / 10) ** 0.7) for i in range(11)]
    lines = [[bm.verts.new((x, y, z)) for y, z in arc] for x in (-half, half)]
    for i in range(10):
        bm.faces.new((lines[0][i], lines[1][i], lines[1][i + 1], lines[0][i + 1]))
    bm.normal_update()
    if sum(f.normal.z for f in bm.faces) > 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    b.add(bm, cover, closed=False, uv=lambda c, n: ((c.x + half) / (2 * half), (c.y / 0.060 + 1) / 2))
    cap = [(-0.066, 0.0), (0.066, 0.0), (0.068, 0.078), (0.047, 0.101), (-0.047, 0.101), (-0.068, 0.078)]
    for s in (-1, 1):
        b.prism(cap, 0.018, p["grey"], matrix=Matrix.Translation((s * (half + 0.006) - 0.009, 0, 0)) @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
        b.box((s * 0.52, 0, 0.103), (0.03, 0.05, 0.014), p["zinc"])
        b.lathe([(0.0022, 0), (0.0022, 4.125)], p["zinc"], n=3, matrix=Matrix.Translation((s * 0.52, 0, 0.105)), closed=False)
    b.tube([(0.30, 0, 0.095), (0.30, 0, 0.16), (0.42, 0.01, 0.30), (0.505, 0.01, 0.50), (0.512, 0.008, 4.23)], 0.0045, p["plastic"], n=3)
    return b.done()


def lights():
    """Two halves for each fitting, turned 40 degrees outwards, because a round cover also shines sideways.

    The floor has its own copy of each light, which shines the same but has no mirror image. The polished floor
    mirrored these invisible lights as pale blobs, much brighter than the lamp covers it should show.
    """
    kit.remove("block_light")
    here = bpy.data.collections["LIGHTS"]
    for o in [o for o in here.objects if o.name.startswith("lamp_")]:
        bpy.data.objects.remove(o)
    for name, kelvin in (("lamp_light", 5000), ("lamp_light_warm", 4000)):
        light = bpy.data.lights.get(name) or bpy.data.lights.new(name, "AREA")
        light.shape, light.size, light.size_y, light.energy = "RECTANGLE", 1.45, 0.07, 30
        light.use_temperature, light.temperature = True, kelvin
    lane = bpy.data.collections["LANE"]
    others = bpy.data.collections.get("lit_without_lane") or bpy.data.collections.new("lit_without_lane")
    if lane.name not in others.children:
        others.children.link(lane)
    others.collection_children[0].light_linking.link_state = "EXCLUDE"
    for y in ROWS:
        for x in COLUMNS:
            data = bpy.data.lights["lamp_light_warm" if (x, y) == WARM else "lamp_light"]
            for side, s in (("a", -1), ("b", 1)):
                for name, lit in ((f"lamp_{x}_{y}_{side}", others), (f"lamp_{x}_{y}_{side}_floor", lane)):
                    o = bpy.data.objects.new(name, data)
                    here.objects.link(o)
                    o.location, o.rotation_euler = (x, y + s * 0.045, 7.485), (s * math.radians(40), 0, 0)
                    o.light_linking.receiver_collection = lit
                    o.visible_glossy = lit is not lane
    view = bpy.context.scene.view_settings  # a camera in this hall is set to its lamps
    view.use_white_balance = True
    view.white_balance_temperature, view.white_balance_tint = 5050, 4


def build():
    kit.remove("block_roof", "block_ceiling_lights")
    p = palette()
    first = truss(p)
    for i, x in enumerate(range(-30, 61, 6)):
        kit.copy("roof_truss" if i == 0 else f"roof_truss_{i + 1:02d}", "ROOM_STATIC", first, (min(max(x, -29.8), 59.8), 0, 0))
    deck(p)
    duct(p)
    sprinklers(p)
    reel(p)
    white = fitting(p, "lamp_fitting", cover_material("lamp_cover", (1, 0.985, 0.96, 1), 14))
    warm = fitting(p, "lamp_fitting_warm", cover_material("lamp_cover_warm", (1, 0.72, 0.42, 1), 11))
    k = 0
    for y in ROWS:
        for x in COLUMNS:
            if (x, y) == WARM:
                warm.location = (x, y, 7.5)
                continue
            k += 1
            kit.copy("lamp_fitting" if k == 1 else f"lamp_fitting_{k:03d}", "ROOM_STATIC", white, (x, y, 7.5))
    lights()
    camera("REVIEW_ROOF", (9.0, -1.6, 5.9), (15.2, 6.4, 8.15), 26)
