"""G8: glass, lamps and the inside of the car. g06_new_body.py calls these parts, so a full build has them too.

To rebuild only the new car inside art/source/car.blend (SKIN.npz comes from g06_surface.py):
  blender -b art/source/car.blend --python-exit-code 1 --python art/tools/build/g08_inside.py -- SKIN.npz
"""
import math
import os
import sys

import bmesh
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import g06_surface as g  # noqa: E402
import kit  # noqa: E402
from kit import Build, text_mesh  # noqa: E402

FLIP = np.array([-1.0, -1.0, 1.0])  # (u, v, z) to (x, y, z)


def tone(colour):
    """A colour for `tint`. The materials of the inside get all their colours this way, so that two are enough."""
    return tuple(v / 0.85 for v in kit.linear(colour))


LINING, SEAT, SIDE, DASH, TRIM, DARK, CARPET = (tone(c) for c in ("#E2DFD7", "#C6D0D8", "#7F8B95", "#74797D", "#B9BCBB", "#2F3234", "#4A4F54"))
BELT, BAR, BOX, STRAP, WHITE, RED = (tone(c) for c in ("#6E7377", "#D5D8D6", "#C3C7C8", "#1F4650", "#E4E3DE", "#9C2A20"))


# -- materials -----------------------------------------------------------------------------------------------
def see_through(name, tint, edge=None, dirt=False):
    """Thin glass or clear plastic for one of its faces: it colours what is behind it, and mirrors more at flat angles.
    edge: its colour where one looks along it. dirt: takes the map car_glass."""
    n = kit.Nodes(name)
    n.tree.nodes.remove(n.bsdf)
    clear, shine, angle, mix = n.new("ShaderNodeBsdfTransparent"), n.new("ShaderNodeBsdfGlossy"), n.new("ShaderNodeFresnel"), n.new("ShaderNodeMixShader")
    colour = (*tint, 1)
    if edge:
        face = n.new("ShaderNodeLayerWeight")
        face.inputs[0].default_value = 0.35
        colour = n.mix(face.outputs["Facing"], colour, (*edge, 1))
    if dirt:  # light comes in without a tint. The pane is only a colour for the eye, otherwise the inside gets dark twice
        ray = n.new("ShaderNodeLightPath")
        colour = n.mix(ray.outputs["Is Shadow Ray"], colour, (1, 1, 1, 1))
    n.put(clear.inputs[0], colour)
    shine.inputs["Color"].default_value = (1, 1, 1, 1)
    shine.inputs["Roughness"].default_value = 0.02
    # The node turns the number over on the back of a face, as if light left solid glass there, and becomes a full mirror.
    # A thin pane never does that, so the back gets the number turned over once more.
    n.put(angle.inputs["IOR"], n.math("ADD", n.math("MULTIPLY", n.new("ShaderNodeNewGeometry").outputs["Backfacing"], 1 / 1.5 - 1.5), 1.5))
    n.link(angle.outputs[0], mix.inputs[0])
    n.link(clear.outputs[0], mix.inputs[1])
    n.link(shine.outputs[0], mix.inputs[2])
    end = mix.outputs[0]
    if dirt:
        film, both = n.new("ShaderNodeBsdfDiffuse"), n.new("ShaderNodeMixShader")
        film.inputs[0].default_value = (0.55, 0.54, 0.51, 1)
        n.link(n.split(n.tex("car_glass"))[0], both.inputs[0])
        n.link(end, both.inputs[1])
        n.link(film.outputs[0], both.inputs[2])
        end = both.outputs[0]
    n.link(end, n.out.inputs[0])
    n.material.surface_render_method = "BLENDED"
    n.material.diffuse_color = (*tint, 0.4)
    return n.material


def frit():
    import bpy
    n = kit.Nodes("car_frit")
    t = n.new("ShaderNodeTexImage", image=kit.image("car_frit", True))
    n.link(n.new("ShaderNodeUVMap", uv_map="UVMap").outputs[0], t.inputs[0])
    n.link(t.outputs[0], n.bsdf.inputs["Base Color"])
    n.link(t.outputs[1], n.bsdf.inputs["Alpha"])
    n.bsdf.inputs["Roughness"].default_value = 0.35
    assert bpy.data.images["car_frit"].channels == 4
    return n.material


def materials(m):
    flat = kit.flat
    # Two faces of 6% each make a pane of 12%. Seen from the side it is greener.
    m["glass"] = see_through("car_glass", (0.932, 0.945, 0.938), edge=(0.86, 0.935, 0.895), dirt=True)
    m["clear"] = see_through("car_lens_clear", (0.97, 0.975, 0.975))
    m["amber_clear"] = see_through("car_lens_blinker", (1.0, 0.60, 0.10))
    m["amber"] = see_through("car_lens_amber", (0.98, 0.36, 0.03))
    m["red"] = see_through("car_lens_red", (0.86, 0.030, 0.018))
    m["frit"] = frit()
    m["housing"] = flat("car_lamp_housing", "#D9DBDC", 0.30, metal=1.0)
    m["housing_dark"] = flat("car_lamp_housing_dark", "#33373A", 0.42)
    m["chrome"] = flat("car_chrome", "#EEF0F1", 0.06, metal=1.0)
    m["bulb"] = flat("car_bulb", "#F1F3F4", 0.12, coat=1.0)
    m["inside"] = kit.textured("car_inside", None, "coat", rough=0.18, bump=0.10)
    m["cloth"] = kit.textured("car_cloth", None, "coat", rough=0.48, bump=0.30, normal="rubber_normal")
    m["light"] = flat("car_film_light", (1.0, 0.96, 0.90), 0.4, emit=9.0)
    m["green"] = flat("car_data_lamp", (0.10, 1.0, 0.25), 0.4, emit=7.0)
    return m


