"""G3: the polished concrete floor. One flat plane; everything else is in its maps."""
import math
import kit
from kit import Build, Nodes, camera


def material():
    n = Nodes("floor_concrete")
    turn = math.radians(31)
    mix, hall_rough, bright = n.split(n.tex("floor_hall", (1 / 90, 1 / 26), (30, 14), extension="EXTEND"))
    # Joints at x = 0, 6, 12 ... and y = -3.5, 2.5, 8.5, so none lies under the lane marks.
    slab_dark, slab_rough, _ = n.split(n.tex("floor_slab", (1 / 6, 1 / 6), (0, 3.5)))
    lane_dark, lane_rough, _ = n.split(n.tex("floor_lane", (1 / 22, 1 / 26), (6, 14), extension="EXTEND"))
    a = dict(scale=(1 / 3, 1 / 3))
    b = dict(scale=(1 / 3.7, 1 / 3.7), turn=turn)
    colour = n.mix(mix, n.tex("floor_a_color", colour=True, **a), n.tex("floor_b_color", colour=True, **b))
    shade = n.math("MULTIPLY", slab_dark, lane_dark)
    # 0.5 in the map is no change. The map was drawn in sRGB steps, so in linear light it counts double.
    shade = n.math("MULTIPLY", shade, n.math("MULTIPLY_ADD", bright, 1.5, 0.25))
    _, rough_a, _ = n.split(n.tex("floor_a_orm", **a))
    _, rough_b, _ = n.split(n.tex("floor_b_orm", **b))
    lerp = n.new("ShaderNodeMix", data_type="FLOAT")
    for socket, value in zip((lerp.inputs[0], lerp.inputs[2], lerp.inputs[3]), (mix, rough_a, rough_b)):
        n.put(socket, value)
    rough = lerp.outputs[0]
    for more, share in ((hall_rough, 0.36), (slab_rough, 0.5), (lane_rough, 0.6)):
        rough = n.math("ADD", rough, n.math("MULTIPLY_ADD", more, share, -0.5 * share))
    rough = n.math("MINIMUM", n.math("MAXIMUM", rough, 0.18), 0.45)
    normal = n.mix(mix, n.tex("floor_a_normal", **a), n.tex("floor_b_normal", **b))
    return n.set(Base_Color=n.times(colour, shade), Roughness=rough, Normal=n.normal(normal, 0.04), IOR=1.5)


def build():
    kit.remove("block_floor")
    b = Build("floor", "LANE")
    b.sheet([(-30, -14, 0), (60, -14, 0), (60, 12, 0), (-30, 12, 0)], material(),
            uv=[(-30, -14), (60, -14), (60, 12), (-30, 12)], tint=1)
    obj = b.done(weighted=False)
    # Only the maps give shades here.
    for corner in obj.data.color_attributes["Color"].data:
        corner.color = (1, 1, 1, 1)
    camera("REVIEW_FLOOR", (3.2, -6.4, 1.3), (8.6, 0.4, 0), 28)
