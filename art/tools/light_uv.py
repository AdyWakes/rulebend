"""G17: the second UV map, called "light", for the baked light. Used by bake.py.

Three maps: the floor, the walls with the columns, and the props with everything under the roof.
- A piece is flat: all its faces look about the same way. It keeps its shape, and it always fills whole pixels.
- Pieces keep a gap of 6 pixels. Panels that lie side by side in one plane are one piece.
- Cables and bent pipes are unrolled along their length.
- Narrow sides and bevels read the edge of the piece beside them. A part that is smaller than a pixel gets one pixel.
- Small parts of bare metal have no diffuse colour, so light maps do nothing for them. The same goes for the black in gaps.
  They read a pixel of a piece nearby.
- A long bar that is thinner than a pixel gets a strip of one pixel for each side that is easy to see.
- Faces that nobody can see (inside a box, behind a wall, on top of things above the lamps) get no pixels.
- Parts that are inside out are turned the right way.
- Paint and dust that lie on something read the pixels of what they lie on.
- Copies of one mesh share one layout. Each object has `light_offset`, which is added to the coordinates.
The layout depends only on the shapes, never on the lamps. So all light plans fit the same exported models.
"""
import hashlib
import math
import random
from collections import defaultdict

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

LAYER = "light"
GAP = 6
SIZE = {"floor": 2048, "walls": 2048, "props": 1024}
FLOOR_CUT = 18  # x of the one cut through the floor. It lies in a joint of the slabs.
FLOOR_PX = 39  # pixels per metre: two strips of 26 m have to fit above each other
WALLS = ("wall_back", "wall_near", "wall_east", "wall_west", "columns_", "kick_plates", "room_shell", "window_frame")
NOT_BAKED = ("launcher_sled", "window_glass")  # the sled moves, the glass has no diffuse colour
ON_SOMETHING = ("wear_",)  # thin see-through layers
# How fine a thing is, compared with the finest one of its map. What is far from every camera needs less.
FINE = {
    "launcher_": 1.4, "highspeed_camera": 1.2, "concrete_barrier": 1.2, "screen_f": 1.2,
    "light_gate": 1.6, "door_lamp": 3.0, "roof_duct": 0.5, "walkway_railing": 1.6, "wall_near": 0.6, "wall_east": 0.8, "wall_west": 0.6, "columns_near": 0.6,
    "roof_": 0.35, "sprinkler": 0.35, "lamp_fitting": 0.45, "cable_tray": 0.35, "cable_reel_hanging": 0.35, "wall_cables": 0.3, "air_line": 0.5, "wear_dust": 0.35,
}
FINE_METAL = 0.4
BLACK = "shadow_gap"  # what one sees in gaps and holes. It is as good as black, so it gets no pixels.
LONGEST = 30.0  # metres. Longer pieces of the walls are cut behind a column, where x is a multiple of 6.
BAR = 0.4  # metres. A thin side that is longer can get its own strip, with half of the pixels along it.
SHARE = 0.12  # if it is at least this part of what one sees of the thing
NEAR = ("launcher_",)  # The camera HERO is 3 m away from it. Here every thin side from 15 cm on gets a strip.
ABOVE = 7.6  # metres. No camera is higher than the lamps, so nobody sees what looks up there.
UP = {"walls": 0.5, "props": 0.98}  # how much it has to look up. From far away one can see the upper half of the round duct.
STRIP = 512  # pixels. A bar or an edge that is made of one long face is never longer, the light changes slowly along it.


def group_of(obj):
    if obj.type != "MESH" or obj.name.startswith(NOT_BAKED):
        return None
    home = {c.name for c in obj.users_collection}
    if "LANE" in home:
        return "floor"
    if home & {"ROOM_STATIC", "PROPS_STATIC"}:
        return "walls" if obj.name.startswith(WALLS) else "props"
    return None


