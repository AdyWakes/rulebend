"""G2: the hall in plain grey, at the size of ART.md. Later prompts replace it part by part."""
import math
import bpy
from kit import Build, camera, flat, remove

WALL, BAND = flat("block_wall", "#B9BDBE", 0.55), flat("block_band", "#4E5456", 0.5)
FLOOR, STEEL = flat("block_floor", "#8B8D8D", 0.35), flat("block_steel", "#5B6166", 0.45)
DARK, LIGHT = flat("block_dark", "#2A2D2F", 0.5), flat("block_light", "#DADAD6", 0.5)
MID = flat("block_mid", "#8E9294", 0.6)
ROWS = (-7.5, -2.5, 2.5, 7.5)
LAMP = flat("block_lamp", "#FFFFFF", emit=9)


def build():
    b = Build("block_floor", "LANE")
    b.sheet([(-30, -14, 0), (60, -14, 0), (60, 12, 0), (-30, 12, 0)], FLOOR)
    b.done(weighted=False)

    # The walls stand outside of the floor, so the hall inside is exactly 90 x 26 x 12 m.
    b = Build("block_walls", "ROOM_STATIC")
    b.span((-30.2, 60.2), (12, 12.2), (0, 12), WALL)
    b.span((-30.2, 60.2), (-14.2, -14), (0, 12), WALL)
    b.span((-30.2, -30), (-14, 12), (0, 12), WALL)
    b.span((60, 60.2), (-14, 12), (0, 12), WALL)
    b.span((-30, 60), (11.96, 12), (0, 1.2), BAND)
    b.done()

    b = Build("block_roof", "ROOM_STATIC")
    b.span((-30.2, 60.2), (-14.2, 12.2), (12, 12.1), DARK)
    for x in range(-30, 61, 6):
        for z in (10.2, 11.7):
            b.span((x - 0.07, x + 0.07), (-14, 12), (z - 0.07, z + 0.07), STEEL)
        for k in range(13):
            y = -14 + 2 * k
            b.cyl((x, y, 10.2), (x, y + 1, 11.7), 0.035, STEEL, n=6)
            b.cyl((x, y + 1, 11.7), (x, y + 2, 10.2), 0.035, STEEL, n=6)
    b.done()

    b = Build("block_columns", "ROOM_STATIC")
    for x in range(-30, 61, 6):
        for y in (11.8, -13.8):
            b.span((x - 0.15, x + 0.15), (y - 0.2, y + 0.2), (0, 12), STEEL)
    b.done()

    b = Build("block_ceiling_lights", "ROOM_STATIC")
    for y in ROWS:
        for x in range(-27, 58, 3):
            b.span((x - 0.75, x + 0.75), (y - 0.06, y + 0.06), (7.5, 7.53), LAMP)
            b.span((x - 0.77, x + 0.77), (y - 0.08, y + 0.08), (7.53, 7.6), DARK)
    b.done()

    b = Build("block_screen", "PROPS_STATIC")
    b.span((4.8, 13.2), (11.3, 11.5), (2.65, 6.05), DARK)
    for i in range(3):  # where the lines of text will be
        z = 5.0 - i * 0.85
        b.span((5.3, 7.6 - 0.2 * i), (11.28, 11.31), (z - 0.17, z + 0.17), LIGHT)
        b.span((10.6 + 0.2 * i, 12.7), (11.28, 11.31), (z - 0.22, z + 0.22), LIGHT)
    b.done()

    b = Build("block_window", "PROPS_STATIC")
    b.span((-6, 0), (11.9, 12.02), (2.3, 5.0), DARK)
    for i in range(3):
        b.span((-5.9 + i * 1.96, -4.02 + i * 1.96), (11.86, 11.92), (3.1, 4.8), LIGHT)
    b.span((-6.2, 0.2), (10.7, 12), (2.2, 2.3), STEEL)
    b.done()

    b = Build("block_launcher", "PROPS_STATIC")
    for y in (-0.45, 0.45):
        b.span((-13.2, -4.2), (y - 0.05, y + 0.05), (0.04, 0.16), STEEL)
    for i in range(10):
        b.span((-13.2 + i, -13.05 + i), (-0.65, 0.65), (0, 0.04), DARK)
    b.span((-4.55, -4.02), (-0.6, 0.6), (0.16, 0.62), MID)
    b.span((-14.9, -13.3), (-0.75, 0.75), (0, 1.3), MID)
    b.done()

    b = Build("block_barriers", "PROPS_STATIC")
    for i in range(5):
        b.span((15 + i * 2.1, 17 + i * 2.1), (6.4, 6.85), (0, 0.85), MID)
    b.done()

    b = Build("block_cabinets", "PROPS_STATIC")
    for x in (1.2, 2.05, 2.9):
        b.span((x - 0.4, x + 0.4), (11.0, 11.6), (0, 1.95), MID)
    b.done()

    b = Build("block_camera_stands", "PROPS_STATIC")
    for x, y, turn, h in ((4.2, 3.7, -1.9, 1.35), (8.3, 3.6, -0.9, 1.0), (13.6, 3.5, -2.3, 1.6)):
        for k in range(3):
            a = turn + k * 2 * math.pi / 3
            b.cyl((x + 0.5 * math.cos(a), y + 0.5 * math.sin(a), 0), (x, y, h), 0.02, DARK, n=8)
        b.box((x, y, h + 0.12), (0.34, 0.2, 0.2), DARK, rot=(0, 0, turn))
    b.done()

    # The outline of the physics: 4 x 1.7 m, nose at x = 0.
    b = Build("block_car", "CAR")
    side = [(-4, 0.25), (0, 0.25), (0, 0.72), (-1.05, 0.94), (-1.7, 1.4), (-3.05, 1.4), (-3.8, 0.98), (-4, 0.94)]
    from mathutils import Matrix
    b.prism(side, 1.7, LIGHT, matrix=Matrix.Translation((0, 0.85, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
    for x in (-3.25, -0.75):
        for y in (-0.76, 0.76):
            b.cyl((x, y - 0.1, 0.32), (x, y + 0.1, 0.32), 0.32, DARK, n=32)
    b.done(angle=15, weighted=False)

    b = Build("block_lane_marks", "LANE")
    top = (0, 0.002)
    for y in (-1.7, 1.7):
        b.span((0, 25), (y - 0.025, y + 0.025), top, LIGHT)
        for x in range(26):
            long = 0.6 if x % 5 == 0 else 0.3
            away = -1 if y < 0 else 1
            b.span((x - 0.025, x + 0.025), tuple(sorted((y, y + away * long))), top, LIGHT)
    b.span((10, 12), (-1.7, 1.7), (0, 0.003), MID)
    for x in (10, 12):
        b.span((x - 0.045, x + 0.045), (-1.7, 1.7), (0, 0.004), LIGHT)
    b.done()
    for x in range(0, 26, 2):
        name = f"block_number_{x:02d}"
        o = bpy.data.objects.get(name)
        if not o:
            c = bpy.data.curves.new(name, "FONT")
            c.body, c.size, c.align_x, c.align_y = str(x), 0.6, "CENTER", "CENTER"
            c.materials.append(LIGHT)
            o = bpy.data.objects.new(name, c)
            bpy.data.collections["LANE"].objects.link(o)
        o.location = (x, -2.6, 0.003)

    remove("block_light")
    lights = bpy.data.collections["LIGHTS"]
    for y in ROWS:
        name = f"block_light_{y}"
        if name not in bpy.data.objects:
            light = bpy.data.lights.new(name, "AREA")
            o = bpy.data.objects.new(name, light)
            lights.objects.link(o)
        o = bpy.data.objects[name]
        o.data.shape, o.data.size, o.data.size_y, o.data.energy = "RECTANGLE", 86, 0.15, 1300
        o.location = (15, y, 7.45)
        # The covers shine sideways and up too. These stand for that light until G5.
        up = bpy.data.objects.get(name + "_up") or bpy.data.objects.new(name + "_up", bpy.data.lights.new(name + "_up", "AREA"))
        if not up.users_collection:
            lights.objects.link(up)
        up.data.shape, up.data.size, up.data.size_y, up.data.energy = "RECTANGLE", 86, 0.15, 260
        up.location, up.rotation_euler = (15, y, 7.65), (math.pi, 0, 0)

    scene = bpy.context.scene
    bpy.data.collections["REF"].hide_render = True  # the stand-ins of G1
    bpy.context.view_layer.layer_collection.children["REF"].hide_viewport = True
    back = scene.world.node_tree.nodes["Background"]
    back.inputs[1].default_value = 0.0
    # Low, beside the launcher, along the whole lane to the yellow zone.
    camera("HERO", (-8.4, -2.9, 0.9), (9, 0.6, 0.9), 28)
