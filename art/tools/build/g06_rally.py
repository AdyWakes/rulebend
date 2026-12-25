"""G6, option A: makes an ordinary small test car out of the CC0 "Rally Car" of tevy.dev.

Takes off the rally parts, paints over the stripes and the mud, and fits the body to the physics. The file faces -y
and is 4.050 m long, 1.798 m wide over the doors and 1.440 m high without the scoop. Its wheelbase is 2.500 m already.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from g06_new_body import blob
from kit import Build

HOME = "CAR_A_RALLY"
# Lamp bank, roof scoop, roll cage and mud flaps. The wheels and calipers of G9 replace its own.
OFF = ("light_pod", "roof_scoop", "roll_cage", "mud_flaps", "caliper", "wheel_FL", "wheel_FR", "wheel_RL", "wheel_RR")
LOOK = [("paint", "paint"), ("livery", "paint"), ("mud", "paint"), ("trim_matte", "plastic"), ("trim_gloss", "seal"), ("reflector", "chrome"), ("light_front", "bulb"),
        ("light_rear", "red"), ("lamp_red", "red"), ("lamp_amber", "amber"), ("panel_gap", "seal"), ("interior", "inside"), ("chrome", "steel"), ("mirror_glass", "mirror"),
        ("backlight", "black_glass"), ("glass", "glass"), ("leather", "cloth"), ("screen", "black_glass")]
NOSE, FRONT, REAR, TAIL = 2.025, 1.205, -1.295, -2.025  # measured in the file
WIDE, HIGH = 0.9733, 0.970  # 2.7% narrower, 3.0% lower: 1.750 m over the doors, roof at 1.397 m
OLD_ARCH, NEW_ARCH, AXLE_Z = 0.352, 0.374, 0.315


def step(t):
    t = np.clip(t, 0, 1)
    return t * t * t * (t * (6 * t - 15) + 10)


def fit(p):
    """The file's points to the place and size of the physics car. p: x to the left, -y forwards, z up."""
    d, y, z = -p[:, 1], p[:, 0] * WIDE, p[:, 2] * HIGH
    x = d - FRONT - 0.75  # both axles are right with this. The rest is bumpers.
    start = FRONT + 0.36
    t = np.clip((d - start) / (NOSE - start), 0, None)
    x = x - (NOSE - FRONT - 0.75) * (0.55 * t + 0.45 * t * t)  # nose 7 cm back, only in front of the arch
    start = REAR - 0.36
    t = np.clip((start - d) / (start - TAIL), 0, None)
    x = x - (0.75 - (REAR - TAIL)) * (0.55 * t + 0.45 * t * t)  # tail 2 cm longer
    # Lower body: the arches need new room for a tyre of 0.32 m.
    for axle in (-0.75, -3.25):
        a, b = x - axle, z - 0.32
        r = np.maximum(np.hypot(a, b), 1e-6)
        ca, sa, off = a / r, b / r, 0.32 - AXLE_Z * HIGH
        qa = (ca / OLD_ARCH) ** 2 + (sa / (OLD_ARCH * HIGH)) ** 2
        qb = sa * off / (OLD_ARCH * HIGH) ** 2
        qc = (off / (OLD_ARCH * HIGH)) ** 2 - 1
        edge = (-qb + np.sqrt(np.maximum(qb * qb - qa * qc, 0))) / qa  # the old arch in this direction
        push = (NEW_ARCH - edge) * (1 - step((r - edge - 0.004) / 0.16)) * step((np.abs(y) - 0.45) / 0.15) * step((r - 0.20) / 0.08)
        x, z = x + ca * push, z + sa * push
    return np.stack([x, y, z], -1)