def is_metal(material):
    shader = next((n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    return bool(shader) and not shader.inputs["Metallic"].is_linked and shader.inputs["Metallic"].default_value == 1


def fine(name):
    return next((v for k, v in FINE.items() if name.startswith(k)), 1.0)


def floor_uv(x, y):
    """Metres to pixels of the floor map. Works for numbers and arrays."""
    second = np.asarray(x) >= FLOOR_CUT
    strip = 26 * FLOOR_PX
    left = (SIZE["floor"] - 48 * FLOOR_PX) // 2
    u = np.where(second, (np.asarray(x) - FLOOR_CUT), (np.asarray(x) + 30)) * FLOOR_PX + left
    v = (np.asarray(y) + 14) * FLOOR_PX + np.where(second, SIZE["floor"] - 4 - strip, 4)
    return u, v


class Union:
    def __init__(self, n):
        self.up = list(range(n))

    def find(self, i):
        while self.up[i] != i:
            self.up[i] = self.up[self.up[i]]
            i = self.up[i]
        return i

    def join(self, i, k):
        i, k = self.find(i), self.find(k)
        if i != k:
            self.up[max(i, k)] = min(i, k)

    def labels(self):
        return np.unique([self.find(i) for i in range(len(self.up))], return_inverse=True)[1]


class Shape:
    """One mesh with plain arrays: corners, faces, loose parts, neighbours."""

    def __init__(self, obj):
        mesh = self.mesh = obj.data
        self.name, self.objects = obj.name, [obj]
        n, loops = len(mesh.polygons), len(mesh.loops)
        self.co = np.empty(len(mesh.vertices) * 3)
        mesh.vertices.foreach_get("co", self.co)
        self.co = self.co.reshape(-1, 3)
        self.start, self.total, slot = (np.empty(n, int) for _ in range(3))
        mesh.polygons.foreach_get("loop_start", self.start)
        mesh.polygons.foreach_get("loop_total", self.total)
        mesh.polygons.foreach_get("material_index", slot)
        self.normal, self.area = np.empty(n * 3), np.empty(n)
        mesh.polygons.foreach_get("normal", self.normal)
        mesh.polygons.foreach_get("area", self.area)
        self.normal = self.normal.reshape(-1, 3)
        self.corner, edge = np.empty(loops, int), np.empty(loops, int)
        mesh.loops.foreach_get("vertex_index", self.corner)
        mesh.loops.foreach_get("edge_index", edge)
        self.face_of = np.repeat(np.arange(n), self.total)
        assert (np.diff(self.start) == self.total[:-1]).all()
        self.metal = np.array([is_metal(m) for m in mesh.materials])[slot]
        self.black = np.array([m.name == BLACK for m in mesh.materials])[slot]
        order = np.argsort(edge, kind="stable")
        same = edge[order][1:] == edge[order][:-1]
        self.pairs = np.stack([self.face_of[order][1:][same], self.face_of[order][:-1][same]], 1)
        union = Union(n)
        for a, b in self.pairs:
            union.join(a, b)
        self.part = union.labels()
        self.uv = np.zeros((loops, 2))
        self.pieces = []

    def key(self):
        return hashlib.md5(np.round(self.co, 5).tobytes() + self.corner.tobytes() + self.metal.tobytes()).hexdigest()

    def loops(self, faces):
        return np.concatenate([np.arange(self.start[f], self.start[f] + self.total[f]) for f in faces])


def look_around(shapes, solid, up):
    """Which faces see the hall, and how well? A face is hidden if 24 rays from it all end at once, inside something, or outside of the hall."""
    points, faces, base = [], [], 0
    for obj in solid:
        m = np.array(obj.matrix_world)
        co = np.empty(len(obj.data.vertices) * 3)
        obj.data.vertices.foreach_get("co", co)
        points.append(co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3])
        faces += [[base + v for v in p.vertices] for p in obj.data.polygons]
        base += len(points[-1])
    tree = BVHTree.FromPolygons(np.concatenate(points).tolist(), faces)
    rng = random.Random(1)
    for shape in shapes:
        shape.open = np.zeros(len(shape.area))
        shape.mesh.calc_loop_triangles()
        thirds = defaultdict(list)
        for t in shape.mesh.loop_triangles:
            thirds[t.polygon_index].append((t.vertices[:], t.area))
        some = shape.objects if len(shape.objects) < 4 else shape.objects[:: max(1, len(shape.objects) // 3)]
        for obj in some:
            matrix, turn = obj.matrix_world, obj.matrix_world.to_3x3()
            world = [matrix @ Vector(c) for c in shape.co]
            for f in np.flatnonzero(shape.area >= 1e-9):
                normal = (turn @ Vector(shape.normal[f])).normalized()
                corners = [world[v] for v in shape.corner[shape.start[f]:shape.start[f] + shape.total[f]]]
                if normal.z > up and min(c.z for c in corners) > ABOVE:
                    continue
                count = 0
                for n in range(24):
                    if n == 12 and count or n >= 12 and shape.open[f]:
                        break
                    # Any point of the face with the same chance, also far from its middle.
                    (a, b, c), _ = rng.choices(thirds[f], [area + 1e-12 for _, area in thirds[f]])[0]
                    s, t = math.sqrt(rng.random()), rng.random()
                    at = world[a] * (1 - s) + world[b] * (s * (1 - t)) + world[c] * (s * t) + normal * 0.0005
                    ray = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized() + normal * 1.02
                    hit, other, _, far = tree.ray_cast(at, ray.normalized())
                    if hit is not None and far > 0.12 and other.dot(ray) < 0:
                        count += 1
                shape.open[f] = max(shape.open[f], count / 12)
        shape.seen = shape.open > 0


def frame_of(shape, faces):
    """Three axes of a part: the way most of its surface looks, and its longest edge. Close to those of the object, it takes those."""
    big = faces[np.argsort(-shape.area[faces])[:12]]
    score = [(shape.area[faces][shape.normal[faces] @ shape.normal[f] > 0.99].sum(), f) for f in big]
    z = shape.normal[max(score)[1]]
    flat = faces[shape.normal[faces] @ z > 0.99]
    loops = shape.loops(flat[np.argsort(-shape.area[flat])[:12]])
    after = np.array([l + 1 if l + 1 < shape.start[shape.face_of[l]] + shape.total[shape.face_of[l]] else shape.start[shape.face_of[l]] for l in loops])
    edges = shape.co[shape.corner[after]] - shape.co[shape.corner[loops]]
    edges -= np.outer(edges @ z, z)
    x = edges[np.argmax((edges ** 2).sum(1))]
    x = x / max(np.linalg.norm(x), 1e-12)
    axes = np.stack([x, np.cross(z, x), z])
    if (np.abs(axes).max(1) > 0.9998).all():  # within a degree
        return np.eye(3)
    return axes


class Piece:
    """Faces that share one flat picture. u, v: the axes of it, look: the way it faces."""

    def __init__(self, shape, faces, u, v, look, density):
        self.shape, self.faces, self.u, self.v, self.look = shape, list(faces), u, v, look
        self.density, self.bar = density, False
        self.measure()

    def measure(self):
        self.at = self.shape.loops(self.faces)
        co = self.shape.co[self.shape.corner[self.at]]
        self.flat = np.stack([co @ self.u, co @ self.v], 1)
        facing = self.shape.normal[self.faces] @ self.look > 0.2
        loops = facing[np.repeat(np.arange(len(self.faces)), self.shape.total[self.faces])]
        base = self.flat[loops] if loops.any() else self.flat
        self.low, self.high = base.min(0), base.max(0)
        self.deep = float((co @ self.look).max())
        self.size = (self.high - self.low) * self.density
        area = self.shape.area[self.faces] * self.shape.open[self.faces]
        self.weight = float((area * np.maximum(0, self.shape.normal[self.faces] @ self.look)).sum())

    def finish(self):
        """Whole pixels, lying down. Sides and backs end on the border, so that they cover nothing."""
        self.pixels = np.maximum(1, np.ceil(self.size - 0.02)).astype(int)
        if self.size.min() < 1 and self.size.max() > 6:
            self.pixels[np.argmax(self.size)] = math.ceil(self.size.max() / 2)
        if self.bar:
            self.pixels = np.minimum(self.pixels, STRIP)
        span = np.maximum(self.high - self.low, 1e-9)
        uv = (self.flat - self.low) / span
        back = (self.shape.normal[self.faces] @ self.look < 0.02)[np.repeat(np.arange(len(self.faces)), self.shape.total[self.faces])]
        across = int(np.argmin(self.size))
        uv[back, across] = np.round(uv[back, across])
        begin = np.cumsum(np.r_[0, self.shape.total[self.faces]])
        for k, f in enumerate(self.faces):  # a back that still has an area shrinks to a line
            if self.shape.normal[f] @ self.look < -0.02:
                uv[begin[k]:begin[k + 1], across] = uv[begin[k], across]
        self.uv = np.clip(uv, 0, 1) * self.pixels
        if self.pixels[1] > self.pixels[0]:
            self.uv, self.pixels = np.stack([self.uv[:, 1], self.pixels[0] - self.uv[:, 0]], 1), self.pixels[::-1].copy()


def rings_of(shape, faces):
    """A cable of kit.tube: its corners come ring after ring, and two faces close the ends. Returns the corners of one ring, or 0."""
    corners = np.unique(shape.corner[shape.loops(faces)])
    for f in faces[np.argsort(-shape.total[faces])[:2]] if len(faces) else ():
        n = shape.total[f]
        if len(corners) % n == 0 and len(corners) // n >= 4 and corners[-1] - corners[0] + 1 == len(corners):
            own = np.sort(shape.corner[shape.start[f]:shape.start[f] + n])
            if own[-1] - own[0] == n - 1 and (own[0] == corners[0] or own[-1] == corners[-1]) and len(faces) == n * (len(corners) // n - 1) + 2:
                return n
    return 0


class Cable(Piece):
    """One strip, as long as the cable. In the middle of it lies the side that is seen best."""

    def __init__(self, shape, faces, whole, n, density):
        self.shape, self.density, self.bar = shape, density, True
        first = shape.corner[shape.loops(whole)].min()
        count = (len(whole) - 2) // n + 1
        middle = shape.co[first:first + n * count].reshape(count, n, 3).mean(1)
        steps = np.linalg.norm(np.diff(middle, axis=0), axis=1)
        self.length = np.r_[0, np.cumsum(steps)]
        radius = np.linalg.norm(shape.co[first] - middle[0])
        ring = lambda f: (shape.corner[shape.start[f]:shape.start[f] + shape.total[f]] - first) // n
        sides = [f for f in faces if len(set(ring(f))) == 2]
        self.faces = sides
        self.weight = float(shape.area[sides].sum())
        self.size = np.array([self.length[-1], 2 * math.pi * radius]) * density
        self.pixels = np.array([min(STRIP, max(1, math.ceil(self.size[0]))), 1 if self.size[1] < 3 else math.ceil(self.size[1])])
        if not sides:
            return
        high = middle[:, 2].mean() + shape.objects[0].location.z > 5
        view = np.array([0, -0.5, -1.0 if high else 1.0])
        slot = {f: self.slot(f, first, n) for f in sides}
        good = np.zeros(n)
        for f in sides:
            good[slot[f]] += shape.area[f] * shape.open[f] * max(0, shape.normal[f] @ view)
        turn = n // 2 - int(np.argmax(good))
        self.at, self.uv, self.flat = shape.loops(sides), [], np.zeros((0, 2))
        for f in sides:
            here = (slot[f] + turn) % n
            for v in shape.corner[shape.start[f]:shape.start[f] + shape.total[f]] - first:
                up = here if v % n == slot[f] else here + 1
                self.uv.append((self.length[v // n] / self.length[-1], up / n))
        self.uv = np.array(self.uv) * self.pixels
        self.look = view / np.linalg.norm(view)

    def slot(self, f, first, n):
        k = sorted(set((self.shape.corner[self.shape.start[f]:self.shape.start[f] + self.shape.total[f]] - first) % n))
        return k[0] if k[1] - k[0] == 1 else k[1]

    def finish(self):
        pass


def cut_up(shape, density):
    """Makes the pieces of one shape."""
    density = density * fine(shape.name)
    pieces, later, cables = [], [], []
    faces_of = defaultdict(list)
    for f in np.flatnonzero(shape.seen):
        faces_of[shape.part[f]].append(f)
    neighbours = defaultdict(set)
    for a, b in shape.pairs:
        neighbours[a].add(b)
        neighbours[b].add(a)
    sizes, thick = {}, {}
    for part, faces in faces_of.items():
        co = shape.co[shape.corner[shape.loops(faces)]]
        sizes[part] = float(np.linalg.norm(co.max(0) - co.min(0)))
        thick[part] = float(np.sort(co.max(0) - co.min(0))[1])
    whole = defaultdict(list)
    for f, p in enumerate(shape.part):
        whole[p].append(f)
    anchors = {p for p, faces in faces_of.items() if not shape.black[faces].all() and (not shape.metal[faces].all() or sizes[p] > 1.0 and thick[p] > 0.03)}
    if faces_of and not anchors:
        anchors = {max(sizes, key=sizes.get)}
    for part, faces in faces_of.items():
        faces = np.array(faces)
        if part not in anchors:
            later.append(faces)
            continue
        scale = density * (FINE_METAL if shape.metal[faces].all() else 1)
        n = rings_of(shape, np.array(whole[part]))
        if n and sizes[part] * scale >= 2.2:
            cables.append(Cable(shape, faces, np.array(whole[part]), n, scale))
            continue
        axes = frame_of(shape, faces)
        ways = np.concatenate([axes, -axes])
        fit = shape.normal[faces] @ ways.T + np.array([2, 1, 3, 2, 1, 3]) * 1e-3
        way = dict(zip(faces.tolist(), np.argmax(fit, 1).tolist()))
        if sizes[part] * scale < 2.2:  # one pixel for the whole part, from the side that is seen best
            best = int(np.argmax([(shape.area[faces] * shape.open[faces] * np.maximum(0, shape.normal[faces] @ w)).sum() for w in ways]))
            way = dict.fromkeys(way, best)
        group = {}
        for f in way:  # neighbours that look the same way
            if f in group:
                continue
            group[f], open_ = f, [f]
            while open_:
                for k in neighbours[open_.pop()]:
                    if k in way and k not in group and way[k] == way[f]:
                        group[k] = f
                        open_.append(k)
        members = defaultdict(list)
        for f, g in group.items():
            members[g].append(f)
        make = lambda fs, w: Piece(shape, fs, ways[(w % 3 + 1) % 3], ways[(w % 3 + 2) % 3] * (1 if w < 3 else -1), ways[w], scale)
        mine = {g: make(fs, way[g]) for g, fs in members.items()}
        # Bevels and narrow sides go to the biggest piece beside them.
        everything = sum(p.weight for p in mine.values())
        for g in sorted(mine, key=lambda g: mine[g].weight):
            piece = mine[g]
            if min(piece.size) >= 1.0 or len(mine) == 1:
                continue
            near = shape.name.startswith(NEAR)
            if max(piece.high - piece.low) >= (0.15 if near else BAR) and piece.weight > (0.01 if near else SHARE) * everything:
                continue
            beside = {group[k] for f in piece.faces for k in neighbours[f] if k in group} - {g}
            if not beside:
                continue
            host = max(beside, key=lambda k: mine[k].weight)
            if mine[host].weight < piece.weight:
                continue
            for f in piece.faces:
                group[f] = host
            mine[host].faces += piece.faces
            mine[host].measure()
            del mine[g]
        pieces += mine.values()
    pieces = [part for whole in side_by_side(pieces) for part in shorten(whole)]
    pieces += [c for c in cables if c.faces]
    for piece in pieces:
        piece.finish()
    shape.pieces, shape.later = pieces, later
    return pieces


def side_by_side(pieces):
    """Joins pieces of one plane that touch, such as the panels of a wall. They must not cover each other."""
    whole, planes = {i: [i] for i in range(len(pieces))}, defaultdict(list)
    home = list(whole)
    cover = lambda a, b: (np.maximum(a.low, b.low) - np.minimum(a.high, b.high) < -0.004).all()
    for i, p in enumerate(pieces):
        if min(p.size) >= 1.0:
            planes[tuple(np.round(p.look, 4)) + tuple(np.round(p.u, 4)) + (p.density,)].append(i)
    for same in planes.values():
        for n, i in enumerate(same):
            for k in same[n + 1:]:
                a, b = pieces[i], pieces[k]
                gap = np.maximum(a.low, b.low) - np.minimum(a.high, b.high)
                one, two = home[i], home[k]
                if one == two or abs(a.deep - b.deep) > 0.008 or (gap > 0.035).any():
                    continue
                if any(cover(pieces[m], pieces[o]) for m in whole[one] for o in whole[two]):
                    continue
                for m in whole[two]:
                    home[m] = one
                whole[one] += whole.pop(two)
    done = []
    for members in whole.values():
        parts = [pieces[m] for m in members]
        first = parts[0]
        if len(parts) > 1:
            first.faces = [f for p in parts for f in p.faces]
            first.measure()
        done.append(first)
    return done


def shorten(piece):
    """Cuts a wall of 90 m at a column. The parts are cut between their faces."""
    long = int(np.argmax(piece.high - piece.low))
    if not piece.shape.name.startswith(WALLS) or (piece.high - piece.low)[long] <= LONGEST + 0.5:
        return [piece]
    axis = (piece.u, piece.v)[long]
    begin = np.cumsum(np.r_[0, piece.shape.total[piece.faces]])
    along = piece.flat[:, long]
    if (np.maximum.reduceat(along, begin[:-1]) - np.minimum.reduceat(along, begin[:-1])).max() > 3:
        piece.bar = True
        return [piece]
    middle = np.add.reduceat(piece.flat[:, long], begin[:-1]) / piece.shape.total[piece.faces]
    sign = 1 if axis.sum() > 0 else -1
    bins = np.floor((middle * sign + 30) / LONGEST).astype(int)
    parts = [Piece(piece.shape, np.array(piece.faces)[bins == b], piece.u, piece.v, piece.look, piece.density) for b in np.unique(bins)]
    assert all((p.high - p.low)[long] < LONGEST + 0.6 for p in parts), piece.shape.name
    return parts


class Full(Exception):
    pass


def pack(sizes, width, height):
    """Puts rectangles into a page, with GAP between them. Tries some orders, because one of them often fits where another does not."""
    orders = (lambda w, h: (-h, -w), lambda w, h: (-w * h, -w), lambda w, h: (-w, -h), lambda w, h: (-(w + 2 * h), -h))
    for order in orders:
        for split in (0, 1):
            try:
                return pack_in(sorted(range(len(sizes)), key=lambda i: order(*sizes[i])), split, sizes, width, height)
            except Full:
                pass
    raise Full


def pack_in(order, split, sizes, width, height):
    """Each one goes into the free place that fits best. split: how the rest of that place is divided."""
    free = np.array([[0, 0, width + GAP, height + GAP]])
    places = np.zeros((len(sizes), 2), int)
    for i in order:
        w, h = sizes[i][0] + GAP, sizes[i][1] + GAP
        fits = np.flatnonzero((free[:, 2] >= w) & (free[:, 3] >= h))
        if not len(fits):
            raise Full
        rest = free[fits, 2:] - (w, h)
        k = fits[np.lexsort((free[fits, 0], free[fits, 1], rest.min(1)))[0]]
        x, y, fw, fh = free[k]
        places[i] = x, y
        right, up = (x + w, y, fw - w, h), (x, y + h, fw, fh - h)
        if (fw - w > fh - h) if split == 0 else ((fw - w) * fh > (fh - h) * fw):
            right, up = (x + w, y, fw - w, fh), (x, y + h, w, fh - h)
        new = [r for r in (right, up) if r[2] > GAP and r[3] > GAP]
        free = np.concatenate([np.delete(free, k, 0), np.array(new, int).reshape(-1, 4)])
    return places


def block(pieces):
    """A small page of its own for a shape that has copies."""
    sizes = [p.pixels for p in pieces]
    area = sum((w + GAP) * (h + GAP) for w, h in sizes)
    best = None
    for wide in {max(w for w, _ in sizes), *(max(int(math.sqrt(area) * k), max(w for w, _ in sizes)) for k in (0.8, 1.2, 1.7, 2.4))}:
        high = max(int(area / (wide + GAP)) - GAP, max(h for _, h in sizes))
        while True:
            try:
                places = pack(sizes, wide, high)
                break
            except Full:
                high = high + max(1, high // 24)
        used = (places + sizes).max(0)
        if best is None or (used[0] + GAP) * (used[1] + GAP) < (best[1][0] + GAP) * (best[1][1] + GAP):
            best = places, used
    return best


def lay_out(shapes, size, density):
    """Pieces of a map, at this density. Raises Full if they do not fit."""
    border = GAP // 2
    items, area = [], 0
    for shape in shapes:
        pieces = cut_up(shape, density)
        if not pieces:
            continue
        if len(shape.objects) > 1:
            places, used = block(pieces)
            items += [(used, obj, shape, None) for obj in shape.objects]
            shape.block = places
        else:
            items += [(p.pixels, shape.objects[0], shape, p) for p in pieces]
    area = sum((s[0] + GAP) * (s[1] + GAP) for s, *_ in items)
    print(f"UV density {density:.1f}: {len(items)} pieces and blocks, {area / (size + GAP) ** 2:.0%} of the page", flush=True)
    if area > (size + GAP) ** 2:
        raise Full
    places = pack([s for s, *_ in items], size - 2 * border, size - 2 * border) + border
    for shape in shapes:
        shape.offsets = {}
    for (_, obj, shape, piece), at in zip(items, places):
        if piece is None:
            shape.offsets.setdefault(shape.objects[0].name, at)
            shape.offsets[obj.name] = at
        else:
            shape.offsets[obj.name] = np.zeros(2, int)
            piece.place = at
            shape.uv[piece.at] = piece.uv + at
    for shape in shapes:
        if len(shape.objects) > 1 and shape.pieces:
            home = shape.offsets[shape.objects[0].name]
            for piece, at in zip(shape.pieces, shape.block):
                piece.place = at + home
                shape.uv[piece.at] = piece.uv + piece.place
            shape.offsets = {name: at - home for name, at in shape.offsets.items()}


def lends(shape, f):
    """The pixel in the middle of a face, and whether that face really covers the middle of the pixel."""
    uv = shape.uv[shape.start[f]:shape.start[f] + shape.total[f]]
    at = np.floor(uv.mean(0)) + 0.5
    side, to = np.roll(uv, -1, 0) - uv, at - uv
    turn = side[:, 0] * to[:, 1] - side[:, 1] * to[:, 0]
    return at, bool((turn > 1e-6).all() or (turn < -1e-6).all())


def borrow(shape):
    """Hidden faces and small metal parts read one pixel of a piece nearby that looks the same way and is not covered."""
    if not shape.pieces:
        return
    every = [f for p in shape.pieces for f in p.faces if shape.normal[f] @ p.look > 0.5] or [p.faces[0] for p in shape.pieces]
    own = [f for f in every if shape.open[f] > 0.4 and lends(shape, f)[1]] or every
    tree = KDTree(len(own))
    middle = lambda f: shape.co[shape.corner[shape.start[f]:shape.start[f] + shape.total[f]]].mean(0)
    for i, f in enumerate(own):
        tree.insert(middle(f), i)
    tree.balance()
    has = np.zeros(len(shape.area), bool)
    for p in shape.pieces:
        has[p.faces] = True
    for faces in shape.later + [[f] for f in np.flatnonzero(~has & ~np.isin(np.arange(len(has)), np.concatenate(shape.later) if shape.later else []))]:
        look = (shape.normal[faces] * (shape.area[faces] * (shape.open[faces] + 0.01))[:, None]).sum(0)
        look = look / max(np.linalg.norm(look), 1e-12)
        near = tree.find_n(middle(faces[0]), 40)
        i = min(near, key=lambda n: (n[2] + 0.05) * (1.5 - look @ shape.normal[own[n[1]]]))[1]
        shape.uv[shape.loops(faces)] = lends(shape, own[i])[0]


def write(shape, size, group):
    for mesh in {o.data for o in shape.objects}:
        layer = mesh.uv_layers.get(LAYER) or mesh.uv_layers.new(name=LAYER)
        layer.data.foreach_set("uv", (shape.uv / size).astype(np.float32).ravel())
        mesh.uv_layers["UVMap"].active_render = True
        mesh.uv_layers.active = mesh.uv_layers["UVMap"]
    for obj in shape.objects:
        du, dv = shape.offsets.get(obj.name, (0, 0))
        obj["light_map"], obj["light_offset"] = group, (float(du / size), float(dv / size), 0.0)


def cut_floor(obj):
    """The floor is one big face. It gets one cut, in a joint of the slabs. All its other data go on in a straight line."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    if len(bm.faces) == 1:
        bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=(FLOOR_CUT, 0, 0), plane_no=(1, 0, 0))
    assert len(bm.faces) == 2
    bm.to_mesh(obj.data)
    bm.free()


def flat_on_floor(obj):
    """Coordinates of the floor map for the floor itself and the paint and dirt on it."""
    mesh, matrix = obj.data, np.array(obj.matrix_world)
    layer = mesh.uv_layers.get(LAYER) or mesh.uv_layers.new(name=LAYER)
    for face in mesh.polygons:
        co = np.array([mesh.vertices[v].co for v in face.vertices]) @ matrix[:3, :3].T + matrix[:3, 3]
        side = co[:, 0].mean() >= FLOOR_CUT
        shift = np.array(floor_uv(FLOOR_CUT, 0)) - np.array(floor_uv(FLOOR_CUT - 1, 0)) - (FLOOR_PX, 0)
        for loop, (x, y, _) in zip(face.loop_indices, co):
            u, v = floor_uv(x, y)
            if side != (x >= FLOOR_CUT):  # a corner beyond the cut belongs to the strip of its face
                u, v = (u + shift[0], v + shift[1]) if side else (u - shift[0], v - shift[1])
            layer.data[loop].uv = (u / SIZE["floor"], v / SIZE["floor"])
    mesh.uv_layers.active = mesh.uv_layers["UVMap"]
    obj["light_map"], obj["light_offset"] = "floor", (0.0, 0.0, 0.0)


def on_something(objects, shapes):
    """Dirt that is not on the floor reads the piece under it. It becomes an object of its own for each map."""
    made = []
    groups = {"walls": [], "props": []}
    for group, some in shapes.items():
        groups[group] = [(s, p, s.objects[0].matrix_world) for s in some if len(s.objects) == 1 for p in s.pieces]
    points, faces, owner = [], [], []
    for group, pieces in groups.items():
        for shape, piece, matrix in pieces:
            for f in piece.faces:
                corners = shape.corner[shape.start[f]:shape.start[f] + shape.total[f]]
                faces.append(list(range(len(points), len(points) + len(corners))))
                points += [matrix @ Vector(shape.co[v]) for v in corners]
                owner.append((group, shape, piece, matrix, f))
    tree = BVHTree.FromPolygons(points, faces)
    for obj in objects:
        found, wrong = {}, set()
        for face in obj.data.polygons:
            middle = obj.matrix_world @ face.center
            if middle.z < 0.004 and abs(face.normal.z) > 0.9:
                found[face.index], under = ("floor", None, None, None, None), Vector((0, 0, 1))
            else:
                _, under, k, _ = tree.find_nearest(middle)
                found[face.index] = owner[k]
            if (obj.matrix_world.to_3x3() @ face.normal).dot(under) < 0:
                wrong.add(face.index)
        if wrong:
            turn_faces(obj.data, wrong)
            print("UV turned", len(wrong), "faces of", obj.name, "away from what they lie on", flush=True)
        for group in ("floor", "walls", "props"):
            mine = [f for f, o in found.items() if o[0] == group]
            if not mine:
                continue
            part = obj
            if len(mine) < len(found):  # split it
                part = bpy.data.objects.get(f"{obj.name}_{group}") or bpy.data.objects.new(f"{obj.name}_{group}", obj.data.copy())
                part.data.name = part.name
                part.matrix_world = obj.matrix_world
                for c in obj.users_collection:
                    if part.name not in c.objects:
                        c.objects.link(part)
            if group == "floor":
                keep(part, mine)
                flat_on_floor(part)
            else:
                size, layer = SIZE[group], part.data.uv_layers.get(LAYER) or part.data.uv_layers.new(name=LAYER)
                for f in mine:
                    _, shape, piece, matrix, under = found[f]
                    back = matrix.inverted() @ obj.matrix_world
                    if isinstance(piece, Cable):  # it is unrolled, so only the face under the dirt says where the pixels are
                        ring = slice(shape.start[under], shape.start[under] + shape.total[under])
                        know, here = shape.co[shape.corner[ring]], shape.uv[ring]
                    else:
                        know, here = piece.flat, shape.uv[piece.at]
                    fit = np.linalg.lstsq(know - know.mean(0), here - here.mean(0), rcond=None)[0]
                    for loop in part.data.polygons[f].loop_indices:
                        co = np.array(back @ part.data.vertices[part.data.loops[loop].vertex_index].co)
                        spot = co if isinstance(piece, Cable) else np.clip([co @ piece.u, co @ piece.v], piece.low, piece.high)
                        at = (spot - know.mean(0)) @ fit + here.mean(0)
                        layer.data[loop].uv = np.clip(at, piece.place, piece.place + piece.pixels) / size
                keep(part, mine)
                part.data.uv_layers.active = part.data.uv_layers["UVMap"]
                part["light_map"], part["light_offset"] = group, (0.0, 0.0, 0.0)
            made.append(part)
        if obj not in made:
            bpy.data.objects.remove(obj)
    return made


def keep(obj, faces):
    import bmesh
    if len(faces) == len(obj.data.polygons):
        return
    faces = set(faces)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in faces], context="FACES")
    bm.to_mesh(obj.data)
    bm.free()


def turn_out(mesh):
    """Turns closed parts that are inside out. Cycles shows both sides of a face, Three.js only one, and here they would count as hidden."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(mesh)
    wrong, left = [], set(bm.faces)
    while left:
        part, open_ = [], [left.pop()]
        while open_:
            face = open_.pop()
            part.append(face)
            for k in {k for e in face.edges for k in e.link_faces} & left:
                left.remove(k)
                open_.append(k)
        if all(len(e.link_faces) == 2 for f in part for e in f.edges):
            middle = sum((f.calc_center_median() for f in part), Vector()) / len(part)
            if sum((f.calc_center_median() - middle).dot(f.normal) * f.calc_area() for f in part) < -1e-8:
                wrong.append(part)
    faces = {f.index for part in wrong for f in part}
    bm.free()
    if faces:
        turn_faces(mesh, faces)
        print("UV turned", len(wrong), "parts of", mesh.name, "the right way out", flush=True)


def turn_faces(mesh, faces):
    """The shading normals are stored for each corner. They have to turn with their faces."""
    import bmesh
    looks = [n.vector.copy() for n in mesh.corner_normals]
    old = {(f, mesh.loops[l].vertex_index): -looks[l] for f in faces for l in mesh.polygons[f].loop_indices}
    custom = mesh.has_custom_normals
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.ensure_lookup_table()
    bmesh.ops.reverse_faces(bm, faces=[bm.faces[f] for f in faces])
    bm.to_mesh(mesh)
    bm.free()
    if custom:
        for f in faces:
            for l in mesh.polygons[f].loop_indices:
                looks[l] = old[f, mesh.loops[l].vertex_index]
        mesh.normals_split_custom_set(looks)
        assert min(a.dot(b.vector) for a, b in zip(looks, mesh.corner_normals)) > 0.999, mesh.name


def examine(group, shapes, density):
    """Checks the finished map: the gap between pieces, faces that cover each other inside a piece, and stretching."""
    size = SIZE[group]
    page = np.zeros((size + GAP, size + GAP), np.int32)
    twice = whole = 0
    even, area = [], []
    for shape in shapes:
        for piece in shape.pieces:
            uv, low = shape.uv[piece.at], piece.place
            assert (uv > low - 0.01).all() and (uv < low + piece.pixels + 0.01).all(), (shape.name, "leaves its place")
            for at in shape.offsets.values():
                x, y = low + at
                assert x >= 0 and y >= 0 and x + piece.pixels[0] <= size and y + piece.pixels[1] <= size, (shape.name, "leaves the page")
                page[y:y + piece.pixels[1] + GAP, x:x + piece.pixels[0] + GAP] += 1
            # How often is the middle of each pixel covered by a face that looks out of the piece?
            count, begin = np.zeros(piece.pixels[::-1], int), np.cumsum(np.r_[0, shape.total[piece.faces]])
            for k, f in enumerate(piece.faces):
                if not isinstance(piece, Cable) and shape.normal[f] @ piece.look < 0.2:
                    continue
                ring = uv[begin[k]:begin[k + 1]] - low
                x0, y0 = np.maximum(np.ceil(ring.min(0) - 0.5), 0).astype(int)
                x1, y1 = np.minimum(np.floor(ring.max(0) - 0.5) + 1, piece.pixels).astype(int)
                if x1 <= x0 or y1 <= y0:
                    continue
                px, py = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
                inside = np.zeros(px.shape, bool)
                for (ax, ay), (bx, by) in zip(ring, np.roll(ring, -1, 0)):
                    cross = (ay > py) != (by > py)
                    if by != ay:
                        inside ^= cross & (px < (bx - ax) * (py - ay) / (by - ay) + ax)
                count[y0:y1, x0:x1] += inside
            twice, whole = twice + int((count > 1).sum()), whole + int((count > 0).sum())
            if min(piece.size) >= 4:
                ratio = np.sort(piece.pixels) / np.sort(piece.size)
                even.append(ratio.max() / ratio.min())
                area.append(piece.weight)
    even, area = np.array(even), np.array(area)
    print(f"UV {group}: {int((page > 1).sum())} pixels where a gap is smaller than {GAP}, {twice} of {whole} pixels covered twice inside a piece, "
          f"{area[even < 1.2].sum() / area.sum():.1%} of the area of pieces over 4 pixels keeps its shape within 20%", flush=True)
    return page


def build(start):
    """start: the pixels per metre to try first, for each map. Takes the finest layout that fits. Returns the pixels per metre."""
    every = {o: group_of(o) for o in bpy.context.scene.objects}
    layers = [o for o in every if o.name.startswith(ON_SOMETHING)]
    solid = [o for o, g in every.items() if g and o not in layers and (g != "floor" or o.name == "floor")]
    for mesh in {o.data for o, g in every.items() if g and o not in layers}:
        turn_out(mesh)
    shapes = {"walls": {}, "props": {}}
    for obj in sorted((o for o, g in every.items() if g in shapes and o not in layers), key=lambda o: o.name):
        shape = Shape(obj)
        known = shapes[every[obj]].setdefault(shape.key(), shape)
        if known is not shape:
            known.objects.append(obj)
    shapes = {group: list(some.values()) for group, some in shapes.items()}
    for group, some in shapes.items():
        look_around(some, solid, UP[group])
    used = {"floor": FLOOR_PX}
    for group, some in shapes.items():
        density = start[group]
        while True:
            try:
                lay_out(some, SIZE[group], density)
                break
            except Full:
                density *= 0.97
        used[group] = density
        for shape in some:
            borrow(shape)
            write(shape, SIZE[group], group)
        examine(group, some, density)
    for obj, group in every.items():
        if group == "floor":
            if obj.name == "floor":
                cut_floor(obj)
            flat_on_floor(obj)
    on_something(layers, shapes)
    return used, shapes