# -- glass ---------------------------------------------------------------------------------------------------
def look_at(cells):
    """The outer edge of a set of quads, as pairs of points."""
    return np.array(g.border(cells))


def pane(glass, trim, f, points, cells, name, m, facing):
    """Two faces, 4 mm apart, with the ground edge between them. The windscreen and the hatch have a black dotted border inside."""
    used = np.unique(cells)
    n = np.zeros_like(points)
    n[used] = g.normals(f, points[used])
    u, v, z = points.T
    if name == "windscreen":
        uv = np.stack([(-v + 0.70) / 2.80, (z - 0.92) / 0.84], -1)
    elif name == "door_glass" and v[used].mean() > 0:
        uv = np.stack([0.5 + (u - 1.30) / 2.40, (z - 0.92) / 0.84], -1)
    elif name == "hatch_glass":
        uv = np.stack([(-v + 0.70) / 2.80, 0.5 + (z - 0.92) / 0.84], -1)
    else:
        uv = np.stack([0.5 + (u - 1.30) / 4.60, 0.5 + (z - 0.92) / 0.84], -1)
    out = facing(points, cells, n)
    glass.add(points - 0.003 * n, out, m["glass"], n, uv=uv)
    glass.add(points - 0.007 * n, out[:, ::-1], m["glass"], -n, uv=uv)
    a, b = look_at(out).T
    k = np.arange(len(a))
    ring = np.concatenate([points[a] - 0.003 * n[a], points[b] - 0.003 * n[b], points[b] - 0.007 * n[b], points[a] - 0.007 * n[a]])
    glass.add(ring, np.stack([k, k + len(a), k + 2 * len(a), k + 3 * len(a)], -1), m["glass"], uv=np.full((len(ring), 2), 0.75))
    if name not in ("windscreen", "hatch_glass"):
        return
    p, _ = g.strip(f, points, cells, [(0.026, -0.0085), (0.076, -0.0085)])
    k = len(p) // 2
    a, b = p[:k], p[k:]
    nxt = (np.arange(k) + 1) % k
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(a[nxt] - a, axis=1))])
    along *= max(1, round(along[-1] / 0.040)) / along[-1]
    q = np.concatenate([a, a[nxt], b[nxt], b])
    i = np.arange(k)
    uv = np.concatenate([np.stack([s, 0 * s + h], -1) for s, h in ((along[:-1], 0.0), (along[1:], 0.0), (along[1:], 1.0), (along[:-1], 1.0))])
    trim.add(q, np.stack([i, i + k, i + 2 * k, i + 3 * k], -1), m["frit"], uv=uv)
    if name == "hatch_glass":  # the wires that warm it
        for h in np.linspace(1.045, 1.245, 8):
            s = np.linspace(-0.44, 0.44, 11) * (1 - 0.35 * (h - 1.045))
            c = g.from_back(f, np.abs(s), h + 0 * s) * 1.0
            normal = g.normals(f, c)
            c[:, 1] *= np.sign(s + 1e-9)
            normal[:, 1] *= np.sign(s + 1e-9)
            rows = np.concatenate([c - 0.0082 * normal + (0, 0, d) for d in (-0.0011, 0.0011)])
            i = np.arange(10)
            trim.add(rows, np.stack([i, i + 1, i + 12, i + 11], -1), m["dark"])


# -- lamps ---------------------------------------------------------------------------------------------------
def slats(shell, curve, normal, move, near, far, thick, mat):
    """A thin fin that stands behind a lens and follows its curve. move: the direction of its thickness."""
    rows = [curve + normal * d + np.asarray(move) * t for d, t in ((far, thick), (near, thick), (near, -thick), (far, -thick))]
    k, p = len(curve), np.concatenate(rows)
    i = np.arange(k - 1)
    shell.add(p, np.concatenate([np.stack([r * k + i, r * k + i + 1, (r + 1) * k + i + 1, (r + 1) * k + i], -1) for r in range(3)]), mat)


def chamber(shell, f, points, cells, depth, facing, back, wall, rim=0.0014):
    """The box behind a lens: a wall along its edge and a back that has the shape of the lens."""
    p, q = g.strip(f, points, cells, [(rim, -0.006), (rim + 0.004, -depth)])
    shell.add(p, q, wall)
    used = np.unique(cells)
    n = np.zeros_like(points)
    n[used] = g.normals(f, points[used])
    shell.add(points - depth * n, facing(points, cells, n), back, n)


