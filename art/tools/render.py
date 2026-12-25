"""The Blender side of render.mjs. It never saves the .blend file."""
import os
import sys
import time
import bpy

folder, label, width, height, samples, car, light, *names = sys.argv[sys.argv.index("--") + 1:]
scene = bpy.context.scene


def place_car(option):
    """Shows a car of car.blend instead of the grey box. The wheels in the lab are the same ones."""
    with bpy.data.libraries.load(os.path.join(os.path.dirname(bpy.data.filepath), "car.blend"), link=False) as (there, here):
        here.collections = [n for n in there.collections if n.startswith(f"CAR_{option}_") or n == "CAR_CAMERAS"]
    for collection in here.collections:
        scene.collection.children.link(collection)
    bpy.data.objects["block_car"].hide_render = True


def stripes(material):
    """White and black bands by the direction of the reflection. On a smooth surface they run without a kink."""
    t = material.node_tree
    t.nodes.clear()
    where, split, wave = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeSeparateXYZ"), t.nodes.new("ShaderNodeMath")
    sharp, light, out = t.nodes.new("ShaderNodeMath"), t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeOutputMaterial")
    wave.operation, sharp.operation = "PINGPONG", "GREATER_THAN"
    wave.inputs[1].default_value, sharp.inputs[1].default_value = 0.085, 0.0425
    for a, b in ((where.outputs["Reflection"], split.inputs[0]), (split.outputs[2], wave.inputs[0]), (wave.outputs[0], sharp.inputs[0]), (sharp.outputs[0], light.inputs[0]), (light.outputs[0], out.inputs[0])):
        t.links.new(a, b)


option, _, extra = car.removeprefix("car=").partition("+")
if option:
    place_car(option)
if extra:
    stripes(bpy.data.materials["car_paint"])
light = light.removeprefix("light=")
if light:
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "build"))
    import g16_light
    g16_light.apply(light)
cameras = {o.name: o for o in scene.objects if o.type == "CAMERA"}
unknown = [name for name in names if name not in cameras]
if unknown:
    sys.exit(f"No camera called {', '.join(unknown)}. There are: {', '.join(cameras)}")

scene.render.engine = "CYCLES"
scene.cycles.samples = int(samples)
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPENIMAGEDENOISE"
scene.render.resolution_x, scene.render.resolution_y = int(width), int(height)
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"

# CUDA, because OptiX does not compile with the driver on this laptop (546.80).
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "CUDA"
prefs.refresh_devices()
for device in prefs.devices:
    device.use = device.type == "CUDA"
scene.cycles.device = "GPU" if any(device.use for device in prefs.devices) else "CPU"

scene.render.use_persistent_data = True  # the second camera does not load the scene again
for name in names or cameras:
    scene.camera = cameras[name]
    # The cameras of other window shapes know their shape.
    aspect = cameras[name].get("aspect")
    scene.render.resolution_x = round(int(height) * aspect) if aspect else int(width)
    path = scene.render.filepath = os.path.join(folder, f"{label}{name.lower()}.png")
    start = time.time()
    try:
        bpy.ops.render.render(write_still=True)
    except RuntimeError as error:
        if scene.cycles.device == "CPU":
            raise
        print(f"DONE the GPU failed, so the CPU takes over: {error}")  # usually its 4 GB are full
        scene.cycles.device = "CPU"
        bpy.ops.render.render(write_still=True)
    print(f"DONE {name} {scene.render.resolution_x}x{height}, {samples} samples, {scene.cycles.device}, {time.time() - start:.1f} s: {path}")
