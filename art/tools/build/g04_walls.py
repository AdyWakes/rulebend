"""G4: panel walls, kick plates, columns, and what hangs on the back wall."""
import math
import random

import bmesh
import kit
from kit import Build, camera, palette, text_mesh, textured
from mathutils import Matrix, Vector

# Local axes of a wall: x along it, y into the hall, z up.
BACK = Matrix(((-1, 0, 0, 0), (0, -1, 0, 12), (0, 0, 1, 0), (0, 0, 0, 1)))
NEAR = Matrix(((1, 0, 0, 0), (0, 1, 0, -14), (0, 0, 1, 0), (0, 0, 0, 1)))
EAST = Matrix(((0, -1, 0, 60), (1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))
WEST = Matrix(((0, 1, 0, -30), (-1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))
SPLIT = 5.0
WINDOW = ((-5.85, -0.15), (3.05, 4.85))  # the opening for the observation room, x and z
DOOR = (13.88, 14.92)


def profile(width):
    """Across one panel: (x, depth), with a rib of 40 x 12 mm every 25 cm."""
    points = [(-width / 2, 0)]
    for k in range(4):
        c = -0.375 + 0.25 * k
        points += [(c - 0.020, 0), (c - 0.010, 0.012), (c + 0.010, 0.012), (c + 0.020, 0)]
    return points + [(width / 2, 0)]


def strip(points, z0, z1, rows, back=0.03, at=None):
    """A sheet through the points, with its edges bent back. at: one more row at this height."""
    points = [(points[0][0], -back)] + points + [(points[-1][0], -back)]
    bm = bmesh.new()
    heights = [z0 + (z1 - z0) * r / rows for r in range(rows + 1)]
    if at and z0 < at < z1:
        heights = sorted(heights + [at])
    lines = [[bm.verts.new((x, y, z)) for x, y in points] for z in heights]
    for a, b in zip(lines, lines[1:]):
        for i in range(len(points) - 1):
            bm.faces.new((a[i], b[i], b[i + 1], a[i + 1]))
    return bm


def wall(name, matrix, start, length, mats, ribbed=True, openings=(), seed=1):
    """The panels are straight along their height, and only `shade` needs rows. It is even above 3.3 m."""
    b = Build(name, "ROOM_STATIC", seed)
    rng = random.Random(seed)
    lower, upper, hole = mats
    for i in range(length):
        x = start + i + 0.5
        tilt = Matrix.Rotation(rng.gauss(0, 0.0016), 4, "Z") @ Matrix.Rotation(rng.gauss(0, 0.0006), 4, "X")
        place = matrix @ Matrix.Translation((x, 0, 0)) @ tilt
        open_z = next((z for (x0, x1), z in openings if x0 < x < x1), None)
        world_x = (matrix @ Vector((x, 0, 0))).x
        parts = [(0.0, open_z[0]), (open_z[1], SPLIT)] if open_z else [(0.0, SPLIT)]
        shade = lambda w: 0.90 + 0.10 * min(1, max(0, (w.z - 1.0) / 1.6))  # hands and dust, lower down
        for z0, z1 in parts:
            bm = strip(profile(0.994) if ribbed else [(-0.497, 0), (0.497, 0)], z0, z1, 3 if open_z else 1, at=None if open_z else SPLIT * 2 / 3)
            b.add(bm, lower if ribbed else upper, place, closed=False, tint=shade, uv=None if ribbed else (lambda c, n: (c.x + 0.5, c.z)))
        bm = strip([(-0.497, 0), (0.497, 0)], SPLIT, 12, 1)
        b.add(bm, upper, place, closed=False, uv=lambda c, n: (c.x + 0.5, c.z))
    # The dark insulation that shows in the joints: one sheet, with a hole for each opening.
    def dark(x0, x1, z0, z1):
        b.sheet([matrix @ Vector(c) for c in ((x0, -0.04, z0), (x0, -0.04, z1), (x1, -0.04, z1), (x1, -0.04, z0))], hole)

    at = start
    for (x0, x1), (z0, z1) in openings:
        dark(at, x0, 0, 12)
        dark(x0, x1, 0, z0)
        dark(x0, x1, z1, 12)
        at = x1
    dark(at, start + length, 0, 12)
    return b


def screws(b, matrix, xs, mat):
    for x in xs:
        for z in (1.45, 3.0, 4.85):
            for off in (-0.25, 0.25):
                if WINDOW[0][0] < -(x + off) < WINDOW[0][1] and WINDOW[1][0] < z < WINDOW[1][1] + 0.05:
                    continue
                b.lathe([(0.012, 0), (0.012, 0.0025), (0.006, 0.006), (0, 0.006)], mat, n=6, closed=False,
                        matrix=matrix @ Matrix.Translation((x + off, 0, z)) @ Matrix.Rotation(-math.pi / 2, 4, "X"))


def kick_plates(p):
    mat = textured("kick_plate", None, "kick", bump=0.12)
    # The map is 8 x 1.2 m, and holds four plates.
    for node in mat.node_tree.nodes:
        if node.type == "MAPPING":
            node.inputs["Scale"].default_value = (1 / 8, 1 / 1.2, 1)
    b = Build("kick_plates", "ROOM_STATIC", 7)
    rng = random.Random(7)
    dents = {(0, 9): (0.4, 0.33, 0.13), (0, 14): (-0.5, 0.28, 0.10), (0, 20): (0.2, 0.36, 0.16), (1, 16): (0.1, 0.3, 0.12), (0, 4): (-0.3, 0.25, 0.09)}
    for w, (matrix, start, length) in enumerate(((BACK, -60, 90), (NEAR, -30, 90), (EAST, -14, 26), (WEST, -12, 26))):
        for i in range(length // 2):
            x = start + 2 * i + 1
            side = (matrix @ Vector((x, 0, 0))).x
            lo, hi = -0.985, 0.985
            if w == 0 and abs(side - (DOOR[0] + DOOR[1]) / 2) < 1.6:  # local x runs the other way
                d0, d1 = -DOOR[1] - x - 0.06, -DOOR[0] - x + 0.06
                pieces = [(lo, min(hi, d0)), (max(lo, d1), hi)]
            else:
                pieces = [(lo, hi)]
            pick, flip = rng.randrange(4), rng.choice((-1, 1))
            uv = lambda c, n, pick=pick, flip=flip: (2 * pick + 1 + flip * c.x, c.z)
            for x0, x1 in pieces:
                if x1 - x0 < 0.08:
                    continue
                dent = dents.get((w, i)) if len(pieces) == 1 else None
                bm = bmesh.new()
                nx, nz = (40, 24) if dent else (1, 1)
                xs = [x0 + (x1 - x0) * k / nx for k in range(nx + 1)]
                zs = [0.012 + 1.176 * k / nz for k in range(nz + 1)]

                def depth(u, z):
                    if not dent:
                        return 0.022
                    q = ((u - dent[0]) / dent[2] / 1.5) ** 2 + ((z - dent[1]) / dent[2]) ** 2
                    return 0.022 - 0.009 * math.exp(-q * 1.1) + 0.0015 * math.exp(-((math.sqrt(q) - 1.4) ** 2) * 3)

                front = [[bm.verts.new((u, depth(u, z), z)) for u in xs] for z in zs]
                for r in range(nz):
                    for k in range(nx):
                        bm.faces.new((front[r][k], front[r + 1][k], front[r + 1][k + 1], front[r][k + 1]))
                # The edges of the 4 mm plate: a soft bend, then back to the wall.
                ring = front[0] + [row[-1] for row in front[1:]] + front[-1][-2::-1] + [row[0] for row in front[-2:0:-1]]
                soft = [bm.verts.new((v.co.x * 1, v.co.y - 0.003, v.co.z)) for v in ring]
                deep = [bm.verts.new((v.co.x, -0.004, v.co.z)) for v in ring]
                for q in range(len(ring)):
                    r = (q + 1) % len(ring)
                    bm.faces.new((ring[q], ring[r], soft[r], soft[q]))
                    bm.faces.new((soft[q], soft[r], deep[r], deep[q]))
                b.add(bm, mat, matrix @ Matrix.Translation((x, 0, 0)), closed=False, uv=uv)
            if w == 0 and DOOR[0] - 0.3 < side - 1 < DOOR[1] + 0.3:
                continue
            # Strips cover the joints, with four bolts each.
            b.box((x + 1, 0.025, 0.6), (0.07, 0.006, 1.17), p["teal"], bevel=0.002, matrix=matrix)
            for z in (0.12, 0.43, 0.76, 1.08):
                if w == 0 and -14 < side < 32:
                    b.lathe([(0, 0), (0.011, 0), (0.009, 0.005), (0, 0.006)], p["steel"], n=8,
                            matrix=matrix @ Matrix.Translation((x + 1, 0.028, z)) @ Matrix.Rotation(-math.pi / 2, 4, "X"))
    # The upper edge: a folded sheet that sheds dust.
    for matrix, x0, x1 in ((BACK, -60, -DOOR[1] - 0.08), (BACK, -DOOR[0] + 0.08, 30), (NEAR, -30, 60), (EAST, -14, 12), (WEST, -12, 14)):
        b.prism([(0, 1.186), (0.034, 1.186), (0.034, 1.196), (0, 1.216)], x1 - x0, p["teal"], bevel=0.0015,
                matrix=matrix @ Matrix.Translation((x0, 0, 0)) @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
    return b.done()


def h_beam(width=0.3, depth=0.3, flange=0.016, web=0.011, root=0.02, edge=0.002):
    """edge: the bevel of the two outer corners, which are the ones that catch the light."""
    w, d, f, t, r = width / 2, depth / 2, flange, web / 2, root
    quarter = [(w - edge, d), (w, d - edge), (w, d - f), (t + r, d - f), (t, d - f - r)]
    right = quarter + [(x, -y) for x, y in reversed(quarter)]
    return [(x, y) for x, y in right][::-1] + [(-x, y) for x, y in right]


def columns(p):
    for name, y, face, detail in (("columns_back", 11.8, -1, True), ("columns_near", -13.8, 1, False)):
        b = Build(name, "ROOM_STATIC", 11)
        for k, x in enumerate(range(-30, 61, 6)):
            x = min(max(x, -29.8), 59.8)
            grime = lambda w: 0.80 + 0.20 * min(1, max(0, w.z / 1.5))
            b.prism(h_beam(), 12 - 0.055, p["beam"], matrix=Matrix.Translation((x, y, 0.055)), ends=False, tint=grime)  # from the plate into the roof
            b.prism([(-0.26, -0.24), (0.26, -0.24), (0.26, 0.2), (-0.26, 0.2)], 0.032, p["concrete"], matrix=Matrix.Translation((x, y, 0)), bevel=0.01 if detail else 0, seg=1)
            b.box((x, y - 0.02, 0.0435), (0.46, 0.38, 0.025), p["beam"], bevel=0.003 if detail else 0, seg=1)
            for sx in (-1, 1):
                for sy in (-1, 1):
                    at = (x + sx * 0.19, y - 0.02 + sy * 0.10, 0.056)
                    b.far_bolt(at, (0, 0, 1), 0.021, p["zinc"], head=0.018)
                    b.lathe([(0.010, 0.02), (0.010, 0.044), (0, 0.044)], p["zinc"], n=6, matrix=Matrix.Translation(at), closed=False)
                # Weld seams, as the beam stands on its plate.
                b.cyl((x + sx * 0.012, y - 0.13, 0.058), (x + sx * 0.012, y + 0.13, 0.058), 0.007, p["beam"], n=4)
                # Edge guards: two angles on the corners that a forklift can hit.
                fy = y + face * 0.15
                worn = lambda w: 0.72 + 0.28 * min(1, max(0, (w.z - 0.05) / 0.35))
                b.box((x + sx * 0.118, fy + face * 0.004, 0.53), (0.075, 0.006, 0.94), p["yellow"], bevel=0.002 if detail else 0, seg=1, tint=worn)
                b.box((x + sx * 0.1535, fy - face * 0.034, 0.53), (0.006, 0.075, 0.94), p["yellow"], bevel=0.002 if detail else 0, seg=1, tint=worn)
                if detail:
                    for z in (0.18, 0.88):
                        b.lathe([(0.010, 0), (0.008, 0.005), (0, 0.006)], p["zinc"], n=6, closed=False,
                                matrix=kit.frame((x + sx * 0.118, fy + face * 0.007, z), (x + sx * 0.118, fy + face, z)))
        b.done()


def tray(p):
    """5.5 m high, on brackets from the columns. Six cables of different ages."""
    b = Build("cable_tray", "ROOM_STATIC", 13)
    y0, y1, z = 11.37, 11.62, 5.5
    for y in (y0, y1):
        for i in range(15):  # 6 m lengths with a joint at each column
            b.box((-27 + 6 * i, y, z), (5.99, 0.004, 0.06), p["zinc"], bevel=0.001, seg=1)
            b.box((-24 + 6 * i, y + (-0.004 if y == y0 else 0.004), z), (0.16, 0.003, 0.045), p["zinc"], bevel=0.001, seg=1)
    for i in range(int(90 / 0.3)):
        b.box((-29.85 + 0.3 * i, (y0 + y1) / 2, z - 0.022), (0.025, y1 - y0, 0.012), p["zinc"])
    for x in range(-30, 61, 6):
        x = min(max(x, -29.7), 59.7)
        b.box((x, 11.50, z - 0.05), (0.04, 0.30, 0.04), p["zinc"], bevel=0.002)
        b.box((x, 11.643, z - 0.09), (0.12, 0.012, 0.16), p["zinc"], bevel=0.002)
        for s in (-0.035, 0.035):
            b.bolt((x + s, 11.637, z - 0.13), (0, -1, 0), 0.008, p["zinc"])
    b.done()
    b = Build("wall_cables", "ROOM_STATIC", 14)
    rng = random.Random(3)
    for k, (r, mat) in enumerate(((0.016, "plastic"), (0.012, "plastic"), (0.012, "grey"), (0.009, "blue"), (0.014, "plastic"), (0.008, "dark"))):
        lane = y0 + 0.03 + 0.037 * k
        points = [(-30 + 0.75 * i, lane + rng.gauss(0, 0.007), z - 0.014 + r + abs(rng.gauss(0, 0.003))) for i in range(121)]
        b.tube(points, r, p[mat], n=6)
    b.done()


def on_wall(b, p):
    """Conduits, socket boxes and the compressed air line."""
    for x in (3.95, 15.75):
        b.tube([(x, 11.60, 5.44), (x, 11.60, 5.30), (x, 11.75, 5.12), (x, 11.965, 5.0), (x, 11.965, 4.7), (x, 11.965, 1.72)], 0.0125, p["zinc"], n=10, smooth=2)
        for z in (4.5, 3.5, 2.5, 1.9):
            b.box((x, 11.975, z), (0.055, 0.03, 0.018), p["zinc"], bevel=0.002)
            for s in (-0.021, 0.021):
                b.bolt((x + s, 11.960, z), (0, -1, 0), 0.004, p["steel"], washer=False)
        b.box((x, 11.93, 1.58), (0.20, 0.10, 0.28), p["grey"], bevel=0.006)
        for i, z in enumerate((1.65, 1.51)):
            b.cyl((x, 11.882, z), (x, 11.862, z), 0.036, p["blue"], n=20, bevel=0.003)
            b.box((x, 11.868, z + 0.012), (0.085, 0.012, 0.075), p["dark"], bevel=0.004, rot=(0.25, 0, 0))


def air_line(p):
    b = Build("air_line", "ROOM_STATIC", 15)
    y, z = 11.60, 4.45
    b.tube([(16.72, y, z), (59.5, y, z)], 0.017, p["blue"], n=10)
    b.cyl((16.70, y, z), (16.76, y, z), 0.023, p["zinc"], n=12, bevel=0.003)  # end cap
    for x in range(18, 60, 6):
        b.box((x, y + 0.02, z), (0.05, 0.06, 0.05), p["zinc"], bevel=0.003)
    for x in (21, 27, 33, 39, 45, 51):
        b.cyl((x - 0.04, y, z), (x + 0.04, y, z), 0.024, p["zinc"], n=12, bevel=0.003)
    # The drop leg takes air from the top of the pipe, so that water stays behind.
    x = 17.0
    b.tube([(x, y, z), (x, y, z + 0.09), (x, y + 0.06, z + 0.15), (x, y + 0.20, z + 0.15), (x, 11.95, z + 0.06), (x, 11.95, z - 0.1), (x, 11.95, 1.50)], 0.013, p["blue"], n=10, smooth=2)
    b.cyl((x, y, z - 0.028), (x, y, z + 0.028), 0.025, p["zinc"], n=12, bevel=0.003)
    for h in (3.8, 2.8, 2.05):
        b.box((x, 11.972, h), (0.06, 0.05, 0.02), p["zinc"], bevel=0.002)
    brass = kit.textured("brass", "#A58A4E", "steel", metal=1.0)
    b.cyl((x, 11.95, 1.86), (x, 11.95, 1.96), 0.022, brass, n=6, bevel=0.002)  # ball valve
    b.cyl((x, 11.93, 1.91), (x, 11.905, 1.91), 0.009, p["steel"], n=10)
    b.box((x + 0.055, 11.902, 1.91), (0.14, 0.006, 0.022), p["red"], bevel=0.002, rot=(0, 0.12, 0))
    b.box((x, 11.92, 1.62), (0.075, 0.075, 0.07), p["dark"], bevel=0.008)  # filter, gauge and coupling
    b.lathe([(0, -0.13), (0.022, -0.125), (0.030, -0.10), (0.030, 0), (0, 0)], kit.flat("filter_bowl", "#8FA3A8", 0.15), n=20, matrix=Matrix.Translation((x, 11.92, 1.585)))
    b.cyl((x, 11.883, 1.62), (x, 11.862, 1.62), 0.028, p["zinc"], n=24, bevel=0.002)
    b.cyl((x, 11.8625, 1.62), (x, 11.8615, 1.62), 0.024, p["white"], n=24)
    b.box((x + 0.005, 11.861, 1.626), (0.003, 0.0012, 0.020), p["red"], rot=(0, 0.6, 0))
    b.cyl((x, 11.95, 1.50), (x, 11.95, 1.44), 0.011, brass, n=12, bevel=0.002)
    b.done()


def extinguisher(p):
    b = Build("fire_extinguisher", "PROPS_STATIC", 16)
    x, y, z = 16.35, 11.845, 1.30
    b.lathe([(0, 0), (0.070, 0), (0.078, 0.008), (0.080, 0.02), (0.080, 0.43), (0.074, 0.47), (0.055, 0.505), (0.028, 0.52), (0.024, 0.535), (0, 0.535)],
            p["red"], n=32, matrix=Matrix.Translation((x, y, z)))
    b.lathe([(0.0803, 0.18), (0.0806, 0.181), (0.0806, 0.33), (0.0803, 0.331)], p["white"], n=32, closed=False, matrix=Matrix.Translation((x, y, z)))
    b.cyl((x, y, z + 0.53), (x, y, z + 0.575), 0.02, p["steel"], n=16, bevel=0.002)
    b.box((x + 0.03, y, z + 0.60), (0.13, 0.022, 0.012), p["plastic"], bevel=0.003, rot=(0, -0.35, 0))
    b.box((x + 0.035, y, z + 0.575), (0.12, 0.022, 0.012), p["plastic"], bevel=0.003)
    b.tube([(x - 0.02, y, z + 0.56), (x - 0.10, y - 0.01, z + 0.55), (x - 0.115, y - 0.02, z + 0.42), (x - 0.098, y - 0.02, z + 0.14)], 0.009, p["rubber"], n=8, smooth=2)
    b.lathe([(0, 0), (0.017, 0), (0.010, 0.10), (0, 0.10)], p["plastic"], n=14, matrix=Matrix.Translation((x - 0.098, y - 0.02, z + 0.05)))
    for h in (0.10, 0.40):
        b.lathe([(0.0815, h), (0.0835, h), (0.0835, h + 0.022), (0.0815, h + 0.022), (0.0815, h)], p["zinc"], n=32, matrix=Matrix.Translation((x, y, z)))
        b.box((x, y + 0.115, z + h + 0.011), (0.05, 0.07, 0.022), p["zinc"], bevel=0.002)
    b.box((x, 11.985, 2.28), (0.42, 0.006, 0.30), p["red"], bevel=0.002)
    m = Matrix.Translation((x, 11.981, 2.28)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    b.add(text_mesh("FIRE", 0.115), p["white"], m, closed=False)
    b.done()


def clock(p):
    b = Build("wall_clock", "PROPS_STATIC", 17)
    x, y, z = 2.0, 11.98, 3.75
    m = kit.frame((x, y, z), (x, 0, z))
    b.lathe([(0, 0), (0.29, 0), (0.30, 0.01), (0.30, 0.05), (0.292, 0.058), (0.280, 0.058), (0.276, 0.035), (0, 0.035)], [p["dark"], p["white"]], n=48, matrix=m, mats=[0, 0, 0, 0, 0, 0, 1])
    face = Matrix.Translation((x, y - 0.0365, z)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    for i in range(60):
        big = i % 5 == 0
        t = Matrix.Rotation(-i * math.pi / 30, 4, "Z")
        b.box((0, 0.243 if big else 0.254, 0), (0.014 if big else 0.005, 0.045 if big else 0.02, 0.001), p["hole"], matrix=face @ t)
    for angle, long, wide in ((10 + 8 / 60, 0.15, 0.020), (8 / 5, 0.225, 0.013)):
        t = Matrix.Rotation(-angle * math.pi / 6, 4, "Z")
        b.box((0, long / 2 - 0.03, 0.004), (wide, long, 0.003), p["hole"], matrix=face @ t, bevel=0.001, seg=1)
    b.cyl((x, y - 0.036, z), (x, y - 0.046, z), 0.014, p["red"], n=16)
    b.done()


def vent(p):
    b = Build("louvre_vent", "PROPS_STATIC", 18)
    x, z, w, h = -9.0, 4.05, 1.3, 1.0
    for s in (-1, 1):
        b.box((x + s * (w / 2 - 0.03), 11.955, z), (0.06, 0.09, h), p["grey"], bevel=0.003)
        b.box((x, 11.955, z + s * (h / 2 - 0.03)), (w, 0.09, 0.06), p["grey"], bevel=0.003)
        for t in (-0.4, 0, 0.4):
            b.bolt((x + s * (w / 2 - 0.03), 11.91, z + t), (0, -1, 0), 0.008, p["zinc"])
    b.span((x - w / 2, x + w / 2), (11.988, 11.994), (z - h / 2, z + h / 2), p["hole"])
    dusty = lambda q: 0.78 + 0.22 * min(1, abs(q.z - z) + 0.4)
    for i in range(13):
        b.box((x, 11.955, z - h / 2 + 0.095 + i * 0.0675), (w - 0.12, 0.085, 0.003), p["grey"], rot=(0.75, 0, 0), bevel=0.001, seg=1, tint=dusty)
    b.done()


def door(p):
    x, w, h = (DOOR[0] + DOOR[1]) / 2, 0.98, 2.10
    b = Build("steel_door", "PROPS_STATIC", 19)
    for s in (-1, 1):
        b.box((x + s * (w / 2 + 0.035), 11.95, h / 2 + 0.03), (0.07, 0.12, h + 0.06), p["dark"], bevel=0.004)
    b.box((x, 11.95, h + 0.045), (w + 0.14, 0.12, 0.07), p["dark"], bevel=0.004)
    b.span((x - w / 2, x + w / 2), (11.985, 11.995), (0, h), p["hole"])
    hands = lambda q: 0.93 if abs(q.z - 1.05) < 0.3 else 1.0
    b.box((x, 11.955, h / 2 + 0.009), (w - 0.008, 0.045, h - 0.012), p["pale"], bevel=0.003, tint=hands)
    b.box((x, 11.930, 0.17), (w - 0.08, 0.004, 0.28), p["steel"], bevel=0.001, seg=1)  # shoes hit it here
    for s in (-1, 1):
        for t in (0.06, 0.28):
            b.bolt((x + s * 0.42, 11.928, t), (0, -1, 0), 0.006, p["steel"], washer=False)
        b.box((x + s * 0.40, 11.905, 1.05), (0.07, 0.055, 0.11), p["dark"], bevel=0.006)
    b.box((x, 11.868, 1.05), (0.80, 0.030, 0.055), p["steel"], bevel=0.010, seg=3)
    b.box((x, 11.90, 1.05), (0.74, 0.03, 0.04), p["dark"], bevel=0.003)
    b.box((x - 0.27, 11.905, 1.98), (0.28, 0.05, 0.06), p["dark"], bevel=0.005)  # closer
    b.tube([(x - 0.20, 11.885, 2.005), (x + 0.02, 11.80, 2.015), (x + 0.16, 11.90, 2.10)], 0.009, p["steel"], n=8)
    for z in (0.25, 1.05, 1.85):
        b.cyl((x - w / 2 - 0.004, 11.918, z - 0.05), (x - w / 2 - 0.004, 11.918, z + 0.05), 0.010, p["steel"], n=12, bevel=0.002)
    b.box((x, 11.90, 0.010), (w + 0.14, 0.16, 0.012), p["steel"], bevel=0.003)
    b.done()
    b = Build("door_lamp", "PROPS_STATIC", 20)
    b.box((x, 11.96, 2.46), (0.30, 0.07, 0.12), p["dark"], bevel=0.008)
    b.box((x, 11.905, 2.455), (0.26, 0.05, 0.085), kit.flat("lamp_small", (1.0, 0.86, 0.66), 0.4, emit=3.0), bevel=0.018, seg=3)
    b.tube([(x, 11.96, 2.52), (x, 11.965, 2.62), (x, 11.965, 3.3), (15.70, 11.965, 3.42), (15.74, 11.965, 3.42)], 0.006, p["zinc"], n=8, smooth=1)
    b.done()


def sign(p):
    """Big enough to read from the GAME camera: letters of 55 cm. Painted, so it follows the ribs."""
    b = Build("wall_sign", "PROPS_STATIC", 21)
    m = Matrix.Translation((21, 11.985, 3.35)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    b.add(text_mesh("TEST BAY 2", 0.55), p["ink"], m, closed=False)
    b.done()


def build():
    kit.remove("block_walls", "block_columns")
    p = palette()
    lower = textured("wall_panel", "#B9BDBE", "coat", bump=0.05)
    upper = textured("wall_panel_upper", "#B9BDBE", "coat", normal="panel_ribs_normal", bump=1.0)
    mats = (lower, upper, p["hole"])
    opening = [((0, 6), WINDOW[1])]  # six whole panels, x = -6 to 0
    b = wall("wall_back", BACK, -60, 90, mats, openings=opening, seed=2)
    screws(b, BACK, [i + 0.5 for i in range(-32, 14)], p["zinc"])
    for matrix, x0, x1 in ((BACK, -60, 30),):
        # A folded strip covers the joint at 5 m.
        b.prism([(0, 4.955), (0.016, 4.955), (0.016, 5.035), (0, 5.045)], x1 - x0, p["pale"], bevel=0.0015,
                matrix=matrix @ Matrix.Translation((x0, 0, 0)) @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
    b.done(angle=60)
    wall("wall_near", NEAR, -30, 90, mats, seed=3).done(angle=60)
    wall("wall_east", EAST, -14, 26, mats, seed=4).done(angle=60)
    wall("wall_west", WEST, -12, 26, mats, seed=5).done(angle=60)
    kick_plates(p)
    columns(p)
    tray(p)
    b = Build("wall_conduits", "ROOM_STATIC", 12)
    on_wall(b, p)
    b.done()
    air_line(p)
    extinguisher(p)
    clock(p)
    vent(p)
    door(p)
    sign(p)
    camera("REVIEW_WALL", (11.6, 6.6, 1.6), (16.0, 12, 1.65), 28)
