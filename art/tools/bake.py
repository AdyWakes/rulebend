"""The Blender side of bake.mjs: the baked light of the hall (prompt G17). lab.blend is only read, all work is in lab_bake.blend.

  uv      copies lab.blend to lab_bake.blend, sets the light plan and makes the second UV map (light_uv.py)
  floor, walls, props   bakes one map
  probes  writes the places for the light samples along the lane
  check   renders the diffuse light of a camera twice: computed, and read from the maps

What is baked: all diffuse light that falls on a surface, direct and indirect, without the colour of the surface.
The stored number is that light divided by pi, as Blender counts it. Three.js wants it without the division, so lightMapIntensity is pi.
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np
import OpenImageIO as oiio

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "build")]
import light_uv  # noqa: E402

ART = os.path.dirname(HERE)
LAB, COPY = (os.path.join(ART, "source", n) for n in ("lab.blend", "lab_bake.blend"))
# The light plan (art/tools/build/g16_light.py) and the part of the lane where the car can be, in x.
MISSIONS = {"mission_2": {"light": "circuits", "lane": (-6, 16)}}
DENSITY = {"walls": 32, "props": 19}  # pixels per metre to try first
# Metres. A surface with something this close in front of it cannot be seen. On the walls hang pipes and letters, 1.5 to 3 cm away.
COVERED = {"floor": 0.015, "walls": 0.03, "props": 0.015}
RIM = {"walls": 3}  # pixels. This far the light goes on under a thing on a wall. Deeper in it stays dark, as between the slats of a vent.
# Not for the props: there a pixel is wider than the gaps between the slats of a cabinet, so a whole door would count as covered.
GROUPS = ("floor", "walls", "props")
SCALE = math.pi
ONLY_CPU = False


def say(*words):
    print("DONE", *words, flush=True)


# -- the scene ----------------------------------------------------------------------------------------------------------
def make_copy(mission):
    import g16_light
    bpy.ops.wm.open_mainfile(filepath=LAB)
    plan = MISSIONS[mission]["light"]
    if plan != g16_light.CHOSEN:  # lab.blend already has the chosen one
        g16_light.apply(plan)
    used, _ = light_uv.build(DENSITY)
    for obj in bpy.context.scene.objects:
        if "light_map" in obj:
            obj["light_index"] = float(GROUPS.index(obj["light_map"]))
    bpy.context.scene["light_plan"], bpy.context.scene["light_mission"] = plan, mission
    bpy.context.scene["light_density"] = {k: round(v, 2) for k, v in used.items()}
    bpy.ops.wm.save_as_mainfile(filepath=COPY, compress=True)
    say("lab_bake.blend with light plan", plan, "and pixels per metre", dict(bpy.context.scene["light_density"]))


def open_copy(mission):
    bpy.ops.wm.open_mainfile(filepath=COPY)
    assert bpy.context.scene.get("light_mission") == mission, "lab_bake.blend is for another mission: run the step uv first"
    for obj in bpy.context.scene.objects:  # what moves
        if any(c.name == "CAR" for c in obj.users_collection) or obj.name.startswith("launcher_sled"):
            obj.hide_render = True


def is_layer(obj):
    """Paint, dust and dirt that lie on something else."""
    return obj.get("light_map") and (obj.name.startswith(light_uv.ON_SOMETHING) or obj["light_map"] == "floor" and obj.name != "floor")


def use(device, samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_adaptive_sampling, scene.cycles.use_denoising = samples, False, False
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "CUDA"  # OptiX does not compile with the driver on this laptop
    prefs.refresh_devices()
    for d in prefs.devices:
        d.use = d.type == "CUDA"
    scene.cycles.device = device if any(d.use for d in prefs.devices) and not ONLY_CPU else "CPU"
    return scene.cycles.device


def on_gpu_or_cpu(samples, work):
    """The graphics card has 4 GB. If they are not enough, the processor does this group."""
    device = use("GPU", samples)
    try:
        work()
    except RuntimeError as error:
        if device == "CPU":
            raise
        say(f"the GPU failed, so the CPU takes over: {str(error).strip()[:200]}")
        device = use("CPU", samples)
        work()
    return device


# -- baking -------------------------------------------------------------------------------------------------------------
def join(objects):
    """One object of everything that gets this map. So each map is one bake, and the scene is loaded once."""
    parts = []
    for obj in objects:
        copy = obj.copy()
        copy.data = obj.data.copy()
        home = obj.users_collection[0]
        home.objects.link(copy)
        layer = copy.data.uv_layers[light_uv.LAYER]
        uv = np.empty(len(copy.data.loops) * 2, np.float32)
        layer.data.foreach_get("uv", uv)
        layer.data.foreach_set("uv", (uv.reshape(-1, 2) + np.array(obj["light_offset"][:2], np.float32)).ravel())
        obj.hide_render = True
        parts.append(copy)
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.hide_set(False)
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    whole = bpy.context.view_layer.objects.active
    whole.name = "bake_target"
    return whole


def white_first(material, image):
    """The first ray sees a plain white surface, so metal gets a value too. All other rays see the real colours."""
    t = material.node_tree
    out = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output)
    real = out.inputs[0].links[0].from_socket
    path, white, mix = (t.nodes.new(k) for k in ("ShaderNodeLightPath", "ShaderNodeBsdfDiffuse", "ShaderNodeMixShader"))
    white.inputs["Color"].default_value = (1, 1, 1, 1)
    shader = next((n for n in t.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if shader and shader.inputs["Normal"].is_linked:
        t.links.new(shader.inputs["Normal"].links[0].from_socket, white.inputs["Normal"])
    t.links.new(path.outputs["Is Camera Ray"], mix.inputs[0])
    t.links.new(real, mix.inputs[1])
    t.links.new(white.outputs[0], mix.inputs[2])
    t.links.new(mix.outputs[0], out.inputs[0])
    node = t.nodes.new("ShaderNodeTexImage")
    node.image = image
    for n in t.nodes:
        n.select = False
    node.select, t.nodes.active = True, node


def bake(mission, group, samples, folder, raw, light_too=True):
    start = time.time()
    open_copy(mission)
    every = list(bpy.context.scene.objects)
    for obj in every:
        # Paint on the floor would only shade the floor. For the walls and props it stays, because it colours the light.
        if is_layer(obj) and (group == "floor" or obj.name.startswith(light_uv.ON_SOMETHING)):
            obj.hide_render = True
    whole = join([o for o in every if o.get("light_map") == group and not is_layer(o)])
    size = light_uv.SIZE[group]
    image = bpy.data.images.new("light", size, size, alpha=True, float_buffer=True)
    image.colorspace_settings.name = "Linear Rec.709"
    for m in {s.material for s in whole.material_slots}:
        white_first(m, image)
    bpy.context.scene.world.light_settings.distance = COVERED[group]

    def run(samples, **what):
        def work():
            image.pixels.foreach_set(np.full(size * size * 4, -1, np.float32))
            image.update()
            bpy.ops.object.bake(margin=0, use_clear=False, uv_layer=light_uv.LAYER, target="IMAGE_TEXTURES", **what)

        device = on_gpu_or_cpu(samples, work)
        got = np.empty(size * size * 4, np.float32)
        image.pixels.foreach_get(got)
        assert (got >= 0).any(), "nothing was baked"
        return got.reshape(size, size, 4)[:, :, :3].copy(), device

    free, _ = run(max(64, samples // 4), type="AO")
    np.save(os.path.join(raw, f"{group}_free.npy"), free[:, :, 0])
    if not light_too:
        return finish(mission, group, folder, raw)
    pixels, device = run(samples, type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"})
    np.save(os.path.join(raw, f"{group}.npy"), pixels)
    seconds = time.time() - start
    say(f"{group}: {size}x{size}, {samples} samples, {device}, {seconds:.0f} s, {len(whole.data.polygons)} faces, {(pixels[:, :, 0] >= 0).mean():.0%} of the pixels used")
    with open(os.path.join(raw, f"{group}.json"), "w") as f:
        json.dump({"samples": samples, "device": device, "seconds": round(seconds)}, f)
    finish(mission, group, folder, raw)


# -- after the bake -----------------------------------------------------------------------------------------------------
def light(pixels):
    return pixels @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def grow(pixels, mask, steps):
    """Goes on from the border of each piece into the gap around it."""
    pixels, mask = pixels.copy(), mask.copy()
    pixels[~mask] = 0
    for _ in range(steps):
        total, count = np.zeros_like(pixels), np.zeros(mask.shape, np.float32)
        padded, there = np.pad(pixels, ((1, 1), (1, 1), (0, 0))), np.pad(mask, 1)
        for dy in (0, 1, 2):
            for dx in (0, 1, 2):
                total += padded[dy:dy + mask.shape[0], dx:dx + mask.shape[1]]
                count += there[dy:dy + mask.shape[0], dx:dx + mask.shape[1]]
        new = ~mask & (count > 0)
        pixels[new] = total[new] / count[new][:, None]
        mask |= new
    return pixels, mask


def fill(pixels, mask):
    """Smooth values for everything that is still empty, so that no black can ever be mixed in."""
    if mask.all():
        return pixels
    if min(mask.shape) < 2:
        return np.where(mask[:, :, None], pixels, pixels[mask].mean(0) if mask.any() else 0).astype(np.float32)
    h, w = mask.shape[0] + mask.shape[0] % 2, mask.shape[1] + mask.shape[1] % 2
    p = np.zeros((h, w, 3), np.float32)
    m = np.zeros((h, w), np.float32)
    p[:mask.shape[0], :mask.shape[1]] = pixels * mask[:, :, None]
    m[:mask.shape[0], :mask.shape[1]] = mask
    count = m.reshape(h // 2, 2, w // 2, 2).sum((1, 3))
    small = p.reshape(h // 2, 2, w // 2, 2, 3).sum((1, 3)) / np.maximum(count, 1)[:, :, None]
    small = fill(small.astype(np.float32), count > 0)
    big = small.repeat(2, 0).repeat(2, 1)[:mask.shape[0], :mask.shape[1]]
    return np.where(mask[:, :, None], pixels, big).astype(np.float32)


def denoise(pixels, raw):
    """OpenImageDenoise through the compositor of an empty scene."""
    into, out = os.path.join(raw, "noisy.exr"), os.path.join(raw, "clean")
    write_exr(into, pixels, "float", "zip")
    scene = bpy.data.scenes.new("denoise")
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.camera = bpy.data.objects.new("denoise", bpy.data.cameras.new("denoise"))
    scene.collection.objects.link(scene.camera)
    scene.render.resolution_y, scene.render.resolution_x = pixels.shape[:2]
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.use_white_balance = False
    tree = scene.compositing_node_group = bpy.data.node_groups.new("denoise", "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    picture, clean, end = (tree.nodes.new(k) for k in ("CompositorNodeImage", "CompositorNodeDenoise", "NodeGroupOutput"))
    picture.image = bpy.data.images.load(into, check_existing=False)
    picture.image.colorspace_settings.name = "Linear Rec.709"
    clean.inputs["HDR"].default_value = True
    tree.links.new(picture.outputs["Image"], clean.inputs["Image"])
    tree.links.new(clean.outputs[0], end.inputs[0])
    settings = scene.render.image_settings
    settings.file_format, settings.color_mode, settings.color_depth, settings.exr_codec = "OPEN_EXR", "RGB", "32", "ZIP"
    scene.render.filepath = out
    scene.render.use_compositing = True
    bpy.ops.render.render(write_still=True, scene=scene.name)
    bpy.data.images.remove(picture.image)
    bpy.data.scenes.remove(scene)
    done = read_exr(out + ".exr")
    assert done.shape == pixels.shape
    return done


def write_exr(path, pixels, kind, codec):
    """pixels: first line at the bottom, as Blender has them. The file has the first line at the top, as all EXR files."""
    h, w, _ = pixels.shape
    spec = oiio.ImageSpec(w, h, 3, kind)
    spec.attribute("compression", codec)
    out = oiio.ImageOutput.create(path)
    assert out and out.open(path, spec) and out.write_image(np.ascontiguousarray(pixels[::-1]).astype(np.float32)), oiio.geterror()
    out.close()


def read_exr(path):
    return np.ascontiguousarray(oiio.ImageBuf(path).get_pixels(oiio.FLOAT)[::-1, :, :3])


def finish(mission, group, folder, raw):
    """Removes pixels inside of things, takes away the noise, fills the gaps and writes the map."""
    pixels = np.load(os.path.join(raw, f"{group}.npy"))
    free = np.load(os.path.join(raw, f"{group}_free.npy"))
    used = pixels[:, :, 0] >= 0
    assert np.isfinite(pixels[used]).all()
    # What lies under something, such as a cabinet or a bolt, is black. Nobody sees it, but it would darken the pixels beside it.
    # So a pixel that is more than half covered takes the light of its neighbours.
    buried = used & ((light(pixels) < 1e-4) | (free < 0.5))
    good = used & ~buried
    # Beside it are pixels that are a little less covered. They get the light of their open part. In a corner without cover `free` is about 0.8.
    near = np.pad(buried, 1)
    near = np.any([near[dy:dy + used.shape[0], dx:dx + used.shape[1]] for dy in range(3) for dx in range(3)], 0) & good & (free < 0.7)
    pixels[near] /= free[near][:, None]
    if group in RIM:
        deep = buried & ~grow(pixels, good, RIM[group])[1]
        pixels[deep] = np.maximum(pixels[deep], 0.002)
        good |= deep
    before = {"mean": light(pixels)[good].mean()}
    size = pixels.shape[0]
    smooth, _ = grow(pixels, good, 8)
    smooth = fill(smooth, _)
    if group == "floor":  # both strips as one floor, so that the cut cannot be seen
        px, long = light_uv.FLOOR_PX, 90 * light_uv.FLOOR_PX
        cut = (light_uv.FLOOR_CUT + 30) * px
        left, low = (int(v) for v in light_uv.floor_uv(-30, -14))
        _, high = (int(v) for v in light_uv.floor_uv(light_uv.FLOOR_CUT, -14))
        tall = 26 * px
        world = np.concatenate([smooth[low:low + tall, left:left + cut], smooth[high:high + tall, left:left + long - cut]], 1)
        clean = denoise(world, raw)
        smooth[low:low + tall, left:left + cut + 3] = clean[:, :cut + 3]
        smooth[high:high + tall, left - 3:left + long - cut] = clean[:, cut - 3:]
        done, solid = smooth, good
    else:
        clean = denoise(smooth, raw)
        # Pieces of a few pixels are not a picture that a denoiser can read. They keep their own values.
        k = 7
        summed = np.pad(good.astype(np.int32), ((1, 0), (1, 0))).cumsum(0).cumsum(1)
        full = np.zeros_like(good)
        full[:size - k + 1, :size - k + 1] = summed[k:, k:] - summed[:-k, k:] - summed[k:, :-k] + summed[:-k, :-k] == k * k
        wide = np.zeros_like(good)
        for dy in range(k):
            for dx in range(k):
                wide[dy:, dx:] |= full[:size - dy, :size - dx]
        solid = wide & good
        done = np.where(solid[:, :, None], clean, smooth)
    done, reached = grow(done, good, 6)
    done = np.maximum(fill(done, reached), 0)
    path = os.path.join(folder, f"{group}.exr")
    write_exr(path, done, "float", "zip")
    y, x = np.unravel_index(np.argmax(light(done) * good), good.shape)
    rough = np.abs(light(pixels) - light(clean if group != "floor" else done))[solid] / np.maximum(light(done)[solid], 1e-3)
    notes = {
        "file": f"{group}.exr", "size": size, "pixels_per_metre": dict(bpy.context.scene["light_density"])[group] if "light_density" in bpy.context.scene else None,
        **json.load(open(os.path.join(raw, f"{group}.json"))), "used": round(float(used.mean()), 3), "buried": round(float(buried.sum() / used.sum()), 4),
        "denoised": round(float(solid.sum() / used.sum()), 3), "noise_removed": round(float(np.median(rough)), 4),
        "mean_before": round(float(before["mean"]), 4), "mean_after": round(float(light(done)[good].mean()), 4), "max": round(float(done.max()), 3),
        "probe": {"pixel": [int(x), int(y)], "value": [float(v) for v in done[y, x]]},  # the brightest one, y from below
    }
    remember(folder, mission, {"maps": {group: notes}})
    say(f"{group}.exr, {os.path.getsize(path) / 1e6:.1f} MB:", json.dumps(notes))


def remember(folder, mission, more):
    """lightmaps.json says how to use the maps."""
    path = os.path.join(folder, "lightmaps.json")
    data = json.load(open(path, encoding="utf8")) if os.path.exists(path) else {}
    data.update({
        "about": "Baked light of the hall, made by `npm run bake`. Direct and indirect diffuse light, without the colour of the surface. Do not add real lights for it again.",
        "mission": mission, "light_plan": MISSIONS[mission]["light"],
        "lightMapIntensity": round(SCALE, 5),
        "uv": "second UV map (`light`, in three.js uv1: texture.channel = 1). Objects with copies add their property light_offset.",
    })
    data["maps"] = {**data.get("maps", {}), **more.pop("maps", {})}
    data.update(more)
    with open(path, "w", encoding="utf8", newline="\n") as f:
        json.dump(data, f, indent=2)
        f.write("\n")


# -- the light samples along the lane -----------------------------------------------------------------------------------
def probes(mission, folder):
    """An even grid, because LightProbeGridWebGL of three.js 0.187 needs one. The positions are for three.js, with y up."""
    from mathutils import Vector
    open_copy(mission)
    a, b = MISSIONS[mission]["lane"]
    along, up = (12, 4) if b - a <= 22 else (16, 3)  # 96 places for a short and for a long lane
    xs, ys, zs = np.linspace(a, b, along), (-1.5, 1.5), np.linspace(0.3, 4.0, up)
    bpy.context.view_layer.update()
    graph, scene = bpy.context.evaluated_depsgraph_get(), bpy.context.scene
    for obj in scene.objects:
        obj.hide_set(obj.hide_render or bool(is_layer(obj)))
    bpy.context.view_layer.update()
    places, inside = [], []
    for z in zs:
        for y in ys:
            for x in xs:
                places.append([round(float(v), 4) for v in (x, z, -y)])
                hit, _, normal, _, thing, _ = scene.ray_cast(graph, Vector((x, y, z)), Vector((0, 0, 1)))
                if not hit or normal.z > 0:
                    inside.append((places[-1], thing and thing.name))
    assert 60 <= len(places) <= 100 and not inside, inside
    step = ((b - a) / (along - 1), (4.0 - 0.3) / (up - 1), 3.0)
    grid = {
        "size": [round(s * n, 4) for s, n in zip(step, (along, up, 2))], "probes": [along, up, 2],
        "center": [round((a + b) / 2, 4), 2.15, 0.0],
    }
    remember(folder, mission, {"light_probes": {
        "about": "Three.js axes, metres. new LightProbeGridWebGL(...size, ...probes) at `center` has its samples exactly at these positions.",
        "grid": grid, "positions": places}})
    say(f"{len(places)} light samples from x = {a} to {b}, 0.3 to 4 m high, none inside of something")


# -- the check ----------------------------------------------------------------------------------------------------------
def render_layers(path, passes, samples, size):
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    layer = scene.view_layers[0]
    for p in ("use_pass_diffuse_direct", "use_pass_diffuse_indirect", "use_pass_diffuse_color"):
        setattr(layer, p, passes)
    settings = scene.render.image_settings
    settings.media_type = "MULTI_LAYER_IMAGE"
    settings.file_format, settings.color_depth = "OPEN_EXR_MULTILAYER", "32"
    scene.render.filepath = path
    device = on_gpu_or_cpu(samples, lambda: bpy.ops.render.render(write_still=True))
    path = path if path.endswith(".exr") else path + ".exr"
    parts = [oiio.ImageBuf(path, i, 0) for i in range(oiio.ImageBuf(path).nsubimages)]

    def pick(name):
        part = next(p for p in parts if p.spec().channelnames[0].endswith(f"{name}.R"))
        return part.get_pixels(oiio.FLOAT)[::-1, :, :3]

    return pick, device


def from_maps(folder):
    """Every surface shines with the value of its map, and nothing else gives light. Bare metal has no diffuse colour, so it stays dark,
    and the extra layer `paint` says how much of a pixel is not metal."""
    images = []
    extra = bpy.context.scene.view_layers[0].aovs.add()
    extra.name, extra.type = "paint", "COLOR"
    for group in GROUPS:
        image = bpy.data.images.load(os.path.join(folder, f"{group}.exr"), check_existing=False)
        image.colorspace_settings.name = "Linear Rec.709"
        images.append(image)
    for m in {s.material for o in bpy.context.scene.objects for s in o.material_slots if s.material}:
        t = m.node_tree
        out = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output)
        if m.name == "window_glass":
            t.links.new(t.nodes.new("ShaderNodeBsdfTransparent").outputs[0], out.inputs[0])
            continue
        uv, offset, which, add = (t.nodes.new(k) for k in ("ShaderNodeUVMap", "ShaderNodeAttribute", "ShaderNodeAttribute", "ShaderNodeVectorMath"))
        uv.uv_map = light_uv.LAYER
        offset.attribute_type = which.attribute_type = "OBJECT"
        offset.attribute_name, which.attribute_name = "light_offset", "light_index"
        t.links.new(uv.outputs[0], add.inputs[0])
        t.links.new(offset.outputs["Vector"], add.inputs[1])
        colour = None
        for i, image in enumerate(images):
            node = t.nodes.new("ShaderNodeTexImage")
            node.image, node.extension = image, "EXTEND"
            t.links.new(add.outputs[0], node.inputs[0])
            if colour is None:
                colour = node.outputs[0]
                continue
            above, mix = t.nodes.new("ShaderNodeMath"), t.nodes.new("ShaderNodeMix")
            above.operation, above.inputs[1].default_value = "GREATER_THAN", i - 0.5
            mix.data_type = "RGBA"
            t.links.new(which.outputs["Fac"], above.inputs[0])
            t.links.new(above.outputs[0], mix.inputs[0])
            t.links.new(colour, mix.inputs[6])
            t.links.new(node.outputs[0], mix.inputs[7])
            colour = mix.outputs[2]
        shine, paint = t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeOutputAOV")
        some = 0.0 if light_uv.is_metal(m) else 1.0
        paint.aov_name, paint.inputs["Color"].default_value, shine.inputs["Strength"].default_value = "paint", (some, some, some, 1), some
        t.links.new(colour, shine.inputs[0])
        t.links.new(shine.outputs[0], out.inputs[0])


def picture(pixels, path):
    """Through the view of the scene (AgX), as target_game.png."""
    scene = bpy.context.scene
    h, w, _ = pixels.shape
    image = bpy.data.images.new("picture", w, h, alpha=False, float_buffer=True)
    image.colorspace_settings.name = "Linear Rec.709"
    image.pixels.foreach_set(np.dstack([pixels, np.ones((h, w), np.float32)]).astype(np.float32).ravel())
    settings = scene.render.image_settings
    settings.media_type = "IMAGE"
    settings.file_format, settings.color_mode, settings.color_depth = "PNG", "RGB", "8"
    image.save_render(path, scene=scene)
    bpy.data.images.remove(image)


def check(mission, folder, raw, cameras, samples, size, label, again):
    for name in cameras:
        stem = os.path.join(raw, f"check_{name.lower()}_{size[0]}")
        known = f"{stem}_{samples}.npz"
        if again and os.path.exists(known):  # the computed picture does not depend on the maps
            data = np.load(known)
            real, colour = data["real"], data["colour"]
        else:
            open_copy(mission)
            bpy.context.scene.camera = bpy.data.objects[name]
            start = time.time()
            pick, device = render_layers(stem, True, samples, size)
            real, colour = pick("Diffuse Direct") + pick("Diffuse Indirect"), pick("Diffuse Color")
            np.savez(known, real=real, colour=colour)
            say(f"{name} computed: {size[0]}x{size[1]}, {samples} samples, {device}, {time.time() - start:.0f} s")
        open_copy(mission)
        bpy.context.scene.camera = bpy.data.objects[name]
        from_maps(folder)
        pick, _ = render_layers(stem, False, 32, size)
        maps = pick("Combined") / np.maximum(pick("paint"), 0.02)
        for kind, light_ in (("computed", real), ("maps", maps)):
            picture(colour * light_, os.path.join(raw, f"{label}_{name.lower()}_{kind}.png"))
            picture(light_ * 0.18, os.path.join(raw, f"{label}_{name.lower()}_{kind}_light.png"))
        np.savez(os.path.join(raw, f"{label}_{name.lower()}.npz"), real=real, colour=colour, maps=maps)
        (colour * real).astype(np.float32)[::-1].tofile(os.path.join(raw, f"{label}_{name.lower()}_computed.f32"))
        (colour * maps).astype(np.float32)[::-1].tofile(os.path.join(raw, f"{label}_{name.lower()}_maps.f32"))
        say(f"{name}: pictures {label}_{name.lower()}_*.png")


if __name__ == "__main__":
    job = json.loads(sys.argv[sys.argv.index("--") + 1])
    ONLY_CPU = job["cpu"]
    os.makedirs(job["folder"], exist_ok=True)
    os.makedirs(job["raw"], exist_ok=True)
    for step in job["steps"]:
        if step == "uv":
            make_copy(job["mission"])
        elif step in GROUPS:
            bake(job["mission"], step, job["samples"].get(step, job["samples"]["all"]), job["folder"], job["raw"])
        elif step == "probes":
            probes(job["mission"], job["folder"])
        elif step == "check":
            check(job["mission"], job["folder"], job["raw"], job["cameras"], job["checkSamples"], job["size"], job["label"], job["again"])
        elif step.startswith("cover:"):
            bake(job["mission"], step[6:], job["samples"]["all"], job["folder"], job["raw"], light_too=False)
        elif step.startswith("finish:"):
            open_copy(job["mission"])
            finish(job["mission"], step[7:], job["folder"], job["raw"])
