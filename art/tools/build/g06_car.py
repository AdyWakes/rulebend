"""G6 and G7: builds art/source/car.blend with both options for the car.

  python art/tools/build/g06_surface.py SKIN.npz
  blender -b --factory-startup --python art/tools/build/g07_textures.py
  node art/tools/build/g06_unpack.mjs art/source/import/rally-car-v1-lod0.glb RALLY.glb
  blender -b --factory-startup --python art/tools/build/g06_car.py -- SKIN.npz RALLY.glb

CAR_A_RALLY holds the CC0 Rally Car as an ordinary car, CAR_B_NEW the new body, WHEELS the wheels of G9. Both cars
stand at the start of mission 2: nose at x = 0, axles at x = -0.75 and -3.25. lab.blend is only read.
"""
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import g06_new_body  # noqa: E402
import g06_surface  # noqa: E402
import g07_charts  # noqa: E402
import kit  # noqa: E402
from mathutils import Vector  # noqa: E402

SOURCE = os.path.join(kit.ART, "source")


def materials():
    """The paint and the black plastic of G7. Glass, lamps and the inside wait for G8."""
    flat, linear = kit.flat, kit.linear
    m = {
        "paint": paint(),
        "bumper": bumper(),
        "sticker": sticker(),
        "liner": flat("car_liner", "#232425", 0.92),
        "plastic": flat("car_plastic", "#1D1E20", 0.55),
        "seal": flat("car_rubber", "#0C0D0E", 0.70),
        "dark": flat("car_underside", "#101112", 0.85),
        "inside": flat("car_inside", "#46494C", 0.75),
        "cloth": flat("car_cloth", "#6A7077", 0.90),
        "housing": flat("car_lamp_housing", "#8E9396", 0.22, metal=1.0),
        "housing_dark": flat("car_lamp_housing_dark", "#6E7274", 0.45, metal=1.0),
        "chrome": flat("car_chrome", "#E4E6E7", 0.08, metal=1.0),
        "steel": flat("car_steel", "#9A9C9D", 0.35, metal=1.0),
        "bulb": flat("car_bulb", "#E9ECEE", 0.10),
        "mirror": flat("car_mirror", "#DDE2E4", 0.03, metal=1.0),
        "red": flat("car_lens_red", "#7E0C0A", 0.10, coat=1.0),
        "amber": flat("car_lens_amber", "#7A3206", 0.12, coat=1.0),
        "black_glass": flat("car_glass_black", "#050607", 0.05, coat=1.0),
        "plate": flat("car_plate", "#C9CAC6", 0.45),
    }
    m["glass"] = clear("car_glass", (0.90, 0.93, 0.92))
    m["clear"] = clear("car_lens_clear", (0.95, 0.96, 0.96))
    m["amber_clear"] = flat("car_lens_blinker", "#8F5000", 0.14, coat=1.0)
    dark_inside(m["paint"], linear("#8A8D8C"))
    return m


TILES = g07_charts.ATLAS * 8  # the fine relief repeats 8 times per metre


def paint():
    """Orange with fine flakes under a clearcoat. The clearcoat has its own relief, so its waves only show in reflections.
    Everything here has a counterpart in glTF: KHR_materials_clearcoat, _specular and texture transforms."""
    n = kit.Nodes("car_paint")
    _, rough, _ = n.split(n.tex("car_orm"))
    coat, coat_rough, _ = n.split(n.tex("car_coat"))
    # The layer under the clearcoat reflects in its own colour. White reflections there turned the orange into coral.
    return n.set(Base_Color=n.tex("car_color", colour=True), Roughness=rough, Metallic=0.0, Specular_Tint=(1.0, 0.26, 0.02),
                 Coat_Weight=coat, Coat_Roughness=coat_rough, Coat_IOR=1.5,
                 Normal=n.normal(n.tex("car_flakes", (TILES, TILES)), 1.0), Coat_Normal=n.normal(n.tex("car_peel", (TILES, TILES)), 1.0))


def bumper():
    """The black plastic of bumpers and sills lies on the same textures as the paint."""
    n = kit.Nodes("car_bumper")
    _, rough, _ = n.split(n.tex("car_orm"))
    return n.set(Base_Color=n.tex("car_color", colour=True), Roughness=rough, Metallic=0.0, Normal=n.normal(n.tex("car_flakes", (TILES, TILES)), 0.6))


def sticker():
    n = kit.Nodes("car_sticker")
    return n.set(Base_Color=n.tex("car_stickers", colour=True), Roughness=0.42, Metallic=0.0)


