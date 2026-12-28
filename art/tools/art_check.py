"""The Blender side of art-check.mjs. It renders the hall, then swaps every object for the web files and renders again.

Nothing is saved. Things that a normal glTF material cannot say are built again from the values in the file:
the glass, the four lenses and the mixed floor. The picture of the big screen is put back, because the game draws it.
"""
import glob
import json
import os
import sys
import time
import bpy
import numpy as np

folder, source, samples, label, *views = sys.argv[sys.argv.index("--") + 1:]
scene = bpy.context.scene
with bpy.data.libraries.load(os.path.join(os.path.dirname(bpy.data.filepath), "car.blend"), link=False) as (there, here):
    here.collections = ["CAR_B_NEW"]
scene.collection.children.link(here.collections[0])
bpy.data.objects["block_car"].hide_render = True

scene.render.engine = "CYCLES"
scene.cycles.samples = int(samples)
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPENIMAGEDENOISE"
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1280, 720, 100
scene.render.image_settings.file_format = "PNG"
scene.render.use_persistent_data = True
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "CUDA"  # OptiX does not compile with the driver on this laptop
prefs.refresh_devices()
for device in prefs.devices:
    device.use = device.type == "CUDA"
scene.cycles.device = "GPU" if any(d.use for d in prefs.devices) else "CPU"


def render(view, seed, name):
    path = os.path.join(folder, name + ".png")
    scene.camera, scene.cycles.seed, scene.render.filepath = bpy.data.objects[view], seed, path
    start = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"DONE {view} {name}: {samples} samples, {scene.cycles.device}, {time.time() - start:.0f} s")


for view in views:
    for seed in (0, 1):
        name = f"{source}_{view.lower()}_{seed}"
        if not os.path.exists(os.path.join(folder, name + ".png")):
            render(view, seed, name)

# --- all originals go away
old = {}
for c in ("ROOM_STATIC", "PROPS_STATIC", "LANE", "CAR", here.collections[0].name):
    for o in bpy.data.collections[c].all_objects:
        old[o.name] = o
lane = {o.name for o in bpy.data.collections["LANE"].all_objects}
materials = {m.name: m for m in bpy.data.materials}
for o in old.values():
    o.hide_render = True

decoded = lambda name: sorted(glob.glob(os.path.join(folder, "textures", name + "_*.png")), key=os.path.getmtime)[-1]


def floor():
    m = materials["floor_concrete"].copy()
    for n in m.node_tree.nodes:
        if n.type == "TEX_IMAGE":
            name = os.path.splitext(n.image.name)[0]
            space = n.image.colorspace_settings.name
            n.image = bpy.data.images.load(decoded(name))
            n.image.colorspace_settings.name = space
    return m


LENSES = json.load(open("public/models/lab.json"))["glass"]["lenses"]
new, totals = [], {}
for name in ("lab_core", "lab_props", "car", "launcher"):
    before = set(bpy.data.objects)
    known = set(bpy.data.materials)
    bpy.ops.import_scene.gltf(filepath=os.path.join(folder, name + ".glb"), import_shading="NORMALS")
    mine = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    new += mine
    totals[name] = sum(len(o.data.polygons) for o in mine)
    for m in set(bpy.data.materials) - known:
        kind = m.name.split(".")[0]
        for n in m.node_tree.nodes:
            if n.type == "NORMAL_MAP" and "bump" in m and n.inputs["Strength"].default_value < 0.999:
                n.inputs["Strength"].default_value = m["bump"]
        put = {"car_glass": "car_glass", "window_glass": "window_glass", "screen_face": "screen_face", "room_screen": "room_screen"}.get(kind)
        if kind == "floor_concrete":
            m.user_remap(floor())
        elif put:
            m.user_remap(materials[put])
turned = 0
for me in {o.data for o in new}:
    exact = np.empty(len(me.vertices) * 3, np.float32)
    me.attributes["_EXACT"].data.foreach_get("vector", exact)
    x, y, z = exact.reshape(-1, 3).T
    exact = np.stack((x, -z, y), 1)
    exact /= np.linalg.norm(exact, axis=1, keepdims=True)
    corner, is_now = np.empty(len(me.loops), np.int32), np.empty(len(me.loops) * 3, np.float32)
    me.loops.foreach_get("vertex_index", corner)
    me.corner_normals.foreach_get("vector", is_now)
    turned += int(((is_now.reshape(-1, 3) * exact[corner]).sum(1) < 0.99).sum())
    me.attributes.remove(me.attributes["custom_normal"])
    me.attributes.new("custom_normal", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", exact.ravel())
    me.update()
    me.corner_normals.foreach_get("vector", is_now)
    worst = float((is_now.reshape(-1, 3) * exact[corner]).sum(1).min())
    assert worst > 0.9999, (me.name, worst)
print(f"DONE {turned} corners had a normal that Blender turned by more than 8 degrees while opening: put back")
for o in new:
    if o.name.startswith("car_lens"):  # one material in the file, its colour in the vertices
        me = o.data
        c = np.empty(len(me.loops) * 4, np.float32)
        attribute = me.color_attributes[0]
        assert attribute.domain == "CORNER", attribute.domain
        attribute.data.foreach_get("color", c)
        starts = np.empty(len(me.polygons), np.int32)
        me.polygons.foreach_get("loop_start", starts)
        c = c.reshape(-1, 4)[starts, :3]
        tints = np.array(list(LENSES.values()))
        which = np.abs(c[:, None] - tints[None]).sum(2).argmin(1)
        me.materials.clear()
        for lens in LENSES:
            me.materials.append(materials["car_lens_" + lens])
        me.polygons.foreach_set("material_index", which.astype(np.int32))
        print("DONE lenses", dict(zip(LENSES, np.bincount(which, minlength=4).tolist())))
    # Half of the lamps shine only on the collection LANE, the others only on what is not in it.
    name = o.name.split(".")[0]
    if name in lane or name == "lane_numbers":
        bpy.data.collections["LANE"].objects.link(o)
        print(f"DONE {o.name} is lit as a part of the lane")
    if "Color" not in o.data.color_attributes and any(m and m.name == "screen_face" for m in o.data.materials):
        o.data.color_attributes.new("Color", "FLOAT_COLOR", "CORNER").data.foreach_set("color", np.ones(len(o.data.loops) * 4, np.float32))
print(f"DONE opened again: {totals}, together {sum(totals.values())} triangles")
bpy.context.view_layer.update()
for wheel in (o for o in bpy.data.objects if o.name.startswith("wheel_") and o not in old.values()):
    twin = "tyre" if "front_right" in wheel.name else "tyre_" + wheel.name.split(".")[0].removeprefix("wheel_")
    print(f"DONE {wheel.name}: axle at {[round(v, 4) for v in wheel.matrix_world.translation]}, in lab.blend {[round(v, 4) for v in old[twin].matrix_world.translation]}")
sled = next(o for o in new if o.name.startswith("launcher_sled"))
print(f"DONE launcher_sled: origin {[round(v, 4) for v in sled.matrix_world.translation]}, in lab.blend {[round(v, 4) for v in old['launcher_sled'].matrix_world.translation]}")
for view in views:
    render(view, 0, f"{label}_{view.lower()}")