def lamp(shell, f, points, piece, sub, name, m, facing):
    side = np.sign(points[np.unique(piece)][:, 1].mean())
    turn = np.array([1, side, 1])
    if name == "lamp":
        # A deep dark box with two bowls in it (see `bowls`), and a shallow bright one for the indicator
        chamber(shell, f, points, piece[~sub], 0.088, facing, m["housing_dark"], m["housing_dark"])
        chamber(shell, f, points, piece[sub], 0.034, facing, m["housing"], m["housing"], rim=0.0008)
        for z in (0.522, 0.543, 0.627, 0.648):
            v = np.linspace(0.384, 0.668, 9)
            c = g.from_front(f, v, 0 * v + z)
            slats(shell, c * turn, g.normals(f, c) * turn, (0, 0, 1), -0.060, -0.088, 0.0012, m["housing_dark"])
        for a in np.linspace(47.4, 52.2, 5):  # the inside of the amber lens is ribbed
            z = np.linspace(0.514, 0.652, 5)
            c = g.around(f, a + 0 * z, z)
            n = g.normals(f, c)
            t = np.cross(n, (0, 0, 1)) * turn
            slats(shell, c * turn, n * turn, t, -0.003, -0.007, 0.0010, m["clear"])
        return
    chamber(shell, f, points, piece, 0.036, facing, m["housing"], m["housing"])
    for z in (0.653, 0.667, 0.681, 0.706, 0.724, 0.742, 0.760, 0.778, 0.796, 0.814, 0.832):
        a = np.linspace(43.0, 55.0, 9)
        c = g.around(f, a, z + 0 * a, True)
        slats(shell, c * turn, g.normals(f, c) * turn, (0, 0, 1), -0.003, -0.011, 0.0016, m["amber" if z < 0.69 else "red"])


def bowls(b, m):
    """Two chrome bowls on each side, 7 cm deep, each with a bulb and a small shield in front of it."""
    for s in (-1, 1):
        for v, r in ((0.455, 0.064), (0.590, 0.060)):
            c = g.from_front(g.body, [v], [0.585])[0]
            at = Matrix.Translation((-c[0] - 0.018, s * c[1], c[2])) @ Matrix.Rotation(math.radians(90), 4, "Y")
            t = np.linspace(0.14, 1, 9)
            b.lathe([(r * k, -0.066 * (1 - k * k)) for k in t], m["chrome"], n=32, matrix=at, closed=False)
            b.lathe([(r, 0.0), (r * 1.035, 0.0035), (r * 1.08, 0.0020), (r * 1.09, -0.006)], m["housing"], n=32, matrix=at, closed=False)
            b.lathe([(r * 1.09, -0.006), (r * 0.95, -0.030), (r * 0.40, -0.068)], m["housing_dark"], n=20, matrix=at, closed=False)
            b.lathe([(r * 0.14, -0.064), (0.0125, -0.060), (0.0125, -0.054), (0.0, -0.054)], m["dark"], n=14, matrix=at, closed=False)
            b.lathe([(0.0075, -0.055), (0.0080, -0.034), (0.0060, -0.029)], m["bulb"], n=12, matrix=at, closed=False)
            b.lathe([(0.0100, -0.034), (0.0105, -0.026), (0.0070, -0.0215), (0.0, -0.0205)], m["chrome"], n=14, matrix=at, closed=False)
        c = g.around(g.body, [50.0], [0.585])[0]
        n = g.normals(g.body, c[None])[0]
        at = c - 0.034 * n
        b.lathe([(0.013, 0.0), (0.012, 0.004), (0.0075, 0.006), (0.0090, 0.014), (0.0060, 0.021), (0.0, 0.023)], m["bulb"], n=12, closed=False,
                matrix=kit.frame((-at[0], s * at[1], at[2]), (-at[0] - n[0], s * (at[1] + n[1]), at[2] + n[2])))


def plates(b, m):
    """An invented number in a black holder, in front and behind."""
    # The rear one follows the slope of the tailgate, and stands clear of its bulge.
    high, low = g.from_back(g.body, [0.0, 0.0], [0.715, 0.605]) * FLIP
    up = Vector(high - low).normalized()
    out = Vector((0, -1, 0)).cross(up)
    v, z = np.meshgrid(np.linspace(0, 0.232, 7), np.linspace(0.600, 0.720, 7))
    skin = g.from_back(g.body, v.ravel(), z.ravel()) * FLIP
    far = max(Vector(q - low).dot(out) for q in skin)
    middle = Vector((high + low) / 2) + out * (far - Vector((high - low) / 2).dot(out) + 0.0042)
    front = Matrix(((0, 0, 1, 0.0025), (1, 0, 0, 0), (0, 1, 0, 0.447), (0, 0, 0, 1)))
    rear = Matrix(((0, up.x, out.x, middle.x), (-1, up.y, out.y, middle.y), (0, up.z, out.z, middle.z), (0, 0, 0, 1)))
    for at in (front, rear):
        b.box((0, 0, -0.0015), (0.462, 0.118, 0.005), m["plastic"], 0.0022, 1, matrix=at)
        b.box((0, 0, 0.0005), (0.440, 0.096, 0.004), m["plate"], 0.0012, 1, matrix=at)
        b.add(text_mesh("TEST 07", 0.060), m["seal"], at @ Matrix.Translation((0, 0, 0.0029)), closed=False)
        b.box((0, -0.0535, 0.0022), (0.440, 0.008, 0.0050), m["plastic"], 0.0012, 1, matrix=at)  # the clip along the lower edge
        for x in (-0.196, 0.196):
            b.lathe([(0.0055, 0.0), (0.0045, 0.0014), (0.0, 0.0018)], m["steel"], n=8, matrix=at @ Matrix.Translation((x, 0.034, 0.0025)), closed=False)


