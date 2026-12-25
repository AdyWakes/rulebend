"""G13: the observation room behind the back wall, with its walkway and stair. Somebody has just left it."""
import math

import bpy
import kit
from kit import Build, Nodes, camera, flat, linear, palette, text_mesh
from mathutils import Matrix, Vector

X0, X1, Y0, Y1, FLOOR, TOP = -6.0, 0.0, 12.13, 15.13, 2.3, 5.05
SILL, HEAD = 3.05, 4.85


def path(points, r, steps=5):
    """The points with round corners of radius r."""
    pts = [Vector(p) for p in points]
    out = [pts[0]]
    for a, p, c in zip(pts, pts[1:], pts[2:]):
        u, v = (a - p), (c - p)
        k = min(r, u.length * 0.49, v.length * 0.49)
        s, e = p + u.normalized() * k, p + v.normalized() * k
        for i in range(steps + 1):
            t = i / steps
            out.append((1 - t) ** 2 * s + 2 * t * (1 - t) * p + t * t * e)
    return out + [pts[-1]]


def glass():
    """See-through with a slight green, and it reflects at low angles. In glTF it becomes a blended material."""
    n = Nodes("window_glass")
    n.tree.nodes.remove(n.bsdf)
    clear = n.new("ShaderNodeBsdfTransparent")
    clear.inputs[0].default_value = (0.80, 0.90, 0.85, 1)
    shine = n.new("ShaderNodeBsdfGlossy")
    shine.inputs["Roughness"].default_value = 0.02
    f = n.new("ShaderNodeFresnel")
    f.inputs[0].default_value = 1.5
    m = n.new("ShaderNodeMixShader")
    n.link(n.math("MULTIPLY", f.outputs[0], 1.5, clamp=True), m.inputs[0])  # two faces reflect
    n.link(clear.outputs[0], m.inputs[1])
    n.link(shine.outputs[0], m.inputs[2])
    n.link(m.outputs[0], n.out.inputs[0])
    n.material.surface_render_method = "BLENDED"
    return n.material


def colours():
    p = palette()
    p.update(plaster=flat("room_wall", "#DCDAD4", 0.85), carpet=flat("room_carpet", "#454B52", 0.95), wood=flat("room_wood", "#A08E78", 0.45),
             fabric=flat("room_fabric", "#2C3B44", 0.95), paper=flat("room_paper", "#E6E3DA", 0.8), cork=flat("room_board", "#A39A8A", 0.9),
             ceiling=flat("room_ceiling", "#D8D6CF", 0.9), jacket=flat("room_jacket", "#4C5A52", 0.95), mug=flat("room_mug", "#C9D3D6", 0.25),
             coffee=flat("room_coffee", "#2A1A10", 0.2), lamp=flat("room_lamp", (1.0, 0.60, 0.30), 0.5, emit=5.0), panel=flat("room_panel", (1.0, 0.66, 0.36), 0.5, emit=3.2))
    return p


