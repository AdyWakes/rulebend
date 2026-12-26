"""G16: how bright each of the 116 light fittings is. Nothing else lights the hall, apart from the room and the screen.

A fitting is one lamp: its cover and its lights always get the same level, so a dimmed lamp also looks dimmer.
Level 1 is the light that every fitting had after G5. `SETUPS` keeps the three plans that were compared, `CHOSEN` is in lab.blend.
Try one without saving it: npm run render -- GAME --car B --light rows
"""
import math

import bpy
from g05_roof import COLUMNS, ROWS, WARM
from kit import image

HALF_WATTS = 30  # of each half of a fitting at level 1
COVER, COVER_WARM = 14, 11  # how bright the covers look at level 1
# A camera sees every lamp that is on as white, also a dimmed one. So no cover is darker than this. What the brighter cover
# gives to the hall is taken from the lights of the same lamp, so its light stays the same.
COVER_LEAST = 16
COVER_WATTS = 0.37  # what a cover gives for each step of its brightness: 0.256 m2 x pi x 0.457, the average of lamp_cover


def row(*parts):
    """(level, first x, last x), ... for one row. Fittings that are not named are off."""
    return {x: level for level, a, b in parts for x in COLUMNS if a <= x <= b}


# Rows from the camera to the back wall: y = -7.5, -2.5 (both in front of the lane), 2.5 (behind it) and 7.5 (at the wall).
SETUPS = {
    # One dimmer for each row.
    "rows": (
        {"camera": 0.8, "lane": 2.1},
        (row(("camera", -27, 57)), row(("lane", -27, 57)), row(("lane", -27, 57)), row()),
    ),
    # No dimmers at all: every lamp is on or off, and all have the same power.
    "switches": (
        {"on": 3.0},
        (row(("on", -12, 3)), row(("on", -12, 3), ("on", 27, 27), ("on", 42, 42)), row(("on", -6, 15), ("on", 27, 27), ("on", 42, 42)), row()),
    ),
    # Dimmers for parts of a row. The first draft of it, as in g16_three_setups.png and g16_round1_*.
    "circuits_draft": (
        {"full": 5.8, "half": 1.4, "low": 0.3},
        (
            row(("low", -27, -18), ("full", -15, -3)),
            row(("low", -27, -12), ("half", -9, 0), ("low", 3, 57)),
            row(("low", -27, -3), ("full", 0, 9), ("half", 12, 15), ("low", 18, 57)),
            row(),
        ),
    ),
    # The same with softer steps between the parts, and two low lamps over the stair of the observation room.
    "circuits": (
        {"car": 5.7, "full": 5.4, "mid": 2.0, "half": 1.3, "low": 0.3},
        (
            row(("low", -27, -24), ("mid", -21, -18), ("car", -15, -3), ("low", 0, 0)),
            row(("low", -27, -12), ("half", -9, 0), ("low", 3, 57)),
            row(("low", -27, -6), ("half", -3, -3), ("full", 0, 9), ("mid", 12, 12), ("half", 15, 15), ("low", 18, 57)),
            row(("low", -9, -6)),
        ),
    ),
}
CHOSEN = "circuits"


def cover(name, base, strength):
    m = bpy.data.materials.get(name) or base.copy()
    m.name = name
    next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Strength"].default_value = strength
    return m


def cover_off(name, base):
    """Opal plastic without light: a middle grey, glossier than the lit one, with a hint of the LED board behind it."""
    m = bpy.data.materials.get(name) or base.copy()
    m.name = name
    t = m.node_tree
    shader, picture = (next(n for n in t.nodes if n.type == kind) for kind in ("BSDF_PRINCIPLED", "TEX_IMAGE"))
    picture.image = image("lamp_cover_off", True)
    for link in list(shader.inputs["Emission Color"].links):
        t.links.remove(link)
    shader.inputs["Emission Color"].default_value, shader.inputs["Emission Strength"].default_value = (0, 0, 0, 1), 0
    shader.inputs["Roughness"].default_value = 0.24
    t.links.new(picture.outputs[0], shader.inputs["Base Color"])
    return m


def apply(setup=CHOSEN):
    levels, plan = SETUPS[setup]
    here = bpy.data.collections["LIGHTS"]
    lane, others = bpy.data.collections["LANE"], bpy.data.collections["lit_without_lane"]
    for o in [o for o in here.objects if o.name.startswith("lamp_")]:
        bpy.data.objects.remove(o)
    fittings = {(round(o.location.x), round(o.location.y, 1)): o for o in bpy.data.objects if o.name.startswith("lamp_fitting")}
    assert len(fittings) == len(ROWS) * len(COLUMNS)
    white, warm = bpy.data.materials["lamp_cover"], bpy.data.materials["lamp_cover_warm"]
    shape = bpy.data.objects["lamp_fitting"].data
    count = {}
    for y, on in zip(ROWS, plan):
        for x in COLUMNS:
            level, is_warm = on.get(x, "off"), (x, y) == WARM
            power = levels.get(level, 0)
            count[level] = count.get(level, 0) + 1
            tag = f"{'warm_' if is_warm else ''}{level}"
            mesh = bpy.data.meshes.get(f"lamp_fitting_{tag}")
            if not mesh:
                mesh = shape.copy()
                mesh.name = f"lamp_fitting_{tag}"
            slot = next(i for i, m in enumerate(mesh.materials) if m.name.startswith("lamp_cover"))
            fittings[x, y].data = mesh
            if not power:
                mesh.materials[slot] = cover_off("lamp_cover_off", white)
                continue
            usual = (COVER_WARM if is_warm else COVER) * power
            strength = max(usual, COVER_LEAST)
            mesh.materials[slot] = cover(f"lamp_cover_{tag}", warm if is_warm else white, strength)
            watts = HALF_WATTS * power - (strength - usual) * COVER_WATTS / 2
            name = f"lamp_light_{tag}"
            light = bpy.data.lights.get(name) or bpy.data.lights.new(name, "AREA")
            light.shape, light.size, light.size_y, light.energy = "RECTANGLE", 1.45, 0.07, watts
            light.use_temperature, light.temperature = True, 4000 if is_warm else 5000
            # Two halves, turned outwards. The floor has its own copy of each without a mirror image, see g05_roof.py.
            for side, s in (("a", -1), ("b", 1)):
                for end, lit in (("", others), ("_floor", lane)):
                    o = bpy.data.objects.new(f"lamp_{x}_{y}_{side}{end}", light)
                    here.objects.link(o)
                    o.location, o.rotation_euler = (x, y + s * 0.045, 7.485), (s * math.radians(40), 0, 0)
                    o.light_linking.receiver_collection = lit
                    o.visible_glossy = lit is not lane
    return count


def build():
    count = apply()
    for name in ("lamp_cover", "lamp_cover_warm"):  # the other covers are copies of these
        bpy.data.materials[name].use_fake_user = True
    for kind in (bpy.data.lights, bpy.data.meshes, bpy.data.materials):  # what the old plan used
        for block in [b for b in kind if b.name.startswith("lamp_") and not b.users]:
            kind.remove(block)
    return count