def underbody(b, m):
    """Simple, but not empty: exhaust, tank, beams and the two axles, for a camera close to the floor."""
    from g06_new_body import blob
    pipe = [(-0.70, -0.10, 0.262), (-1.05, -0.16, 0.212), (-2.55, -0.16, 0.212), (-2.95, -0.33, 0.236), (-3.42, -0.33, 0.236)]
    b.tube(pipe, 0.021, m["steel"], n=8, smooth=1)
    b.cyl((-1.35, -0.16, 0.212), (-1.78, -0.16, 0.212), 0.042, m["steel"], n=14, bevel=0.012)
    b.add(blob((0.44, 0.24, 0.120), 3.2, 3), m["steel"], Matrix.Translation((-3.60, -0.35, 0.244)))
    b.tube([(-3.78, -0.42, 0.240), (-3.86, -0.46, 0.236), (-3.93, -0.46, 0.236)], 0.0195, m["steel"], n=8)
    b.add(blob((0.46, 0.62, 0.080), 4.0, 3), m["dark"], Matrix.Translation((-2.70, 0.22, 0.216)))
    for y in (-0.52, 0.52):
        b.span((-2.80, -1.20), (y - 0.035, y + 0.035), (0.204, 0.228), m["dark"], bevel=0.004, seg=1)
    b.span((-1.30, -1.20), (-0.70, 0.70), (0.206, 0.228), m["dark"], bevel=0.004, seg=1)
    b.cyl((-3.25, -0.70, 0.285), (-3.25, 0.70, 0.285), 0.030, m["dark"], n=12)
    b.cyl((-0.75, -0.66, 0.300), (-0.75, 0.66, 0.300), 0.017, m["steel"], n=10)
    b.span((-0.98, -0.62), (-0.36, 0.36), (0.200, 0.226), m["dark"], bevel=0.006, seg=1)
    for s in (-1, 1):
        b.tube([(-0.66, s * 0.30, 0.225), (-0.75, s * 0.68, 0.235), (-0.98, s * 0.32, 0.225)], 0.016, m["dark"], n=6)


# -- the inside ----------------------------------------------------------------------------------------------
def net(b, p, quads, mat, tint, towards):
    """Quads through points. Every face looks to the side of `towards` (one direction per point)."""
    p, quads, towards = np.asarray(p, float), np.asarray(quads), np.asarray(towards, float)
    d = np.cross(p[quads[:, 2]] - p[quads[:, 0]], p[quads[:, 3]] - p[quads[:, 1]])
    quads = np.where((d * towards[quads].mean(1)).sum(1)[:, None] < 0, quads[:, ::-1], quads)
    bm = bmesh.new()
    vs = [bm.verts.new(q) for q in p]
    for q in quads.tolist():
        bm.faces.new([vs[i] for i in q])
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    b.add(bm, mat, closed=False, tint=tint)


def grid(rows, cols):
    i, k = np.meshgrid(np.arange(cols - 1), np.arange(rows - 1))
    a = (k * cols + i).ravel()
    return np.stack([a, a + 1, a + cols + 1, a + cols], -1)


def ribbon(b, points, up, width, mat, tint, closed=False):
    """A flat strap with two sides. up: the direction of its width."""
    p, up = np.asarray(points, float), np.asarray(up, float)
    if closed:
        p = np.concatenate([p, p[:1]])
    k = len(p)
    d = np.gradient(p, axis=0)
    if closed:
        d[0] = d[-1] = d[0] + d[-1]
    n = np.cross(d, up)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    for s in (1, -1):
        net(b, np.concatenate([p + n * 0.0006 * s - up * width / 2, p + n * 0.0006 * s + up * width / 2]), grid(2, k), mat, tint, np.concatenate([n, n]) * s)


def lining(b, parts, m):
    """Roof lining, and the covers of all pillars: the panels themselves, 2 cm further in, with a border back to the window."""
    for points, cells, labels in parts:
        for names, depth in ((("side", "door", "tailgate"), 0.020), (("roof",), 0.027)):
            here = cells[np.isin(labels, names)]
            here = here[(points[here][:, :, 2] > 0.9285).all(1)] if len(here) else here
            if not len(here):
                continue
            used = np.unique(here)
            n = np.zeros_like(points)
            n[used] = g.normals(g.body, points[used])
            net(b, (points - depth * n) * FLIP, here, m["inside"], LINING, -n * FLIP)
            a, c = look_at(here).T
            k = np.arange(len(a))
            wall = np.concatenate([points[a] - 0.0125 * n[a], points[c] - 0.0125 * n[c], points[c] - depth * n[c], points[a] - depth * n[a]]) * FLIP
            out = np.cross(points[c] - points[a], n[a]) * FLIP  # away from the panel
            net(b, wall, np.stack([k, k + len(a), k + 2 * len(a), k + 3 * len(a)], -1), m["inside"], LINING, np.tile(out, (4, 1)))


