"""Counts the full scene of mission 2 in one file: the hall with the finished car instead of the grey box.

  blender -b --factory-startup art/source/lab.blend --python-exit-code 1 --python art/tools/count.py -- FULL.blend

It puts the car into the hall exactly as render.py does, deletes the grey box and all hidden things, saves the result as
FULL.blend, opens that file again and counts every triangle in it. art/source is not changed. It fails above the limit of ART.md.
"""
import os
import sys

import bpy

LIMIT = 450_000
target = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
assert target != os.path.abspath(bpy.data.filepath)

with bpy.data.libraries.load(os.path.join(os.path.dirname(bpy.data.filepath), "car.blend"), link=False) as (there, here):
    here.collections = [n for n in there.collections if n == "CAR_B_NEW"]
bpy.context.scene.collection.children.link(here.collections[0])
bpy.data.objects.remove(bpy.data.objects["block_car"])
hidden = [o for o in bpy.data.objects if o.hide_render or any(c.name == "REF" for c in o.users_collection)]
print(f"COUNT left out, never rendered: {len(hidden)} objects, not in REF: {[o.name for o in hidden if not any(c.name == 'REF' for c in o.users_collection)]}")
for obj in hidden:
    bpy.data.objects.remove(obj)
bpy.ops.wm.save_as_mainfile(filepath=target, compress=True)

bpy.ops.wm.open_mainfile(filepath=target)
graph, groups, total = bpy.context.evaluated_depsgraph_get(), {}, 0
for item in graph.object_instances:  # copies count too, and modifiers are included
    if item.object.type not in {"MESH", "CURVE", "FONT", "SURFACE"}:
        continue
    mesh = item.object.to_mesh()
    mesh.calc_loop_triangles()
    count = len(mesh.loop_triangles)
    name = item.object.original.users_collection[0].name
    groups[name] = groups.get(name, 0) + count
    total += count
    item.object.to_mesh_clear()
for name, count in sorted(groups.items()):
    print(f"COUNT {name}: {count:,}")
print(f"COUNT full scene in {os.path.basename(target)}: {total:,} triangles, limit {LIMIT:,}, {LIMIT - total:,} free")
sys.exit(0 if total < LIMIT else 1)
