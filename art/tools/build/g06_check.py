"""G6: measures both cars of car.blend.   blender -b art/source/car.blend --python art/tools/build/g06_check.py"""
import bmesh
import bpy
import numpy as np

AXLES, WHEEL = (-0.75, -3.25), 0.32
for home in ("CAR_A_RALLY", "CAR_B_NEW"):
    total = flipped = slivers = paint_faces = open_edges = many = 0
    points, mirrors, where = [], [], []
    for o in bpy.data.collections[home].objects:
        me = o.data
        painted = {i for i, m in enumerate(me.materials) if m.name.startswith("car_paint")}
        corner = np.empty(len(me.loops) * 3, np.float32)
        me.corner_normals.foreach_get("vector", corner)
        corner = corner.reshape(-1, 3)
        for f in me.polygons:
            total += len(f.vertices) - 2
            mean = corner[list(f.loop_indices)].mean(0)
            if f.area > 1e-7 and float(np.dot(mean, f.normal)) < 0:
                flipped += 1
                where.append((o.name, *(round(c, 2) for c in f.center)))
        bm = bmesh.new()
        bm.from_mesh(me)
        for f in bm.faces:
            if f.material_index in painted:
                paint_faces += 1
                area = f.calc_area()
                if area > 0 and max(e.calc_length() for e in f.edges) ** 2 / area > 40:
                    slivers += 1
        open_edges += sum(e.is_boundary for e in bm.edges)
        many += sum(len(e.link_faces) > 2 for e in bm.edges)
        bm.free()
        co = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3) @ np.array(o.matrix_world.to_3x3()).T + np.array(o.matrix_world.translation)
        (mirrors if "mirror" in o.name or "fittings" in o.name else points).append(co)
    p = np.concatenate(points)
    side = p[(np.abs(p[:, 1]) > 0.70) & (np.abs(p[:, 1]) < 0.86)]
    gaps = [np.hypot(side[:, 0] - a, side[:, 2] - WHEEL) for a in AXLES]
    size = p.max(0) - p.min(0)
    print(f"CHECK {home}: {total} triangles | length {size[0]:.4f} width {size[1]:.4f} height {p[:, 2].max():.4f}, with mirrors {2 * np.abs(np.concatenate(points + mirrors)[:, 1]).max():.3f}"
          f" | nose {p[:, 0].max():+.4f} tail {p[:, 0].min():+.4f}, lowest {p[:, 2].min():.3f}")
    print(f"CHECK   clearance around the tyres {min(g.min() for g in gaps) * 1000 - 320:.0f} mm | flipped faces {flipped} | thin slivers {slivers} of {paint_faces} painted faces"
          f" | open edges {open_edges}, edges with more than 2 faces {many}")
    if 0 < flipped < 20:
        print("CHECK   flipped:", where)