def door_panels(b, m):
    """A moulded panel with a cloth middle, a ledge below the window, armrest, handle, winder and speaker."""
    from g06_new_body import blob
    for s in (-1, 1):  # -1 is the right side
        for u0, u1, low, front in ((1.165, 2.425, 0.335, True), (2.455, 3.500, 0.520, False)):
            u = np.linspace(u0, u1, 9)
            bands = [(low, 0.066), (low + 0.012, 0.074), (0.575, 0.074), (0.585, 0.062), (0.770, 0.062), (0.780, 0.074), (0.900, 0.070), (0.921, 0.058), (0.926, 0.014)]
            ps, ns = [], []
            for z, depth in bands:
                c = g.from_side(g.body, u, 0 * u + min(z, 0.915))
                n = g.normals(g.body, c) * (0, 1, 0)
                n[:, 1] = 1
                c = c - depth * n
                c[:, 2] = z
                ps.append(c * (-1, s, 1))
                ns.append(np.tile((0, -s, 0.6), (len(u), 1)))
            for lo, hi, mat, tint in ((0, 3, m["inside"], TRIM), (3, 5, m["cloth"], SIDE), (5, 9, m["inside"], TRIM)):
                net(b, np.concatenate(ps[lo:hi + (1 if hi < 9 else 0)]), grid(len(ps[lo:hi + (1 if hi < 9 else 0)]), 9), mat, tint, np.concatenate(ns[lo:hi + (1 if hi < 9 else 0)]))
            if not front:
                continue
            y = lambda uu, z: s * (float(g.from_side(g.body, [uu], [z])[0][1]) - 0.074)
            b.add(blob((0.44, 0.060, 0.050), 4, 3), m["inside"], Matrix.Translation((-2.02, y(2.02, 0.70) - s * 0.022, 0.690)), tint=DASH)
            b.add(blob((0.115, 0.012, 0.045), 4, 2), m["inside"], Matrix.Translation((-1.60, y(1.60, 0.80) - s * 0.002, 0.822)), tint=DARK)
            b.box((-1.60, y(1.60, 0.80) - s * 0.010, 0.822), (0.075, 0.008, 0.014), m["steel"], 0.003, 1)
            at = Vector((-1.78, y(1.78, 0.62) - s * 0.004, 0.640))
            b.cyl(at, at + Vector((0, -s * 0.022, 0)), 0.016, m["inside"], n=12, tint=DARK)
            b.tube([at + Vector((0, -s * 0.020, 0)), at + Vector((-0.10, -s * 0.026, 0.035))], 0.007, m["inside"], n=6, tint=DARK)
            b.cyl(at + Vector((-0.10, -s * 0.024, 0.035)), at + Vector((-0.10, -s * 0.054, 0.035)), 0.010, m["inside"], n=10, tint=DARK)
            c = Vector((-1.42, y(1.42, 0.46) + s * 0.004, 0.455))
            b.lathe([(0.078, 0.0), (0.076, 0.008), (0.066, 0.009), (0.060, 0.004), (0.020, 0.0), (0.0, 0.004)], m["inside"], n=20, matrix=kit.frame(c, c + Vector((0, -s, 0))), closed=False, tint=DARK)


