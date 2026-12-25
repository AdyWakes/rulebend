"""G12: painted marks, 0.5 mm above the floor. The positions are exact, because players measure with them.

lane_edges, lane_number_XX, goal_zone_fill and goal_zone_line_a/b are pieces of their own.
"""
import math

import kit
from kit import Build, Nodes, camera, image

UP = 0.0005  # the lines. The zone lies just under them, so no two pieces fight for the same place.
UNDER = 0.0003
EDGE, END = 1.7, 25
ZONE = (10.0, 12.0)
DIGIT_Y = -2.64
WIDE = {1: 0.32}  # the space a digit takes, otherwise 0.37


def paint(name, picture):
    n = Nodes(name)
    colour = n.tex(picture, colour=True)
    image(picture, True).alpha_mode = "CHANNEL_PACKED"
    tint = n.new("ShaderNodeVertexColor", layer_name="Color")
    _, rough, _ = n.split(n.tex("coat_orm", (1.7, 1.7)))
    m = n.set(Base_Color=n.mix(1, colour, tint.outputs[0], "MULTIPLY"), Alpha=colour.node.outputs[1],
              Roughness=n.math("ADD", rough, 0.12, clamp=True), Metallic=0.0, IOR=1.45)
    m.surface_render_method = "BLENDED"
    return m


def line(b, x0, y0, x1, y1, wide, long, mat, start, up=UP):
    """A strip from one point to another, `wide` across with its margin. start: where in the picture, in metres."""
    d = math.hypot(x1 - x0, y1 - y0)
    sx, sy = -(y1 - y0) / d * wide / 2, (x1 - x0) / d * wide / 2
    u = (start / long, (start + d) / long)
    b.sheet([(x0 - sx, y0 - sy, up), (x1 - sx, y1 - sy, up), (x1 + sx, y1 + sy, up), (x0 + sx, y0 + sy, up)], mat,
            uv=[(u[0], 0), (u[1], 0), (u[1], 1), (u[0], 1)], tint=1)


def edges():
    mat = paint("paint_line", "paint_line")
    b = Build("lane_edges", "LANE", 121)
    for side, shift in ((-1, 0.0), (1, 1.7)):
        line(b, -0.025, side * EDGE, END + 0.025, side * EDGE, 0.07, 4.0, mat, shift)
        for x in range(END + 1):
            far = 0.6 if x % 5 == 0 else 0.3
            y = side * (EDGE + 0.0245)
            line(b, x, y, x, y + side * far, 0.07, 4.0, mat, b.random.random() * 4)
    return b.done(weighted=False)


def number(value, x, y=DIGIT_Y):
    """One number as an object. Its origin is the middle of the number."""
    mat = paint("paint_numbers", "paint_numbers")
    b = Build(f"lane_number_{value:02d}", "LANE", 130 + value)
    digits = [int(c) for c in str(value)]
    room = [WIDE.get(d, 0.37) for d in digits]
    at = x - sum(room) / 2
    for d, r in zip(digits, room):
        c, u, v = at + r / 2, (d % 5) / 5, (d // 5) / 2
        half = r / 2  # the quad is as wide as the space, so quads never overlap
        e, f = (0.2 - half) / 2.0, 0.003 / 1.0
        b.sheet([(c - half, y - 0.247, UP), (c + half, y - 0.247, UP), (c + half, y + 0.247, UP), (c - half, y + 0.247, UP)], mat,
                uv=[(u + e, v + f), (u + 0.2 - e, v + f), (u + 0.2 - e, v + 0.5 - f), (u + e, v + 0.5 - f)], tint=1)
        at += r
    return b.done(origin=(x, y, 0), weighted=False)


def zone():
    inner = EDGE - 0.025
    fill = Build("goal_zone_fill", "LANE", 122)
    x0, x1 = ZONE[0] + 0.045, ZONE[1] - 0.045
    fill.sheet([(x0, -inner, UNDER), (x1, -inner, UNDER), (x1, inner, UNDER), (x0, inner, UNDER)], paint("paint_zone", "paint_zone"),
               uv=[(0, 0), (1, 0), (1, 1), (0, 1)], tint=1)
    fill.done(origin=((x0 + x1) / 2, 0, 0), weighted=False)
    mat = paint("paint_zone_line", "paint_zone_line")
    for name, x, way in (("a", ZONE[0], 1), ("b", ZONE[1], -1)):
        b = Build(f"goal_zone_line_{name}", "LANE", 123)
        line(b, x, -inner * way, x, inner * way, 0.11, 2 * inner, mat, 0, 0.0004)
        b.done(origin=(x, 0, 0), weighted=False)


def build():
    kit.remove("block_lane_marks", "block_number")
    edges()
    zone()
    for x in range(0, 25, 2):
        number(x, x)
    camera("REVIEW_MARKS", (8.7, -4.3, 1.5), (10.5, -1.5, 0), 28)
    camera("REVIEW_PAINT", (9.0, -2.0, 0.75), (10.15, -0.75, 0), 35)
