"""G11: the wall display, 8.4 x 3.4 m. screen_face and status_bar are objects of their own, for the browser."""
import math

import kit
from kit import Build, Nodes, camera, flat, palette, textured
from mathutils import Matrix, Vector

X0, X1, Z0, Z1, FACE = 4.8, 13.2, 2.65, 6.05, 11.22
EDGE = 0.03


def face():
    """Ten panels with 1 mm between them. The texture runs over all of them, from 0 to 1."""
    n = Nodes("screen_face")
    picture = n.tex("screen_mission_2", colour=True)
    m = n.set(Base_Color=(0.012, 0.013, 0.014, 1), Roughness=0.25, Metallic=0.0)
    # Ten panels never age the same: each has its own brightness, as a vertex colour.
    paint = n.new("ShaderNodeVertexColor", layer_name="Color")
    n.link(n.mix(1, picture, paint.outputs[0], "MULTIPLY"), n.bsdf.inputs["Emission Color"])
    n.bsdf.inputs["Specular IOR Level"].default_value = 0.28  # a matt filter against reflections
    n.bsdf.inputs["Emission Strength"].default_value = 0.85
    b = Build("screen_face", "PROPS_STATIC", 111)
    w, h = (X1 - X0 - 2 * EDGE) / 5, (Z1 - Z0 - 2 * EDGE) / 2
    for i in range(5):
        for k in range(2):
            u, v = (i / 5, (i + 1) / 5), (k / 2, (k + 1) / 2)
            x, z = (X0 + EDGE + i * w + 0.0005, X0 + EDGE + (i + 1) * w - 0.0005), (Z0 + EDGE + k * h + 0.0005, Z0 + EDGE + (k + 1) * h - 0.0005)
            lean, turn = b.random.uniform(-0.0045, 0.0045), b.random.uniform(-0.0040, 0.0040)  # no two panels hang the same
            y = lambda px, pz: FACE + (px - 0.5) * turn + (pz - 0.5) * lean
            b.sheet([(x[0], y(0, 0), z[0]), (x[1], y(1, 0), z[0]), (x[1], y(1, 1), z[1]), (x[0], y(0, 1), z[1])], m,
                    uv=[(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])], tint=0.93 + 0.05 * b.random.random())
    return b.done(weighted=False)


def frame(p):
    alu = textured("screen_frame", "#25282A", "coat", rough=-0.04)
    b = Build("screen_frame", "PROPS_STATIC", 112)
    w, h = (X1 - X0 - 2 * EDGE) / 5, (Z1 - Z0 - 2 * EDGE) / 2
    for i in range(5):
        for k in range(2):  # the cabinets behind the panels
            b.span((X0 + EDGE + i * w + 0.002, X0 + EDGE + (i + 1) * w - 0.002), (FACE + 0.012, FACE + 0.075), (Z0 + EDGE + k * h + 0.002, Z0 + EDGE + (k + 1) * h - 0.002), p["plastic"])
    y = (FACE - 0.010, FACE + 0.080)
    b.span((X0, X1), y, (Z1 - EDGE, Z1), alu, bevel=0.003)
    b.span((X0, X1), y, (Z0, Z0 + EDGE), alu, bevel=0.003)
    for x in ((X0, X0 + EDGE), (X1 - EDGE, X1)):
        b.span(x, y, (Z0 + EDGE, Z1 - EDGE), alu, bevel=0.003)
    for s, x in ((-1, X0), (1, X1)):  # warm air leaves at the sides
        for k in range(2):
            for i in range(9):
                z = Z0 + 0.42 + 1.7 * k + 0.11 * i
                b.box((x + s * 0.0005, FACE + 0.040, z), (0.003, 0.045, 0.012), p["hole"])
        for z in (Z0 + 0.10, Z0 + 1.70, Z1 - 0.10):
            b.bolt((x, FACE + 0.035, z), (s, 0, 0), 0.006, p["zinc"], washer=False)
    # Four rails carry the panels. Two arms each hold a rail on the wall, above and below the cable tray.
    for x in (5.35, 7.75, 10.25, 12.65):
        b.span((x - 0.03, x + 0.03), (FACE + 0.080, FACE + 0.125), (Z0 - 0.14, Z1 + 0.05), p["zinc"], bevel=0.003)
        for z in (Z0 - 0.08, 5.80):
            b.span((x - 0.02, x + 0.02), (FACE + 0.12, 11.985), (z - 0.03, z + 0.03), p["zinc"], bevel=0.003)
            b.box((x, 11.982, z), (0.16, 0.012, 0.20), p["zinc"], bevel=0.002)
            for sx in (-0.05, 0.05):
                for sz in (-0.07, 0.07):
                    b.bolt((x + sx, 11.976, z + sz), (0, -1, 0), 0.008, p["zinc"])
            b.bolt((x + 0.03, FACE + 0.10, z), (1, 0, 0), 0.008, p["zinc"])
    # Power and data go to the tray at 5.5 m.
    for k, (r, mat) in enumerate(((0.012, "plastic"), (0.007, "blue"))):
        z = 4.62 - 0.07 * k
        b.cyl((X1, FACE + 0.040, z), (X1 + 0.045, FACE + 0.040, z), r * 1.9, p["dark"], n=14, bevel=0.003)
        b.tube([(X1 + 0.04, FACE + 0.040, z), (X1 + 0.13 + 0.03 * k, FACE + 0.045, z), (X1 + 0.20 + 0.03 * k, FACE + 0.07, z + 0.22), (X1 + 0.22 + 0.03 * k, FACE + 0.13, 5.30), (X1 + 0.24, 11.40 + 0.03 * k, 5.60), (X1 + 0.40, 11.43 + 0.03 * k, 5.53), (X1 + 1.2, 11.43 + 0.03 * k, 5.515)], r, p[mat], n=8, smooth=2)
    # Holder of the light bar.
    b.span((X0 + 0.05, X1 - 0.05), (FACE + 0.004, FACE + 0.050), (Z0 - 0.075, Z0 - 0.022), alu, bevel=0.003)
    for i in range(6):
        x = X0 + 0.35 + i * (X1 - X0 - 0.7) / 5
        b.box((x, FACE + 0.045, Z0 - 0.02), (0.05, 0.03, 0.05), alu, bevel=0.002)
    return b.done()


def bar():
    b = Build("status_bar", "PROPS_STATIC", 113)
    glow = flat("status_bar", (0.74, 0.80, 0.84), 0.35, emit=0.62)
    long = (X1 - X0 - 0.16) / 5
    for i in range(5):  # five covers, 3 mm apart
        b.span((X0 + 0.08 + i * long + 0.0015, X0 + 0.08 + (i + 1) * long - 0.0015), (FACE - 0.006, FACE + 0.010), (Z0 - 0.066, Z0 - 0.031), glow, bevel=0.008, seg=3)
    return b.done()


def build():
    kit.remove("block_screen")
    p = palette()
    face()
    frame(p)
    bar()
    camera("REVIEW_SCREEN", (14.9, 5.9, 2.0), (10.6, 11.4, 4.15), 27)