def dashboard(b, m):
    from g06_new_body import blob
    across = Matrix.Translation((0, 0.70, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    pad = [(-1.10, 0.786), (-1.625, 0.786), (-1.630, 0.828), (-1.612, 0.856), (-1.565, 0.876), (-1.42, 0.891), (-1.24, 0.898), (-1.095, 0.893), (-1.062, 0.830)]
    low = [(-1.12, 0.780), (-1.598, 0.780), (-1.606, 0.720), (-1.585, 0.630), (-1.530, 0.560), (-1.20, 0.545)]
    for outline, tint in ((pad[::-1], DASH), (low[::-1], TRIM)):
        b.prism(outline, 1.40, m["inside"], matrix=across, bevel=0.008, seg=2, tint=tint)
    # Instruments under a hood, in front of the driver on the left
    b.add(blob((0.235, 0.360, 0.080), 3.2, 4), m["inside"], Matrix.Translation((-1.500, 0.36, 0.903)), tint=DASH)
    face = kit.frame((-1.617, 0.36, 0.884), (-2.617, 0.36, 1.03)) @ Matrix.Rotation(math.pi / 2, 4, "Z")
    b.box((0, 0, 0), (0.072, 0.300, 0.012), m["inside"], 0.005, 2, matrix=face, tint=DARK)
    for y in (-0.072, 0.072):
        at = face @ Matrix.Translation((0, y, 0.0064))
        b.lathe([(0.0315, 0.0), (0.0310, 0.0022), (0.0280, 0.0022), (0.0275, 0.0004)], m["steel"], n=20, matrix=at, closed=False)
        for k in range(9):
            t = math.radians(-120 + 30 * k)
            b.box((0.0235 * math.cos(t), 0.0235 * math.sin(t), 0.0006), (0.006, 0.0016, 0.0008), m["inside"], matrix=at @ Matrix.Rotation(0, 4, "Z"), tint=WHITE)
        b.box((0.008, 0.003, 0.0012), (0.026, 0.0018, 0.0008), m["inside"], matrix=at @ Matrix.Rotation(0.8, 4, "Z"), tint=RED)
    # Air vents, radio and three knobs in the middle
    for y in (-0.60, -0.075, 0.075, 0.60):
        b.box((-1.629, y, 0.826), (0.012, 0.118, 0.052), m["inside"], 0.004, 1, tint=DARK)
        for z in (0.812, 0.826, 0.840):
            b.box((-1.636, y, z), (0.006, 0.104, 0.003), m["inside"], rot=(0, 0.4, 0), tint=TRIM)
    b.box((-1.600, 0, 0.660), (0.060, 0.245, 0.230), m["inside"], 0.010, 2, tint=DASH)
    b.box((-1.632, 0, 0.722), (0.006, 0.185, 0.056), m["inside"], 0.002, 1, tint=DARK)
    b.box((-1.636, 0.0, 0.733), (0.002, 0.090, 0.018), m["inside"], tint=tone("#5F7F78"))
    for y in (-0.074, 0.074):
        b.cyl((-1.634, y, 0.722), (-1.646, y, 0.722), 0.011, m["inside"], n=12, bevel=0.002, tint=TRIM)
    for y in (-0.072, 0.0, 0.072):
        b.cyl((-1.628, y, 0.622), (-1.650, y, 0.622), 0.019, m["inside"], n=14, bevel=0.004, tint=DARK)
    # Glove box
    b.box((-1.600, -0.415, 0.690), (0.018, 0.420, 0.135), m["inside"], 0.006, 2, rot=(0, 0.10, 0), tint=TRIM)
    b.box((-1.612, -0.415, 0.735), (0.012, 0.085, 0.018), m["inside"], 0.004, 1, tint=DARK)
    # Steering wheel, its column and two stalks
    at = Matrix.Translation((-1.735, 0.36, 0.850)) @ Matrix.Rotation(math.radians(-64), 4, "Y")
    b.lathe([(0.178 + 0.0145 * math.cos(t), 0.0145 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 9)], m["inside"], n=32, matrix=at, closed=False, tint=DARK)
    b.add(blob((0.135, 0.150, 0.050), 3.0, 3), m["inside"], at @ Matrix.Translation((0, 0, -0.010)), tint=DASH)
    for t in (0.2, math.pi - 0.2, -math.pi / 2):
        b.box((0.114, 0, -0.008), (0.120, 0.036, 0.013), m["inside"], 0.004, 1, matrix=at @ Matrix.Rotation(t + math.pi / 2, 4, "Z"), tint=DASH)
    b.cyl(at @ Vector((0, 0, -0.03)), at @ Vector((0, 0, -0.20)), 0.034, m["inside"], n=14, tint=DASH)
    for s in (-1, 1):
        b.tube([at @ Vector((0, s * 0.03, -0.055)), at @ Vector((0.015, s * 0.150, -0.045))], 0.006, m["inside"], n=6, tint=DARK)
    for y in (0.24, 0.34, 0.46):
        b.box((-1.42, y, 0.415), (0.012, 0.050, 0.065), m["inside"], 0.004, 1, rot=(0, 0.5, 0), tint=DARK)
        b.box((-1.38, y, 0.480), (0.010, 0.014, 0.14), m["inside"], rot=(0, 0.5, 0), tint=DARK)


def floor(b, m):
    from g06_new_body import blob
    b.span((-2.80, -1.16), (-0.74, 0.74), (0.300, 0.330), m["cloth"], bevel=0.01, seg=1, tint=CARPET)
    b.span((-3.72, -2.78), (-0.60, 0.60), (0.300, 0.330), m["cloth"], bevel=0.01, seg=1, tint=CARPET)
    b.span((-1.26, -1.16), (-0.72, 0.72), (0.33, 0.80), m["cloth"], tint=CARPET)
    b.span((-2.74, -1.40), (-0.105, 0.105), (0.32, 0.455), m["cloth"], bevel=0.035, seg=2, tint=CARPET)
    b.span((-2.12, -1.52), (-0.085, 0.085), (0.44, 0.490), m["inside"], bevel=0.012, seg=2, tint=DASH)
    # Gear lever in its gaiter, and the hand brake
    b.lathe([(0.052, 0.0), (0.046, 0.012), (0.024, 0.055), (0.012, 0.075)], m["inside"], n=12, matrix=Matrix.Translation((-1.74, 0, 0.488)), closed=False, tint=DARK)
    b.cyl((-1.74, 0, 0.555), (-1.765, 0, 0.665), 0.006, m["steel"], n=8)
    b.add(blob((0.042, 0.042, 0.052), 2.4, 3), m["inside"], Matrix.Translation((-1.77, 0, 0.685)), tint=DARK)
    b.tube([(-2.08, 0.045, 0.490), (-1.90, 0.045, 0.545)], 0.012, m["inside"], n=8, tint=DARK)
    # The cover of the boot, seen through the hatch and the rear side windows
    shelf = [(-3.360, -0.620), (-3.360, 0.620), (-3.700, 0.600), (-3.815, 0.480), (-3.830, 0.0), (-3.815, -0.480), (-3.700, -0.600)]
    b.prism(shelf[::-1], 0.016, m["cloth"], matrix=Matrix.Translation((0, 0, 0.900)), bevel=0.004, seg=1, tint=CARPET)


def pads(b, at, sizes, gap, mat, tint, along):
    """Padding from several cushions, so that a real seam runs between them. sizes: lengths along the axis `along`."""
    from g06_new_body import blob
    where = -(sum(sizes[1]) + gap * (len(sizes[1]) - 1)) / 2
    for long in sizes[1]:
        size, place = list(sizes[0]), [0, 0, 0]
        size[along], place[along] = long + 0.010, where + long / 2
        b.add(blob(size, 4.2, 3), mat, at @ Matrix.Translation(place), tint=tint)
        where += long + gap


def seats(b, m):
    from g06_new_body import blob
    cloth = m["cloth"]
    for y in (-0.36, 0.36):
        sit = Matrix.Translation((-2.08, y, 0.500)) @ Matrix.Rotation(-0.10, 4, "Y")
        lean = Matrix.Translation((-2.405, y, 0.800)) @ Matrix.Rotation(-0.30, 4, "Y")
        pads(b, sit, ((0, 0.300, 0.150), (0.225, 0.265)), 0.004, cloth, SEAT, 0)
        pads(b, lean @ Matrix.Translation((0.004, 0, 0)), ((0.120, 0.290, 0), (0.200, 0.190, 0.200)), 0.004, cloth, SEAT, 2)
        b.add(blob((0.105, 0.440, 0.600), 4.0, 3), m["inside"], lean @ Matrix.Translation((-0.036, 0, -0.005)), tint=DASH)  # the shell at the back
        for s in (-1, 1):
            b.add(blob((0.520, 0.105, 0.190), 3.4, 3), cloth, sit @ Matrix.Translation((0, s * 0.196, 0.008)), tint=SIDE)
            b.add(blob((0.165, 0.105, 0.585), 3.4, 3), cloth, lean @ Matrix.Translation((0.018, s * 0.192, -0.020)), tint=SIDE)
            b.cyl(lean @ Vector((-0.012, s * 0.058, 0.28)), lean @ Vector((-0.012, s * 0.058, 0.36)), 0.0060, m["steel"], n=8)
            b.box((-2.08, y + s * 0.17, 0.350), (0.46, 0.030, 0.040), m["steel"], 0.004, 1)
        b.add(blob((0.100, 0.270, 0.165), 3.2, 4), cloth, Matrix.Translation((-2.535, y, 1.150)) @ Matrix.Rotation(-0.22, 4, "Y"), tint=SEAT)
        b.span((-2.32, -1.88), (y - 0.19, y + 0.19), (0.365, 0.430), m["inside"], bevel=0.01, seg=1, tint=DARK)
    for y in (-0.30, 0.30):
        b.add(blob((0.500, 0.590, 0.180), 4.2, 4), cloth, Matrix.Translation((-2.98, y, 0.530)), tint=SEAT)
        lean = Matrix.Translation((-3.270, y, 0.800)) @ Matrix.Rotation(-0.32, 4, "Y")
        pads(b, lean, ((0.150, 0.590, 0), (0.18, 0.18, 0.18)), 0.004, cloth, SEAT, 2)
        b.add(blob((0.085, 0.250, 0.130), 3.2, 3), cloth, Matrix.Translation((-3.385, y, 1.125)) @ Matrix.Rotation(-0.25, 4, "Y"), tint=SIDE)
        for s in (-1, 1):
            b.cyl((-3.358, y + s * 0.055, 1.020), (-3.380, y + s * 0.055, 1.090), 0.0055, m["steel"], n=6)


def belts(b, m):
    from g06_new_body import blob
    for s in (-1, 1):  # they hang on the pillars behind the doors
        pillar = lambda z, d: s * (float(g.from_side(g.body, [2.425], [z])[0][1]) - d)
        points = [(-2.425, pillar(z, d), z) for z, d in ((1.165, 0.034), (1.00, 0.036), (0.915, 0.082), (0.70, 0.084), (0.42, 0.084))]
        ribbon(b, points, (1, 0, 0), 0.046, m["cloth"], BELT)
        b.box((-2.425, pillar(1.165, 0.031), 1.172), (0.075, 0.014, 0.030), m["inside"], 0.005, 2, tint=DARK)
        b.box((-2.425, pillar(0.86, 0.088), 0.860), (0.060, 0.006, 0.036), m["steel"], 0.002, 1)  # the tongue
        y = s * 0.130
        b.box((-2.27, y, 0.545), (0.016, 0.020, 0.13), m["inside"], 0.004, 1, rot=(0, -0.25, 0), tint=DARK)
        b.box((-2.285, y, 0.620), (0.030, 0.034, 0.060), m["inside"], 0.006, 1, rot=(0, -0.25, 0), tint=DARK)
        b.box((-2.292, y, 0.6515), (0.018, 0.024, 0.006), m["inside"], 0.002, 1, rot=(0, -0.25, 0), tint=RED)
    b.add(blob((0.012, 0.012, 0.012), 2, 1), m["inside"], Matrix.Translation((-2.5, 0, 0.40)), tint=DARK)


def round_path(points, r, steps=4):
    """The points with round corners."""
    pts = [Vector(p) for p in points]
    out = [pts[0]]
    for a, p, c in zip(pts, pts[1:], pts[2:]):
        u, v = a - p, c - p
        k = min(r, u.length * 0.49, v.length * 0.49)
        s, e = p + u.normalized() * k, p + v.normalized() * k
        out += [(1 - t) ** 2 * s + 2 * t * (1 - t) * p + t * t * e for t in (i / steps for i in range(steps + 1))]
    return out + [pts[-1]]


def equipment(b, m):
    """What makes it a test car: a roll bar, and a data box strapped to the passenger seat."""
    x, r = -2.665, 0.0190
    hoop = [(x, -0.640, 0.335), (x, -0.640, 0.920), (x, -0.555, 1.235), (x, -0.420, 1.318), (x, 0.420, 1.318), (x, 0.555, 1.235), (x, 0.640, 0.920), (x, 0.640, 0.335)]
    b.tube(round_path(hoop, 0.10), r, m["inside"], n=12, tint=BAR)
    b.cyl((x, -0.640, 0.900), (x, 0.640, 0.900), r * 0.9, m["inside"], n=12, tint=BAR)
    b.cyl((x, 0.520, 1.262), (x, -0.625, 0.400), r * 0.9, m["inside"], n=12, tint=BAR)
    for s in (-1, 1):
        b.cyl((x, s * 0.500, 1.285), (-3.480, s * 0.560, 0.800), r * 0.9, m["inside"], n=12, tint=BAR)
        b.box((x, s * 0.640, 0.336), (0.120, 0.120, 0.008), m["inside"], 0.002, 1, tint=BAR)
        for k in range(4):
            b.far_bolt((x + (0.042 if k % 2 else -0.042), s * 0.640 + (0.042 if k < 2 else -0.042), 0.340), (0, 0, 1), 0.007, m["steel"])
    lean = Matrix.Translation((-2.405, -0.36, 0.800)) @ Matrix.Rotation(-0.30, 4, "Y")
    box = lean @ Matrix.Translation((0.162, 0, 0.030))
    b.box((0, 0, 0), (0.160, 0.290, 0.400), m["inside"], 0.010, 2, matrix=box, tint=BOX)
    for k in range(9):  # cooling fins on both sides
        for s in (-1, 1):
            b.box((-0.056 + 0.014 * k, s * 0.149, 0), (0.004, 0.012, 0.34), m["inside"], matrix=box, tint=BOX)
    b.box((0.0815, 0, 0.085), (0.004, 0.225, 0.150), m["inside"], 0.0015, 1, matrix=box, tint=DARK)
    for y in (-0.075, -0.025, 0.025, 0.075):
        b.lathe([(0.0125, 0.0), (0.0125, 0.010), (0.0095, 0.010), (0.0090, 0.002), (0.0, 0.002)], m["steel"], n=12, matrix=box @ Matrix.Translation((0.0830, y, 0.050)) @ Matrix.Rotation(math.pi / 2, 4, "Y"), closed=False)
    b.add(text_mesh("DATA", 0.030), m["plate"], box @ Matrix.Translation((0.0838, 0.0, 0.115)) @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))), closed=False)
    b.lathe([(0.0095, 0.0), (0.0095, 0.004), (0.0070, 0.004)], m["steel"], n=12, matrix=box @ Matrix.Translation((0.045, -0.105, 0.200)), closed=False)
    b.add(blob_small(0.0072), m["green"], box @ Matrix.Translation((0.045, -0.105, 0.206)))
    around = [(-0.098, -0.190), (-0.030, -0.249), (0.060, -0.250), (0.246, -0.160), (0.2465, 0.160), (0.060, 0.250), (-0.030, 0.249), (-0.098, 0.190)]
    for z in (-0.095, 0.180):
        turn = np.array(lean.to_3x3())
        ribbon(b, [lean @ Vector((px, py, z)) for px, py in around], turn[:, 2], 0.042, m["cloth"], STRAP, closed=True)
        b.box((0.250, 0.075, z), (0.010, 0.050, 0.052), m["steel"], 0.003, 1, matrix=lean)
    for y, way in ((-0.075, [(-1.95, -0.30, 0.63), (-1.72, -0.13, 0.52), (-1.62, -0.14, 0.60)]), (0.075, [(-1.98, -0.20, 0.72), (-2.05, -0.02, 0.56), (-2.45, -0.03, 0.50), (-2.655, -0.10, 0.88)])):
        a = box @ Vector((0.085, y, 0.050))
        b.tube([a, a + Vector((0.055, 0, 0.004))] + [Vector(q) for q in way], 0.0052, m["inside"], n=6, smooth=2, tint=DARK)