def clear(name, tint):
    """Thin glass: tinted, with a mirror that grows towards flat angles. No refraction."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    out, mix = t.nodes.new("ShaderNodeOutputMaterial"), t.nodes.new("ShaderNodeMixShader")
    through, shine, angle = t.nodes.new("ShaderNodeBsdfTransparent"), t.nodes.new("ShaderNodeBsdfGlossy"), t.nodes.new("ShaderNodeFresnel")
    through.inputs[0].default_value = (*tint, 1)
    shine.inputs["Color"].default_value = (1, 1, 1, 1)
    shine.inputs["Roughness"].default_value = 0.02
    angle.inputs["IOR"].default_value = 1.52
    for a, b in ((angle.outputs[0], mix.inputs[0]), (through.outputs[0], mix.inputs[1]), (shine.outputs[0], mix.inputs[2]), (mix.outputs[0], out.inputs[0])):
        t.links.new(a, b)
    m.diffuse_color = (*tint, 0.4)
    return m


def dark_inside(m, colour):
    """The back of a panel is the lining of the car. Only for these pictures: G8 builds real door panels."""
    t = m.node_tree
    paint, out = t.nodes["Principled BSDF"], t.nodes["Material Output"]
    mix, back, side = t.nodes.new("ShaderNodeMixShader"), t.nodes.new("ShaderNodeBsdfDiffuse"), t.nodes.new("ShaderNodeNewGeometry")
    back.inputs[0].default_value = (*colour, 1)
    for a, b in ((side.outputs["Backfacing"], mix.inputs[0]), (paint.outputs[0], mix.inputs[1]), (back.outputs[0], mix.inputs[2]), (mix.outputs[0], out.inputs[0])):
        t.links.new(a, b)


def wheels():
    """The wheels of G9, unchanged."""
    lab = os.path.join(SOURCE, "lab.blend")
    with bpy.data.libraries.load(lab, link=False) as (there, here):
        here.objects = [n for n in there.objects if n.startswith(("tyre", "wheel_rim", "brake_caliper"))]
    for o in here.objects:
        bpy.data.collections["WHEELS"].objects.link(o)
    return len(here.objects)


def cameras():
    """Closer views than GAME and CLOSE, for the review."""
    for name, at, aim, lens in (("CAR_SIDE", (-2.0, -5.6, 1.05), (-2.0, 0, 0.66), 42), ("CAR_REAR", (-6.9, -3.5, 1.45), (-2.9, -0.1, 0.68), 42),
                                ("CAR_FRONT", (2.75, -2.15, 1.25), (-0.75, -0.12, 0.62), 40),
                                ("CAR_BONNET", (1.55, -1.35, 2.15), (-0.62, -0.05, 0.78), 40), ("CAR_CORNER", (-5.35, -3.05, 1.05), (-3.35, -0.62, 0.62), 50),
                                ("CAR_PAINT", (-1.35, -2.35, 1.05), (-2.02, -0.84, 0.55), 50), ("CAR_FLAKES", (-1.70, -1.16, 0.72), (-1.86, -0.86, 0.66), 60), ("CAR_NOSE", (1.10, -1.55, 0.85), (-0.12, -0.46, 0.50), 50)):
        c = bpy.data.cameras.new(name)
        o = bpy.data.objects.new(name, c)
        bpy.data.collections["CAR_CAMERAS"].objects.link(o)
        c.lens, c.clip_start, c.clip_end = lens, 0.02, 300
        o.location = at
        o.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y").to_euler()


def main():
    skin, rally = sys.argv[sys.argv.index("--") + 1:][:2]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    path = os.path.join(SOURCE, "car.blend")
    bpy.ops.wm.save_as_mainfile(filepath=path)
    scene = bpy.context.scene
    scene.unit_settings.system, scene.unit_settings.length_unit = "METRIC", "METERS"
    scene.view_settings.view_transform = "AgX"
    for name in ("CAR_A_RALLY", "CAR_B_NEW", "WHEELS", "CAR_CAMERAS"):
        scene.collection.children.link(bpy.data.collections.new(name))
    m = materials()
    cameras()
    print("wheels:", wheels())
    g06_new_body.build(g06_surface.load(skin), m)
    if rally != "-":
        import g06_rally
        g06_rally.build(rally, m)
    bpy.context.view_layer.update()
    for name in ("CAR_A_RALLY", "CAR_B_NEW"):
        report(name)
    bpy.context.view_layer.layer_collection.children["CAR_A_RALLY"].hide_viewport = True
    bpy.data.orphans_purge(do_recursive=True)
    bpy.ops.wm.save_mainfile(compress=True)


def report(name):
    """Sizes, counts and the usual faults."""
    low, high, total, quads, faces = [9e9] * 3, [-9e9] * 3, 0, 0, 0
    mats = set()
    kit_report = kit.check()["objects"]
    for o in bpy.data.collections[name].objects:
        tris, _, faults = kit_report[o.name]
        q = sum(len(p.vertices) == 4 for p in o.data.polygons)
        total, quads, faces = total + tris, quads + q, faces + len(o.data.polygons)
        mats |= {x.name for x in o.data.materials}
        print(f"  {o.name}: {tris} triangles, {q} of {len(o.data.polygons)} faces are quads {faults or ''}")
        if "mirror" in o.name or "fittings" in o.name:
            continue
        for v in o.data.vertices:
            c = o.matrix_world @ v.co
            low, high = [min(a, b) for a, b in zip(low, c)], [max(a, b) for a, b in zip(high, c)]
    if total:
        print(f"{name}: {total} triangles, {quads} of {faces} quads, {len(mats)} materials, without mirrors x {low[0]:.4f} to {high[0]:.4f}, y {low[1]:.4f} to {high[1]:.4f}, z {low[2]:.4f} to {high[2]:.4f}")


if __name__ == "__main__":
    main()
