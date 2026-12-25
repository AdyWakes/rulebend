"""G7: measures the panel gaps, the arches and hidden faults of the car.   blender -b art/source/car.blend --python art/tools/build/g07_check.py"""
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import g06_surface as g  # noqa: E402

car = bpy.data.collections["CAR_B_NEW"].objects
me = car["car_b_body"].data
co = np.array([v.co for v in me.vertices])
faces = [tuple(f.vertices) for f in me.polygons]
paint = np.array([not me.materials[f.material_index].name.startswith("car_rubber") for f in me.polygons])

# Panels: groups of faces that share points
parent = list(range(len(co)))


def find(i):
    while parent[i] != i:
        parent[i] = parent[parent[i]]
        i = parent[i]
    return i


for f in faces:
    for k in f[1:]:
        parent[find(k)] = find(f[0])
group = np.array([find(i) for i in range(len(co))])

# A gap starts where the paint ends and the dark wall begins.
sides = {}
for f, p in zip(faces, paint):
    for a, b in zip(f, f[1:] + f[:1]):
        sides.setdefault((min(a, b), max(a, b)), []).append(p)
rim = np.array([e for e, p in sides.items() if len(p) == 2 and p[0] != p[1]])
a, b = co[rim[:, 0]], co[rim[:, 1]]
owner, width = group[rim[:, 0]], []
for p, o in zip((a + b) / 2, owner):
    other = owner != o
    d, e = b[other] - a[other], p - a[other]
    t = np.clip((d * e).sum(1) / np.maximum((d * d).sum(1), 1e-12), 0, 1)[:, None]
    width.append(np.linalg.norm(e - t * d, axis=1).min())
width = np.array(width) * 1000
near = width[width < 8]
print(f"CHECK gaps: {len(set(owner.tolist()))} panels, {len(near)} places measured, middle {np.median(near):.2f} mm, 5 to 95% {np.percentile(near, 5):.2f} to {np.percentile(near, 95):.2f} mm")

# The arch: the lip, seen from the side
v = co * (-1, -1, 1)
for axle in g.AXLES:
    r = np.hypot(v[:, 0] - axle, v[:, 2] - g.WHEEL)
    at = r[(np.abs(v[:, 1]) > 0.80) & (v[:, 2] > 0.33) & (r < 0.40)]
    print(f"CHECK arch at {axle}: opening {at.min() * 1000:.1f} mm, tyre {g.WHEEL * 1000:.0f} mm, gap {(at.min() - g.WHEEL) * 1000:.1f} mm")

total = {}
for home in ("CAR_B_NEW", "WHEELS"):
    double = loose = scaled = tris = 0
    names = set()
    for o in bpy.data.collections[home].objects:
        m = o.data
        tris += sum(len(f.vertices) - 2 for f in m.polygons)
        p = np.array([v.co for v in m.vertices])
        used = {i for f in m.polygons for i in f.vertices}
        loose += len(p) - len(used)
        seen = {}
        for f in m.polygons:  # two faces on the same corners
            key = tuple(sorted(map(tuple, p[list(f.vertices)].round(6).tolist())))
            seen[key] = seen.get(key, 0) + 1
        double += sum(n - 1 for n in seen.values())
        scaled += any(abs(s - 1) > 1e-6 for s in o.scale)
        names |= {x.name for x in m.materials}
    print(f"CHECK {home}: {tris} triangles, {len(names)} materials, faces twice {double}, loose points {loose}, unapplied scale {scaled}")
for i in sorted((i for i in bpy.data.images if i.name.startswith("car_")), key=lambda i: i.name):
    print("CHECK texture", i.name, *i.size)