def blob_small(r):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=r)
    return bm


def overhead(b, m):
    from g06_new_body import blob
    b.add(blob((0.030, 0.235, 0.062), 3.4, 4), m["inside"], Matrix.Translation((-1.725, 0, 1.255)) @ Matrix.Rotation(0.12, 4, "Y"), tint=DARK)
    b.box((-1.7415, 0, 1.253), (0.002, 0.212, 0.044), m["mirror"], 0.0008, 1, rot=(0, 0.12, 0))
    b.tube([(-1.718, 0, 1.268), (-1.690, 0, 1.292), (-1.668, 0, 1.296)], 0.007, m["inside"], n=8, tint=DARK)
    for y in (-0.33, 0.33):
        b.box((-1.835, y, 1.315), (0.150, 0.390, 0.012), m["inside"], 0.005, 2, rot=(0, 0.10, 0), tint=TRIM)
    for x in (-2.02, -2.98):  # light bars under the roof. A test car has them, because the high speed cameras film its inside
        z = float(g.from_above(g.body, [-x], [0.0])[0][2]) - 0.043
        b.box((x, 0, z), (0.052, 0.560, 0.018), m["inside"], 0.004, 1, tint=TRIM)
        b.box((x, 0, z - 0.0095), (0.034, 0.530, 0.004), m["light"], 0.001, 1)