def shell(p):
    b = Build("room_shell", "ROOM_STATIC", 131)
    t = 0.1
    b.span((X0 - t, X1 + t), (Y0 - 0.05, Y1 + t), (FLOOR - 0.15, FLOOR), p["carpet"])
    b.span((X0 - t, X1 + t), (Y0 - 0.05, Y1 + t), (TOP, TOP + 0.15), p["ceiling"])
    for x in ((X0 - t, X0), (X1, X1 + t)):
        b.span(x, (Y0 - 0.05, Y1 + t), (FLOOR, TOP), p["plaster"])
    # The back wall has a door, at the left. It stands open, and the corridor behind it is dark.
    d0, d1, dz = -5.55, -4.65, FLOOR + 2.05
    b.span((X0, d0), (Y1, Y1 + t), (FLOOR, TOP), p["plaster"])
    b.span((d1, X1), (Y1, Y1 + t), (FLOOR, TOP), p["plaster"])
    b.span((d0, d1), (Y1, Y1 + t), (dz, TOP), p["plaster"])
    b.span((d0 - 0.4, d1 + 0.4), (Y1 + 0.9, Y1 + 0.95), (FLOOR, TOP), p["plaster"])
    b.span((d0 - 0.4, d1 + 0.4), (Y1 + t, Y1 + 0.9), (FLOOR - 0.05, FLOOR), p["carpet"])
    for x in ((d0 - 0.06, d0), (d1, d1 + 0.06)):
        b.span(x, (Y1 - 0.02, Y1 + t + 0.02), (FLOOR, dz + 0.06), p["dark"], bevel=0.003)
    b.span((d0, d1), (Y1 - 0.02, Y1 + t + 0.02), (dz, dz + 0.06), p["dark"], bevel=0.003)
    leaf = Matrix.Translation((d0 + 0.01, Y1 - 0.02, 0)) @ Matrix.Rotation(-math.radians(38), 4, "Z")
    b.box(((d1 - d0) / 2 - 0.01, 0, (FLOOR + dz) / 2), (d1 - d0 - 0.03, 0.04, dz - FLOOR - 0.02), p["pale"], bevel=0.003, matrix=leaf)
    b.cyl((0.80, -0.02, FLOOR + 1.02), (0.80, -0.07, FLOOR + 1.02), 0.010, p["zinc"], n=10, matrix=leaf)
    b.cyl((0.81, -0.07, FLOOR + 1.02), (0.69, -0.07, FLOOR + 1.02), 0.010, p["zinc"], n=10, matrix=leaf)
    b.span((X0, X1), (Y0 - 0.05, Y0), (FLOOR, SILL - 0.02), p["plaster"])
    b.span((X0, X1), (Y0 - 0.05, Y0), (HEAD + 0.02, TOP), p["plaster"])
    for y, x in ((Y1 - 0.012, (d1 + 0.06, X1)),):
        b.span(x, (y, y + 0.012), (FLOOR, FLOOR + 0.08), p["dark"])
    for i in range(1, 5):  # joints of the ceiling tiles
        x = X0 + 1.2 * i
        b.span((x - 0.01, x + 0.01), (Y0, Y1), (TOP - 0.006, TOP + 0.01), p["paper"])
    b.span((-3.75, -2.25), (13.15, 13.75), (TOP - 0.03, TOP + 0.01), p["paper"], bevel=0.004)
    b.span((-3.71, -2.29), (13.19, 13.71), (TOP - 0.034, TOP - 0.02), p["panel"])
    b.done()
    name = "light_room"
    light = bpy.data.lights.get(name) or bpy.data.lights.new(name, "AREA")
    light.shape, light.size, light.size_y, light.energy = "RECTANGLE", 1.40, 0.50, 120
    light.use_temperature, light.temperature = True, 3500
    obj = bpy.data.objects.get(name) or bpy.data.objects.new(name, light)
    if obj.name not in bpy.data.collections["LIGHTS"].all_objects:
        bpy.data.collections["LIGHTS"].objects.link(obj)
    obj.location = (-3.0, 13.45, TOP - 0.04)
    obj.visible_glossy = False  # the panel is what reflects. Twice was so bright that it hid the 2 on the floor


def window(p):
    b = Build("window_frame", "ROOM_STATIC", 132)
    y = (11.955, 12.13)
    for z in ((SILL - 0.04, SILL + 0.05), (HEAD - 0.05, HEAD + 0.04)):
        b.span((X0 - 0.03, X1 + 0.03), y, z, p["dark"], bevel=0.004)
    posts = (X0, X0 + 2, X0 + 4, X1)
    for i, x in enumerate(posts):
        half = 0.035 if 0 < i < 3 else 0.17
        b.span((x - half, x + half), (y[0] + 0.004, y[1]), (SILL + 0.05, HEAD - 0.05), p["dark"], bevel=0.004)
    b.span((X0 - 0.03, X1 + 0.03), (11.90, 11.97), (SILL - 0.062, SILL - 0.04), p["dark"], bevel=0.004)  # drip sill
    panes = []
    for i in range(3):
        a = posts[i] + (0.17 if i == 0 else 0.035)
        c = posts[i + 1] - (0.17 if i == 2 else 0.035)
        panes.append((a, c))
        for x in ((a, a + 0.012), (c - 0.012, c)):  # rubber around each pane
            b.span(x, (12.015, 12.065), (SILL + 0.05, HEAD - 0.05), p["rubber"])
        for z in ((SILL + 0.05, SILL + 0.062), (HEAD - 0.062, HEAD - 0.05)):
            b.span((a, c), (12.015, 12.065), z, p["rubber"])
    b.done()
    g = Build("window_glass", "ROOM_STATIC", 133)
    m = glass()
    for a, c in panes:
        g.sheet([(a, 12.04, SILL + 0.05), (c, 12.04, SILL + 0.05), (c, 12.04, HEAD - 0.05), (a, 12.04, HEAD - 0.05)], m,
                uv=[(0, 0), (1, 0), (1, 1), (0, 1)], tint=1)
    g.done(weighted=False)


