"""The Blender side of render.mjs. It never saves the .blend file."""
import os
import sys
import time
import bpy

folder, label, width, height, samples, *names = sys.argv[sys.argv.index("--") + 1:]
scene = bpy.context.scene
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