def calm(obj, paint, rounds=14):
    """Evens out the normals of the painted faces. The points stay where they are."""
    mesh = obj.data
    n = len(mesh.vertices)
    sums = np.zeros((n, 3))
    loops = np.empty(len(mesh.loops), np.int32)
    mesh.loops.foreach_get("vertex_index", loops)
    corner = np.empty(len(mesh.loops) * 3, np.float32)
    mesh.corner_normals.foreach_get("vector", corner)
    corner = corner.reshape(-1, 3).astype(float)
    on = np.zeros(len(loops), bool)
    area = np.zeros(len(loops))
    edges = set()
    for f in mesh.polygons:
        if f.material_index in paint:
            on[f.loop_indices] = True
            area[f.loop_indices] = max(f.area, 1e-9)
            vs = list(f.vertices)
            edges |= {tuple(sorted((a, b))) for a, b in zip(vs, vs[1:] + vs[:1])}
    if not on.any():
        return
    np.add.at(sums, loops[on], corner[on] * area[on, None])
    unit = lambda q: q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-12)
    v = unit(sums)
    e = np.array(sorted(edges))
    p = np.empty(n * 3, np.float32)
    mesh.vertices.foreach_get("co", p)
    p = p.reshape(-1, 3)
    long = np.linalg.norm(p[e[:, 0]] - p[e[:, 1]], axis=1)
    for _ in range(rounds):
        w = np.clip(((v[e[:, 0]] * v[e[:, 1]]).sum(1) - 0.94) / 0.05, 0, 1) / (long + 0.01)
        new = v * 60
        np.add.at(new, e[:, 0], v[e[:, 1]] * w[:, None])
        np.add.at(new, e[:, 1], v[e[:, 0]] * w[:, None])
        v = unit(new)
    same = (v[loops] * corner).sum(1) > 0.90  # real edges keep their own normals
    corner[on & same] = v[loops][on & same]
    mesh.normals_split_custom_set(unit(corner).tolist())


def build(path, m):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    bpy.context.view_layer.update()
    new = [o for o in bpy.data.objects if o not in before]
    home = bpy.data.collections[HOME]
    kept = []
    for o in new:
        if o.type != "MESH" or o.name.startswith(OFF):
            continue
        mesh = o.data.copy()
        mesh.transform(o.matrix_world)
        if o.matrix_world.determinant() < 0:
            mesh.flip_normals()
        kept.append((o.name, mesh))
    for o in new:
        bpy.data.objects.remove(o)
    for name, mesh in kept:
        obj = bpy.data.objects.new("car_a_" + name.lower().replace("_body", ""), mesh)
        home.objects.link(obj)
        mesh.name = obj.name
        slots = [next(new for old, new in LOOK if s.name.startswith(old)) for s in mesh.materials]
        normals = np.empty(len(mesh.loops) * 3, np.float32)
        mesh.corner_normals.foreach_get("vector", normals)
        p = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get("co", p)
        p = p.reshape(-1, 3).astype(float)
        if name == "exhaust":  # a rally pipe of 9 cm becomes one of 5 cm
            mid = np.array([p[:, 0].mean(), 0, p[:, 2].mean()])
            p = (p - mid) * (0.55, 1, 0.55) + mid
        # Normals turn with the shape: their two tangents are carried along.
        n = normals.reshape(-1, 3).astype(float)
        loops = np.empty(len(mesh.loops), np.int32)
        mesh.loops.foreach_get("vertex_index", loops)
        t1 = np.cross(n, np.where(np.abs(n[:, :1]) < 0.7, [[1.0, 0, 0]], [[0, 1.0, 0]]))
        t1 /= np.linalg.norm(t1, axis=1, keepdims=True)
        t2, h, at = np.cross(n, t1), 1e-3, p[loops]
        d1, d2 = (fit(at + h * t) - fit(at - h * t) for t in (t1, t2))
        turned = np.cross(d1, d2)
        turned /= np.maximum(np.linalg.norm(turned, axis=1, keepdims=True), 1e-12)
        mesh.vertices.foreach_set("co", fit(p).ravel().astype(np.float32))
        # one slot for each material
        names = sorted(set(slots))
        index = np.empty(len(mesh.polygons), np.int32)
        mesh.polygons.foreach_get("material_index", index)
        mud = np.array([s.name.startswith("mud") for s in mesh.materials])[index]
        index = np.array([names.index(s) for s in slots])[index]
        if name == "body":  # in front of the wheels the mud lay on the black bumper, not on paint
            centre = np.empty(len(mesh.polygons) * 3, np.float32)
            mesh.polygons.foreach_get("center", centre)
            x, _, z = centre.reshape(-1, 3).T  # these points are in their new place already
            index[mud & (x > -0.40) & (z < 0.430)] = names.index("plastic")
        mesh.materials.clear()
        for s in names:
            mesh.materials.append(m[s])
        mesh.polygons.foreach_set("material_index", index)
        mesh.normals_split_custom_set(turned.tolist())
        mesh.update()
        weld(obj)
        calm(obj, {names.index("paint")} if "paint" in names else set())
    spikes(home, m)
    plate(m, home)
    handles(m)