def monitor(b, p, x, y, z, turn, picture=None):
    m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, "Z")
    b.box((0, 0, 0.008), (0.24, 0.18, 0.016), p["plastic"], bevel=0.005, matrix=m)
    b.box((0, -0.045, 0.16), (0.055, 0.020, 0.30), p["plastic"], bevel=0.005, matrix=m)
    b.box((0, 0, 0.36), (0.62, 0.026, 0.37), p["plastic"], bevel=0.006, matrix=m)
    b.box((0, -0.026, 0.34), (0.34, 0.035, 0.20), p["plastic"], bevel=0.012, matrix=m)
    for i in range(5):  # vents at the back
        b.box((0, -0.0445, 0.40 - 0.018 * i), (0.20, 0.003, 0.006), p["hole"], matrix=m)
    b.sheet([(0.30, 0.0136, 0.185), (-0.30, 0.0136, 0.185), (-0.30, 0.0136, 0.535), (0.30, 0.0136, 0.535)], picture, matrix=m,
            uv=[(0, 0), (1, 0), (1, 1), (0, 1)], tint=1)


def chair(b, p, x, y, turn, jacket=False):
    m = Matrix.Translation((x, y, FLOOR)) @ Matrix.Rotation(math.radians(turn), 4, "Z")
    for i in range(5):
        a = 2 * math.pi * i / 5 + 0.3
        c, s = math.cos(a), math.sin(a)
        b.tube([(0.03 * c, 0.03 * s, 0.10), (0.30 * c, 0.30 * s, 0.075)], 0.018, p["plastic"], n=6, matrix=m)
        b.cyl((0.30 * c - 0.022 * s, 0.30 * s + 0.022 * c, 0.03), (0.30 * c + 0.022 * s, 0.30 * s - 0.022 * c, 0.03), 0.03, p["plastic"], n=12, matrix=m)
    b.cyl((0, 0, 0.09), (0, 0, 0.42), 0.026, p["zinc"], n=12, matrix=m)
    b.box((0, 0, 0.47), (0.48, 0.47, 0.085), p["fabric"], bevel=0.035, seg=3, matrix=m)
    b.tube([(0, -0.10, 0.42), (0, -0.27, 0.45), (0, -0.29, 0.75)], 0.018, p["plastic"], n=6, smooth=1, matrix=m)
    b.box((0, -0.25, 0.83), (0.45, 0.07, 0.52), p["fabric"], bevel=0.033, seg=3, rot=(0.12, 0, 0), matrix=m)
    for s in (-1, 1):
        b.tube([(s * 0.24, 0.02, 0.45), (s * 0.29, 0.02, 0.50), (s * 0.29, 0.02, 0.66)], 0.014, p["plastic"], n=6, matrix=m)
        b.box((s * 0.29, 0.02, 0.675), (0.055, 0.26, 0.03), p["plastic"], bevel=0.012, matrix=m)
    if jacket:
        body = [(-0.25, 0), (0.25, 0), (0.265, 0.40), (0.20, 0.49), (0.07, 0.535), (-0.07, 0.535), (-0.20, 0.49), (-0.265, 0.40)]
        b.prism(body, 0.13, p["jacket"], matrix=m @ Matrix.Translation((0, -0.215, 0.585)) @ Matrix.Rotation(math.pi / 2 + 0.1, 4, "X"), bevel=0.045, seg=3)
        b.tube([(-0.10, -0.20, 1.10), (-0.09, -0.31, 1.13), (0.09, -0.31, 1.13), (0.10, -0.20, 1.10)], 0.022, p["jacket"], n=8, smooth=2, matrix=m)  # collar
        for s in (-1, 1):
            b.tube([(s * 0.21, -0.28, 1.06), (s * 0.27, -0.29, 0.92), (s * 0.255, -0.30, 0.66), (s * 0.24, -0.27, 0.50)], 0.05, p["jacket"], n=8, smooth=1, matrix=m)