def interior(parts, m):
    from g06_new_body import HOME
    b = Build("car_b_interior", HOME, 62)
    floor(b, m)
    dashboard(b, m)
    door_panels(b, m)
    points = np.array(b.verts) * FLIP
    out = (g.body(points) > -0.0125) & (points[:, 2] > 0.36)  # their corners end where the body gets narrow
    points[out] = g.project(g.body, points[out], level=-0.0125)
    b.verts = [tuple(q) for q in points * FLIP]
    lining(b, parts, m)
    seats(b, m)
    belts(b, m)
    equipment(b, m)
    overhead(b, m)
    out = np.array(b.verts) * FLIP
    out = out[(out[:, 2] > 0.36) & (g.body(out) > -0.004)]
    assert not len(out), f"{len(out)} points of the inside stick out of the car, the first at {out[:3] * FLIP}"
    return b.done(angle=40)


if __name__ == "__main__":
    import bpy
    import g06_car
    import g06_new_body

    assert bpy.data.filepath.replace("\\", "/").endswith("art/source/car.blend"), bpy.data.filepath
    g06_new_body.build(g.load(sys.argv[sys.argv.index("--") + 1]), g06_car.materials())
    bpy.context.view_layer.update()
    g06_car.report("CAR_B_NEW")
    bpy.data.orphans_purge(do_recursive=True)
    bpy.ops.wm.save_mainfile(compress=True)