def spikes(home, m):
    """The dark strips in the panel gaps of the file have corners that stick out through the paint, up to some
    centimetres. They are pushed back below the surface."""
    points, every, faces = [], [], []
    for o in home.objects:
        paint = [i for i, x in enumerate(o.data.materials) if x == m["paint"]]
        base = len(points)
        points += [v.co.copy() for v in o.data.vertices]
        every += [[base + v for v in f.vertices] for f in o.data.polygons]
        faces += [([base + v for v in f.vertices], f.center.copy(), f.normal.copy()) for f in o.data.polygons if f.material_index in paint and f.normal.z > -0.5]
    # Only the paint that is seen from outside is a guide, not the edges folded into the gaps.
    everything = BVHTree.FromPolygons(points, every)
    faces = [f for f, c, n in faces if everything.ray_cast(c + n * 0.001, n, 0.05)[0] is None]
    tree = BVHTree.FromPolygons(points, faces)
    moved, worst = 0, 0.0
    for o in home.objects:
        mesh = o.data
        inner = {"car_a_bays": ("plastic", "seal", "inside"), "car_a_bonnet": ("inside",)}.get(o.name)
        if inner:  # the box of the engine bay and the inner sheet of the bonnet: at least 12 mm below the paint
            slots = [i for i, x in enumerate(mesh.materials) if x in [m[k] for k in inner]]
            shown = {v for f in mesh.polygons if f.material_index not in slots for v in f.vertices}
            for i in {v for f in mesh.polygons if f.material_index in slots for v in f.vertices} - shown:
                v = mesh.vertices[i]
                near, normal, _, _ = tree.find_nearest(v.co, 0.06)
                if near is not None and v.co.z > 0.45 and (v.co - near).dot(normal) > -0.012:
                    worst, moved = max(worst, (v.co - near).dot(normal)), moved + 1
                    v.co = near - normal * 0.014
        seal = [i for i, x in enumerate(mesh.materials) if x == m["seal"]]
        paint = [i for i, x in enumerate(mesh.materials) if x == m["paint"]]
        painted = {v for f in mesh.polygons if f.material_index in paint for v in f.vertices}
        dark = {v for f in mesh.polygons if f.material_index in seal for v in f.vertices} - painted
        if "windshield" in o.name:  # its black frame must lie on the pillars, not half in them
            for i in dark:
                near, normal, _, _ = tree.find_nearest(mesh.vertices[i].co, 0.03)
                if near is not None and -0.02 < (mesh.vertices[i].co - near).dot(normal) < 0.003:
                    mesh.vertices[i].co = near + normal * 0.003
        if not any(k in o.name for k in ("body", "bonnet", "boot", "door")) or "glass" in o.name:
            continue
        for i in dark:
            v = mesh.vertices[i]
            if v.co.x > -0.20 and v.co.z < 0.66:  # lamps and grille
                continue
            near, normal, _, far = tree.find_nearest(v.co, 0.08)
            if near is None:
                continue
            out = (v.co - near).dot(normal)
            if 0.0008 < out:
                worst, moved = max(worst, out), moved + 1
                v.co = near - normal * 0.004
        mesh.update()
        seen, twice = set(), []  # pushed points can lay two dark faces on each other
        for f in mesh.polygons:
            key = tuple(round(c, 5) for c in f.center)
            if key in seen and f.material_index not in paint:
                twice.append(f.index)
            seen.add(key)
        if twice:
            drop(mesh, twice)
            mesh.update()
        if o.name == "car_a_bonnet":  # loose flaps of the inner sheet that lie across the gap, facing up
            slot = mesh.materials.find(m["inside"].name)
            flaps = []
            for f in mesh.polygons:
                if f.material_index == slot and f.normal.z > 0.25:
                    near, normal, _, _ = tree.find_nearest(f.center, 0.06)
                    if near is not None and (f.center - near).dot(normal) > -0.012:
                        flaps.append(f.index)
            drop(mesh, flaps)
            print("flaps removed from the bonnet:", len(flaps))
    print(f"spikes pushed back: {moved} points, up to {worst * 1000:.0f} mm")