def furniture(p):
    b = Build("room_furniture", "PROPS_STATIC", 134)
    top = FLOOR + 0.75
    desk = (12.22, 12.97)
    b.span((-5.75, -0.25), desk, (top - 0.03, top), p["wood"], bevel=0.004)
    for x in (-5.65, -3.9, -2.1, -0.35):
        for y in (desk[0] + 0.06, desk[1] - 0.06):
            b.box((x, y, FLOOR + 0.36), (0.05, 0.05, 0.72), p["dark"], bevel=0.004)
        b.span((x - 0.02, x + 0.02), (desk[0] + 0.08, desk[1] - 0.08), (top - 0.08, top - 0.03), p["dark"])
    n = Nodes("room_screen")
    n.link(n.tex("screen_mission_2", colour=True), n.bsdf.inputs["Emission Color"])
    n.bsdf.inputs["Emission Strength"].default_value = 1.4
    picture = n.set(Base_Color=(0.01, 0.01, 0.012), Roughness=0.25)
    # Two look away from the window and two stand sideways, so a little of their light shows.
    for x, y, turn in ((-4.95, 12.45, 118), (-4.05, 12.42, 6), (-3.30, 12.40, -5), (-1.15, 12.50, 128)):
        monitor(b, p, x, y, top, turn, picture)
    chair(b, p, -3.75, 13.45, 172, jacket=True)
    chair(b, p, -1.55, 13.75, 235)
    # Shelf on the back wall.
    y = (Y1 - 0.30, Y1)
    for z in (3.35, 3.78, 4.21, 4.62):
        b.span((-1.95, -0.25), y, (z - 0.012, z + 0.012), p["wood"], bevel=0.003)
    for x in (-1.95, -1.10, -0.25):
        b.span((x - 0.012, x + 0.012), y, (3.32, 4.64), p["wood"], bevel=0.003)
    for z in (3.362, 3.792, 4.222):
        for x0, x1 in ((-1.92, -1.13), (-1.07, -0.28)):
            x = x0
            while x < x1 - 0.10:
                w = b.random.choice((0.055, 0.075, 0.075))
                if b.random.random() < 0.80:
                    h, mat = b.random.uniform(0.29, 0.32), p[b.random.choice(("teal", "grey", "grey", "blue", "white", "dark"))]
                    lean = -0.16 if b.random.random() < 0.12 else 0
                    b.box((x + w / 2, Y1 - 0.15, z + h / 2 + abs(lean) * 0.02), (w - 0.003, 0.26, h), mat, bevel=0.003, seg=1, rot=(0, lean, 0))
                    b.box((x + w / 2, Y1 - 0.2805, z + h * 0.66), (w * 0.62, 0.002, 0.09), p["paper"], rot=(0, lean, 0))
                x += w
    # A board with papers. They hang a little crooked, and one corner is loose.
    b.span((-4.35, -2.35), (Y1 - 0.025, Y1), (3.45, 4.70), p["zinc"], bevel=0.004)
    b.span((-4.31, -2.39), (Y1 - 0.028, Y1 - 0.02), (3.49, 4.66), p["cork"])
    for x, z, w, h, kind in ((-4.08, 4.36, 0.21, 0.30, 0), (-3.80, 4.40, 0.21, 0.30, 1), (-3.36, 4.33, 0.60, 0.42, 2), (-2.72, 4.38, 0.30, 0.21, 0), (-2.60, 4.06, 0.21, 0.30, 1),
                             (-4.05, 3.92, 0.30, 0.21, 1), (-3.66, 3.86, 0.21, 0.30, 0), (-3.30, 3.80, 0.21, 0.30, 0), (-2.92, 3.86, 0.21, 0.30, 1), (-2.60, 3.70, 0.12, 0.12, 0)):
        m = Matrix.Translation((x, Y1 - 0.031, z)) @ Matrix.Rotation(b.random.gauss(0, 0.03), 4, "Y")
        b.box((0, 0, 0), (w, 0.002, h), p["paper"], matrix=m)
        b.cyl((0, -0.001, h / 2 - 0.018), (0, -0.012, h / 2 - 0.018), 0.008, p["red" if kind == 1 else "blue"], n=10, matrix=m)
        if kind == 2:  # a drawing of the lane, with a braking curve
            b.tube([(-0.25, -0.003, -0.15), (-0.12, -0.003, 0.10), (0.05, -0.003, 0.02), (0.25, -0.003, -0.14)], 0.004, p["red"], n=4, smooth=2, matrix=m)
            for a, c in (((-0.26, -0.16), (0.27, -0.16)), ((-0.26, -0.16), (-0.26, 0.15))):
                b.tube([(a[0], -0.002, a[1]), (c[0], -0.002, c[1])], 0.003, p["ink"], n=4, matrix=m)
        else:
            for i in range(int(h / 0.035) - 2):
                long = w * b.random.uniform(0.45, 0.78)
                b.box((-(w * 0.78 - long) / 2, -0.0015, h / 2 - 0.055 - i * 0.032), (long, 0.0015, 0.008), p["ink" if kind else "dark"], matrix=m)
    b.done()

    b = Build("room_things", "PROPS_STATIC", 135)
    # A white board on the side wall: a car, its braking distance, and a few lines of sums.
    m = Matrix(((0, 0, 1, X0 + 0.02), (1, 0, 0, 13.60), (0, 1, 0, 3.98), (0, 0, 0, 1)))
    b.box((0, 0, -0.006), (1.50, 1.00, 0.026), p["zinc"], bevel=0.004, matrix=m)
    b.box((0, 0, 0.006), (1.45, 0.95, 0.008), p["white"], matrix=m)
    b.box((0, -0.50, 0.035), (0.70, 0.015, 0.06), p["zinc"], bevel=0.003, matrix=m)
    for x, mat in ((-0.2, "red"), (0.0, "ink"), (0.12, "blue")):
        b.cyl((x, -0.485, 0.04), (x + 0.10, -0.485, 0.04), 0.007, p[mat], n=8, matrix=m)
    pen = lambda pts, mat, smooth=1: b.tube([(x, y, 0.011) for x, y in pts], 0.004, p[mat], n=4, smooth=smooth, matrix=m)
    pen([(-0.62, -0.05), (-0.62, 0.02), (-0.52, 0.03), (-0.47, 0.09), (-0.36, 0.09), (-0.31, 0.02), (-0.27, 0.01), (-0.27, -0.05), (-0.62, -0.05)], "red")
    pen([(-0.66, -0.07), (0.62, -0.07)], "ink", 0)
    pen([(-0.25, -0.13), (0.45, -0.13)], "blue", 0)
    pen([(0.41, -0.10), (0.45, -0.13), (0.41, -0.16)], "blue", 0)
    for y0, long in ((0.34, 0.55), (0.25, 0.42), (0.16, 0.30)):
        pen([(-0.05 + i * 0.03, y0 + (0.018 if i % 2 else -0.018) * b.random.random()) for i in range(int(long / 0.03))], "ink", 1)
    # Each screen has two cables that go behind the desk.
    for x, y in ((-4.95, 12.45), (-4.05, 12.42), (-3.30, 12.40), (-1.15, 12.50)):
        for s in (-0.03, 0.03):
            b.tube([(x + s, y - 0.05, top + 0.27), (x + s * 2, y - 0.12, top + 0.14), (x + s * 3, 12.24, top + 0.02), (x + s * 3, 12.205, top - 0.20)], 0.004, p["plastic"], n=6, smooth=2)
    # Keyboards and a mouse.
    for x, turn in ((-3.68, 0.05), (-1.60, 0.5)):
        m = Matrix.Translation((x, 12.80, top)) @ Matrix.Rotation(turn, 4, "Z")
        b.box((0, 0, 0.010), (0.44, 0.13, 0.018), p["plastic"], bevel=0.004, matrix=m)
        b.box((0.30, 0.0, 0.014), (0.06, 0.10, 0.028), p["plastic"], bevel=0.013, matrix=m)
    # The lamp is still on.
    x, y = -2.35, 12.42
    b.cyl((x, y, top), (x, y, top + 0.025), 0.085, p["teal"], n=24, bevel=0.006)
    b.tube([(x, y, top + 0.02), (x - 0.04, y, top + 0.32), (x + 0.02, y, top + 0.36)], 0.009, p["zinc"], n=8, smooth=1)
    b.tube([(x + 0.00, y, top + 0.35), (x + 0.26, y + 0.03, top + 0.52)], 0.009, p["zinc"], n=8)
    m = kit.frame((x + 0.27, y + 0.03, top + 0.54), (x + 0.36, y + 0.06, top + 0.36))
    b.lathe([(0.0, 0.0), (0.030, 0.0), (0.045, 0.03), (0.085, 0.13), (0.079, 0.13), (0.040, 0.035), (0.0, 0.03)], p["teal"], n=24, matrix=m)
    b.lathe([(0.0, 0.055), (0.026, 0.07), (0.030, 0.09), (0.018, 0.112), (0.0, 0.118)], p["lamp"], n=16, matrix=m)
    # A mug, still half full.
    x, y = -2.78, 12.40
    b.lathe([(0, 0), (0.038, 0), (0.042, 0.005), (0.042, 0.095), (0.038, 0.095), (0.037, 0.05)], p["mug"], n=24, matrix=Matrix.Translation((x, y, top)), closed=False)
    b.lathe([(0.0375, 0.052), (0, 0.052)], p["coffee"], n=24, matrix=Matrix.Translation((x, y, top)), closed=False)
    b.tube([(x + 0.040, y, top + 0.075), (x + 0.075, y, top + 0.075), (x + 0.075, y, top + 0.025), (x + 0.040, y, top + 0.025)], 0.006, p["mug"], n=8, smooth=2)
    # Folders in a pile, an open book and its pen.
    z = top
    for i, mat in enumerate(("teal", "grey", "blue", "white")):
        h = (0.05, 0.035, 0.05, 0.02)[i]
        b.box((-0.72, 12.50, z + h / 2), (0.32, 0.27, h - 0.002), p[mat], bevel=0.004, rot=(0, 0, (0.05, -0.12, 0.10, 0.4)[i]))
        z += h
    for s in (-1, 1):
        b.box((-2.70 + s * 0.108, 12.78, top + 0.008), (0.21, 0.29, 0.012), p["paper"], bevel=0.003, rot=(0, s * 0.03, 0))
    b.cyl((-2.62, 12.72, top + 0.021), (-2.52, 12.82, top + 0.021), 0.005, p["red"], n=8)
    b.done()


def grating(b, p, x, y, z, gap=0.042, along="y"):
    """Bearing bars on edge, with thin rods across them. Their ends lie in the frame, and the rods between the bars."""
    (a, c), (e, f) = (x, y) if along == "y" else (y, x)
    n = max(2, round((c - a) / gap))
    for i in range(n + 1):
        k = a + (c - a) * i / n
        lim = ((k - 0.002, k + 0.002), (e, f)) if along == "y" else ((e, f), (k - 0.002, k + 0.002))
        b.slat(lim[0], lim[1], (z - 0.03, z), p["zinc"], along)
    rods = max(2, round((f - e) / 0.12))
    for i in range(rods + 1):
        k = e + 0.01 + (f - e - 0.02) * i / rods
        lim = ((a, c), (k - 0.003, k + 0.003)) if along == "y" else ((k - 0.003, k + 0.003), (a, c))
        b.slat(lim[0], lim[1], (z - 0.008, z - 0.001), p["zinc"], "x" if along == "y" else "y", bottom=False)


def outside(p):
    out, wall = 10.72, 11.60  # the columns stand behind y = 11.65
    left, right = -6.25, 0.25
    b = Build("walkway", "PROPS_STATIC", 136)
    for x0, x1 in ((left, -4.13), (-4.12, -1.99), (-1.98, right)):  # three mats
        grating(b, p, (x0 + 0.055, x1 - 0.004) if x0 == left else (x0 + 0.004, x1 - (0.055 if x1 == right else 0.004)), (out + 0.055, wall - 0.01), FLOOR)
    grating(b, p, (-5.80, -0.20), (wall + 0.05, 11.95), FLOOR)
    # Channels around the deck: a web and two flanges each.
    for y, s in ((out, 1), (wall, 1)):
        b.span((left, right), (y, y + 0.008), (FLOOR - 0.16, FLOOR), p["beam"], bevel=0.002)
        for z in (FLOOR - 0.16, FLOOR - 0.04):
            b.span((left, right), (y, y + 0.05), (z, z + 0.008), p["beam"], bevel=0.002)
    for x in (left, -4.125, -1.985, right - 0.05):
        b.span((x, x + 0.05), (out + 0.008, wall), (FLOOR - 0.16, FLOOR - 0.032), p["beam"], bevel=0.002)
    b.span((-5.80, -0.20), (11.95, 11.99), (FLOOR - 0.10, FLOOR), p["beam"], bevel=0.002)
    # Four posts on the floor, and brackets on the columns.
    for x in (left + 0.06, -4.10, -1.96, right - 0.06):
        b.box((x, out + 0.06, (FLOOR - 0.16) / 2 + 0.006), (0.08, 0.08, FLOOR - 0.172), p["beam"], bevel=0.006)
        b.box((x, out + 0.06, 0.006), (0.18, 0.18, 0.012), p["beam"], bevel=0.003)
        for sx in (-1, 1):
            for sy in (-1, 1):
                b.far_bolt((x + sx * 0.065, out + 0.06 + sy * 0.065, 0.012), (0, 0, 1), 0.009, p["zinc"])
        b.tube([(x, out + 0.09, FLOOR - 0.60), (x, out + 0.46, FLOOR - 0.165)], 0.018, p["beam"], n=8)
    for x in (-6, 0):
        b.box((x, 11.63, FLOOR - 0.10), (0.20, 0.045, 0.24), p["beam"], bevel=0.003)
        for sx in (-0.07, 0.07):
            for z in (FLOOR - 0.18, FLOOR - 0.02):
                b.far_bolt((x + sx, 11.606, z), (0, -1, 0), 0.009, p["zinc"])

    # The stair: 12 steps of 192 mm, 250 mm deep, down along the wall.
    rise, go, n = FLOOR / 12, 0.25, 12
    foot = left - go * (n - 1) - 0.10
    slope = Vector((-go, 0, -rise)).normalized()
    for y in (out, wall - 0.008):
        a = Vector((left + 0.02, y, FLOOR - 0.02))
        long = (FLOOR - 0.06) / -slope.z
        c = a + slope * long
        up = Vector((slope.z, 0, -slope.x)) * 0.20  # the stringer is 20 cm deep
        if up.z > 0:
            up = -up
        outline = [(a.x, a.z + 0.02), (a.x, a.z - 0.25), (c.x + 0.14, 0.012), (c.x - 0.14, 0.012), (c.x - 0.02, c.z + 0.12)]
        b.prism([(q[0], q[1]) for q in outline], 0.008, p["beam"], matrix=Matrix(((1, 0, 0, 0), (0, 0, 1, y), (0, 1, 0, 0), (0, 0, 0, 1))), bevel=0.0015, seg=1)
        b.box((c.x + 0.0, y + 0.004, 0.006), (0.34, 0.12, 0.012), p["beam"], bevel=0.003)
        for s in (-0.12, 0.12):
            b.far_bolt((c.x + s, y - 0.030, 0.012), (0, 0, 1), 0.009, p["zinc"])
    for i in range(1, n):
        z, x = FLOOR - rise * i, left - go * (i - 1)
        grating(b, p, (x - go - 0.02, x + 0.0), (out + 0.012, wall - 0.012), z, gap=0.045, along="x")
        b.span((x - go - 0.03, x - go + 0.03), (out + 0.012, wall - 0.012), (z - 0.004, z + 0.002), p["steel"], bevel=0.001)  # nosing, polished by shoes
        for y in (out + 0.010, wall - 0.016):
            b.span((x - go - 0.02, x), (y, y + 0.006), (z - 0.05, z), p["zinc"])
    b.done()

    b = Build("walkway_railing", "PROPS_STATIC", 137)
    r, y = 0.0213, out - 0.012
    down = lambda t, h: (left - 0.12 + slope.x * t, y, FLOOR + h + slope.z * t)
    end = 3.35
    for h, x_end in ((1.10, 0.0), (0.58, 0.02)):
        line = [down(end, h), (left - 0.12, y, FLOOR + h), (right - 0.02, y, FLOOR + h), (right - 0.02, 11.62, FLOOR + h)]
        if h > 1:  # the hand rail bends down to the floor at its lower end
            p0 = down(end, h)
            low = down(end, 0.58)  # and comes back as the middle rail, so no sleeve gets caught
            line = [low, (p0[0] - 0.17, y, low[2] - 0.13), (p0[0] - 0.17, y, p0[2] - 0.13)] + line
        b.tube(path(line, 0.11), r if h > 1 else 0.0168, p["teal"], n=12)
    for x in (-6.22, -4.72, -3.2, -1.7, -0.25):
        b.cyl((x, y, FLOOR - 0.12), (x, y, FLOOR + 1.10), r, p["teal"], n=12)
        b.box((x, y + 0.008, FLOOR - 0.08), (0.09, 0.012, 0.13), p["teal"], bevel=0.002)
        for z in (FLOOR - 0.12, FLOOR - 0.04):
            b.far_bolt((x + 0.030, y + 0.002, z), (0, -1, 0), 0.007, p["zinc"])
            b.far_bolt((x - 0.030, y + 0.002, z), (0, -1, 0), 0.007, p["zinc"])
    for t in (0.95, 2.15, 3.35):
        q = down(t, 0)
        b.cyl((q[0], y, q[2] - 0.12), (q[0], y, q[2] + 1.10), r, p["teal"], n=12)
        b.box((q[0], y + 0.006, q[2] - 0.10), (0.07, 0.014, 0.12), p["teal"], bevel=0.002)
    b.span((left, right), (out - 0.006, out), (FLOOR + 0.005, FLOOR + 0.105), p["teal"], bevel=0.002)  # toe board
    # Hand rail on the wall side of the stair.
    w = 11.72
    b.tube(path([(left - 0.02, w + 0.24, FLOOR + 0.98), (left - 0.02, w, FLOOR + 0.98), (left - 0.12, w, FLOOR + 0.94)] + [(left - 0.12 + slope.x * end, w, FLOOR + 0.94 + slope.z * end), (left - 0.12 + slope.x * end, w + 0.24, FLOOR + 0.94 + slope.z * end)], 0.07), r, p["teal"], n=12)
    for t in (0.9, 2.3):
        x, z = left - 0.12 + slope.x * t, FLOOR + 0.94 + slope.z * t
        b.tube(path([(x, w, z - 0.015), (x, w, z - 0.08), (x, 11.985, z - 0.08)], 0.04, 3), 0.008, p["zinc"], n=8)
        b.cyl((x, 11.965, z - 0.08), (x, 11.99, z - 0.08), 0.035, p["zinc"], n=16)
    b.done()


def build():
    p = colours()
    kit.remove("block_window")
    shell(p)
    window(p)
    furniture(p)
    outside(p)
    camera("REVIEW_ROOM", (-0.4, 8.9, 3.95), (-3.35, 13.0, 3.55), 24)
    camera("REVIEW_STAIR", (-11.6, 5.6, 1.7), (-5.6, 11.4, 2.35), 26)