def drop(mesh, faces):
    """Removes some faces. The normals of the others are kept."""
    keep = np.empty(len(mesh.loops) * 3, np.float32)
    mesh.corner_normals.foreach_get("vector", keep)
    keep, gone = keep.reshape(-1, 3), set(faces)
    keep = [tuple(keep[i]) for f in mesh.polygons if f.index not in gone for i in f.loop_indices]
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in gone], context="FACES")
    bm.to_mesh(mesh)
    bm.free()
    mesh.normals_split_custom_set(keep)


def weld(obj):
    """Joins points that lie on each other. The file splits them at each colour. Normals are kept."""
    mesh = obj.data
    keep = np.empty(len(mesh.loops) * 3, np.float32)
    mesh.corner_normals.foreach_get("vector", keep)
    keep = {(f.index, k): keep.reshape(-1, 3)[i] for f in mesh.polygons for k, i in enumerate(f.loop_indices)}
    bm = bmesh.new()
    bm.from_mesh(mesh)
    old = bm.faces.layers.int.new("old")
    first = bm.loops.layers.int.new("first")
    for f in bm.faces:
        f[old] = f.index
        for k, c in enumerate(f.loops):
            c[first] = k
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    normals = [tuple(keep[(f[old], c[first])]) for f in bm.faces for c in f.loops]
    bm.faces.layers.int.remove(old)
    bm.loops.layers.int.remove(bm.loops.layers.int["first"])
    bm.to_mesh(mesh)
    bm.free()
    mesh.normals_split_custom_set(normals)


def plate(m, home):
    """The same empty number plate as option B has in front, so that both are judged alike."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = (v.co.x * 0.006, v.co.y * 0.44, v.co.z * 0.098)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.0025, segments=2, profile=0.5, affect="EDGES")
    mesh = bpy.data.meshes.new("car_a_plate")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(m["plate"])
    obj = bpy.data.objects.new("car_a_plate", mesh)
    home.objects.link(obj)
    body = bpy.data.objects["car_a_body"]
    hit, at, normal, _ = body.ray_cast(Vector((0.5, 0, 0.375)), Vector((-1, 0, 0)))
    obj.location = at + normal * 0.003 if hit else (0, 0, 0.375)
    obj.data.transform(Matrix.Rotation(-math.asin(max(-0.5, min(0.5, normal.z))), 4, "Y"))


def handles(m):
    """The file only has a flat slot for each door handle. These are the bars of option B."""
    b = Build("car_a_handles", HOME, 63)
    for s in (-1, 1):
        b.add(blob((0.168, 0.020, 0.021), 4, 6), m["plastic"], Matrix.Translation((-2.200, s * 0.838, 0.824)))
    b.done(angle=40)
