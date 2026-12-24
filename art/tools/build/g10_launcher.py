"""G10: rails, sled, cable, shock absorbers and the drive. The sled is an object of its own.

Origin of the sled: the front face of its pads, the middle of the lane, the top of the rails. So its x is the
x of the rear bumper it pushes. Its last position is x = -4.
"""
import math

import kit
from kit import Build, Nodes, camera, flat, linear, palette, textured
from mathutils import Matrix, Vector

TOP, TRACK = 0.145, 0.45  # height of the rails, and their distance from the middle
BACK, FRONT, END = -13.2, -4.2, -4.0
ALONG = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # an outline in y and z, pushed along x


def hazard():
    n = Nodes("hazard_stripes")
    paint = n.new("ShaderNodeVertexColor", layer_name="Color")
    _, r, _ = n.split(n.tex("coat_orm", (0.5, 0.5)))
    return n.set(Base_Color=n.mix(1, n.tex("hazard_color", colour=True), paint.outputs[0], "MULTIPLY"), Roughness=r, Metallic=0.0,
                 Normal=n.normal(n.tex("coat_normal", (0.5, 0.5)), 0.07))


def grease(low, high, at_least=0.45):
    """Brown grease and dust near the floor plates."""
    def tint(w):
        t = at_least + (1 - at_least) * min(1, max(0, (w.z - low) / (high - low)))
        return (t, t * (0.90 + 0.10 * t), t * (0.78 + 0.22 * t))
    return tint


def rails(p):
    side = textured("rail_side", "#857D76", "steel", metal=1.0, rough=0.14)
    b = Build("launcher_rails", "PROPS_STATIC", 101)
    half = [(0.050, 0.020), (0.050, 0.028), (0.014, 0.036), (0.008, 0.046), (0.008, 0.102), (0.016, 0.112), (0.024, 0.117), (0.024, 0.138), (0.019, 0.144)]
    shape = half + [(-y, z) for y, z in half[::-1]]
    for s in (-1, 1):
        for i in range(3):  # three 3 m bars, joined by fish plates
            x0 = BACK + 3 * i
            b.prism(shape, 2.996, side, matrix=Matrix.Translation((x0 + 0.002, s * TRACK, 0)) @ ALONG, tint=grease(0.03, 0.10))
            # Wheels keep the middle of the head bright.
            b.box((x0 + 1.5, s * TRACK, TOP - 0.0005), (2.996, 0.034, 0.001), p["steel"])
            if i:
                for q in (-1, 1):
                    b.box((x0, s * TRACK + q * 0.0125, 0.074), (0.34, 0.009, 0.050), side, bevel=0.002, seg=1, tint=0.8)
                    for k in (-0.12, -0.05, 0.05, 0.12):
                        b.bolt((x0 + k, s * TRACK + q * 0.017, 0.074), (0, q, 0), 0.008, p["zinc"], washer=False)
        b.box((BACK + 0.02, s * TRACK, 0.21), (0.05, 0.07, 0.15), p["teal"], bevel=0.004)  # rear stop
    for i in range(9):  # the tenth is the heavy one below the front beam
        x = BACK + 0.1 + i * 0.975
        b.box((x, 0, 0.010), (0.18, 1.34, 0.020), p["beam"], bevel=0.003, tint=grease(-0.02, 0.03, 0.6))
        for s in (-1, 1):
            for q in (-1, 1):
                b.bolt((x + q * 0.055, s * 0.625, 0.020), (0, 0, 1), 0.012, p["zinc"])  # into the floor
                b.box((x, s * TRACK + q * 0.058, 0.030), (0.07, 0.040, 0.016), p["beam"], bevel=0.003, seg=1, tint=0.75)  # clips hold the rail foot
                b.bolt((x, s * TRACK + q * 0.066, 0.038), (0, 0, 1), 0.009, p["zinc"])
    # The front beam takes the hit of the sled, so it is the heaviest part.
    b.box((-4.17, 0, 0.085), (0.12, 1.12, 0.130), p["teal"], bevel=0.006)
    b.box((-4.21, 0, 0.012), (0.34, 1.34, 0.024), p["beam"], bevel=0.003)
    for s in (-1, 1):
        for x in (-4.33, -4.09):
            b.bolt((x, s * 0.62, 0.024), (0, 0, 1), 0.016, p["zinc"])
        y = s * 0.24  # shock absorber: cylinder, bright rod, rubber head
        b.cyl((-4.23, y, 0.090), (-4.50, y, 0.090), 0.036, p["dark"], n=24, bevel=0.004)
        b.cyl((-4.23, y, 0.090), (-4.25, y, 0.090), 0.046, p["zinc"], n=24, bevel=0.003)
        b.cyl((-4.48, y, 0.090), (-4.505, y, 0.090), 0.040, p["zinc"], n=24, bevel=0.003)
        b.cyl((-4.50, y, 0.090), (-4.60, y, 0.090), 0.014, p["steel"], n=16)
        b.cyl((-4.60, y, 0.090), (-4.635, y, 0.090), 0.030, p["rubber"], n=20, bevel=0.006)
    # Pulley at the front. The cable turns round it and goes back below.
    for s in (-1, 1):
        b.box((-4.34, s * 0.045, 0.085), (0.20, 0.012, 0.120), p["teal"], bevel=0.003)
    b.cyl((-4.36, -0.06, 0.085), (-4.36, 0.06, 0.085), 0.014, p["zinc"], n=16)
    b.lathe([(0, -0.022), (0.066, -0.022), (0.066, -0.014), (0.054, -0.004), (0.054, 0.004), (0.066, 0.014), (0.066, 0.022), (0, 0.022)], p["steel"], n=36, matrix=kit.frame((-4.36, 0, 0.085), (-4.36, 1, 0.085)))
    b.done()


def cable(p):
    rope = textured("steel_cable", "#A2A3A2", "steel", metal=1.0, rough=0.02, normal="rope_normal", bump=0.9)
    b = Build("launcher_cable", "PROPS_STATIC", 102)
    r = 0.0065
    old = lambda w: (1, 1, 1) if w.x > -12.9 else (0.42, 0.38, 0.32)  # grease where it never runs over the pulley
    for z in (0.085 + 0.0605, 0.085 - 0.0605):
        m = kit.frame((BACK - 0.2, 0, z), (0, 0, z))
        for x0, x1 in ((0, 0.5), (0.5, 9.04)):
            b.lathe([(r, x0), (r, x1)], rope, n=10, matrix=m, closed=False, uv=kit.around(1, 1 / 0.075), tint=old)
    b.tube([(-4.36 + 0.0605 * math.sin(a), 0, 0.085 + 0.0605 * math.cos(a)) for a in [math.pi * i / 14 for i in range(15)]], r, rope, n=10)
    b.done()


def sled(p):
    stripes = hazard()
    pad = textured("push_pad", "#262626", "rubber", scale=1.0, bump=0.3)
    b = Build("launcher_sled", "PROPS_STATIC", 103)
    z = lambda h: h + TOP  # heights above the rail
    for s in (-1, 1):
        for x in (-0.82, -0.30):  # bogies: a block with two wheels that run on the rail
            b.box((x, s * TRACK, z(0.088)), (0.25, 0.10, 0.076), p["dark"], bevel=0.006)
            for q in (-0.07, 0.07):
                b.lathe([(0, -0.030), (0.041, -0.030), (0.045, -0.026), (0.045, 0.026), (0.041, 0.030), (0, 0.030)], p["steel"], n=28, matrix=kit.frame((x + q, s * TRACK, z(0.045)), (x + q, s * TRACK + 1, z(0.045))))
                b.bolt((x + q, s * TRACK + s * 0.052, z(0.082)), (0, s, 0), 0.011, p["zinc"])
        # A side plate keeps feet away from the wheels.
        b.box((-0.555, s * 0.566, z(0.098)), (0.83, 0.008, 0.116), stripes, bevel=0.002, seg=1, tint=lambda w: 0.72 + 0.28 * min(1, max(0, (w.z - 0.18) / 0.05)))
        for x in (-0.90, -0.555, -0.21):
            b.bolt((x, s * 0.570, z(0.135)), (0, s, 0), 0.008, p["zinc"])
        # Post and brace: the push goes from the plate through the brace into the base.
        b.box((-0.195, s * 0.38, z(0.38)), (0.09, 0.09, 0.45), p["teal"], bevel=0.007)
        a, c = Vector((-0.86, s * 0.38, z(0.175))), Vector((-0.235, s * 0.38, z(0.52)))
        b.box((0, 0, (c - a).length / 2), (0.075, 0.075, (c - a).length), p["teal"], matrix=kit.frame(a, c), bevel=0.006)
        b.prism([(0, 0), (0.16, 0), (0, 0.13)], 0.012, p["teal"], bevel=0.002, seg=1, matrix=Matrix.Translation((-0.24, s * 0.38 + 0.006, z(0.158))) @ Matrix(((-1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
        b.box((-0.86, s * 0.38, z(0.166)), (0.16, 0.13, 0.014), p["teal"], bevel=0.003)
        for x in (-0.915, -0.80):
            for q in (-0.05, 0.05):
                b.bolt((x, s * 0.38 + q, z(0.173)), (0, 0, 1), 0.009, p["zinc"])
    b.box((-0.545, 0, z(0.142)), (0.83, 1.12, 0.024), p["teal"], bevel=0.004, tint=lambda w: 0.94)
    b.box((-0.90, 0, z(0.185)), (0.09, 0.67, 0.07), p["teal"], bevel=0.007)
    for h in (0.25, 0.50):
        b.box((-0.195, 0, z(h)), (0.07, 0.68, 0.07), p["teal"], bevel=0.007)
    # Push plate with folded, striped edges, and two thick rubber pads.
    b.box((-0.137, 0, z(0.365)), (0.026, 1.24, 0.47), p["teal"], bevel=0.004)
    for s in (-1, 1):
        b.box((-0.162, s * 0.624, z(0.365)), (0.084, 0.012, 0.484), stripes, bevel=0.003, seg=1)
        b.box((-0.062, s * 0.335, z(0.360)), (0.124, 0.49, 0.36), pad, bevel=0.022, seg=4)
        for y in (0.16, 0.51):
            for h in (0.235, 0.485):
                b.cyl((-0.005, s * y, z(h)), (-0.0005, s * y, z(h)), 0.015, p["hole"], n=16)
    b.box((-0.162, 0, z(0.605)), (0.084, 1.236, 0.012), stripes, bevel=0.003, seg=1)
    # Clamp on the cable, and the catch that hits the shock absorbers.
    b.box((-0.50, 0, z(0.062)), (0.24, 0.09, 0.136), p["dark"], bevel=0.006)
    for x in (-0.57, -0.50, -0.43):
        b.bolt((x, -0.045, z(0.04)), (0, -1, 0), 0.010, p["zinc"])
    for s in (-1, 1):
        b.box((-0.655, s * 0.24, z(0.035)), (0.036, 0.12, 0.19), p["dark"], bevel=0.005)
    return b.done(origin=(0, 0, TOP))


def drive(p):
    b = Build("launcher_drive", "PROPS_STATIC", 104)
    b.box((-14.1, 0, 0.03), (1.62, 1.56, 0.06), p["beam"], bevel=0.006, tint=grease(0.0, 0.07, 0.6))
    for x in (-14.84, -14.1, -13.36):
        for s in (-1, 1):
            b.bolt((x, s * 0.72, 0.06), (0, 0, 1), 0.016, p["zinc"])
    # Electric cabinet at the back.
    low = lambda w: 0.80 + 0.20 * min(1, max(0, (w.z - 0.10) / 0.35))
    b.box((-14.60, 0, 0.72), (0.52, 1.40, 1.30), p["teal"], bevel=0.008, tint=low)
    for s in (-1, 1):
        b.box((-14.337, s * 0.345, 0.74), (0.012, 0.66, 1.14), p["teal"], bevel=0.004, tint=low)
        b.box((-14.325, s * 0.06, 0.78), (0.016, 0.022, 0.16), p["zinc"], bevel=0.004)
        for z in (0.32, 1.16):
            b.cyl((-14.332, s * 0.672, z - 0.04), (-14.332, s * 0.672, z + 0.04), 0.009, p["zinc"], n=10)
    for z0 in (0.24, 1.02):  # vents on the side that people see
        b.box((-14.60, -0.7015, z0 + 0.085), (0.34, 0.004, 0.20), p["hole"])
        for i in range(7):
            b.box((-14.60, -0.708, z0 + 0.010 + 0.026 * i), (0.34, 0.018, 0.0025), p["teal"], rot=(-0.7, 0, 0))
    b.box((-14.60, -0.725, 0.76), (0.12, 0.05, 0.12), p["yellow"], bevel=0.008)  # emergency stop
    b.cyl((-14.60, -0.750, 0.76), (-14.60, -0.768, 0.76), 0.017, p["zinc"], n=16)
    b.lathe([(0, 0), (0.032, 0), (0.036, 0.006), (0.034, 0.016), (0.022, 0.023), (0, 0.025)], p["red"], n=28, matrix=kit.frame((-14.60, -0.766, 0.76), (-14.60, -2, 0.76)))
    b.cyl((-14.60, -0.55, 1.37), (-14.60, -0.55, 1.44), 0.018, p["zinc"], n=16)
    b.lathe([(0, 0)] + [(0.034 - 0.003 * (i % 2), 0.0075 * i) for i in range(13)] + [(0, 0.09)], flat("status_lamp", linear("#2F9A55"), 0.25, emit=0.55), n=24, matrix=Matrix.Translation((-14.60, -0.55, 1.44)))
    b.cyl((-14.60, -0.55, 1.53), (-14.60, -0.55, 1.545), 0.036, p["dark"], n=24, bevel=0.003)
    # Motor: a finned cylinder across the lane, then the gearbox, then the drum below its guard.
    m = kit.frame((-13.80, -0.74, 0.44), (-13.80, 0, 0.44))
    b.lathe([(0, 0.02), (0.12, 0.02), (0.165, 0.05), (0.170, 0.10), (0.170, 0.12), (0.150, 0.12), (0.150, 0.44), (0.175, 0.44), (0.175, 0.47), (0, 0.47)], p["grey"], n=40, matrix=m, tint=0.9)
    for i in range(28):
        a = 2 * math.pi * i / 28
        b.box((0.163 * math.cos(a), 0.163 * math.sin(a), 0.28), (0.030, 0.005, 0.32), p["grey"], matrix=m, rot=(0, 0, a), tint=0.85)
    b.lathe([(0, 0.0185), (0.112, 0.0185), (0.112, 0.022), (0, 0.022)], p["hole"], n=36, matrix=m)  # air comes in behind a wire guard
    for r in (0.018, 0.034, 0.050, 0.066, 0.082, 0.098, 0.111):
        b.lathe([(r, 0.013), (r + 0.0035, 0.013), (r + 0.0035, 0.0165), (r, 0.0165), (r, 0.013)], p["zinc"], n=32, matrix=m)
    for i in range(4):
        b.box((0, 0, 0.0170), (0.222, 0.004, 0.003), p["zinc"], matrix=m, rot=(0, 0, math.pi * i / 4 + 0.3))
    b.box((-13.80, -0.50, 0.635), (0.17, 0.14, 0.09), p["grey"], bevel=0.008)  # terminal box with its cable
    b.tube([(-13.88, -0.50, 0.64), (-14.02, -0.50, 0.64), (-14.12, -0.50, 0.50), (-14.18, -0.50, 0.30), (-14.34, -0.50, 0.24)], 0.013, p["rubber"], n=10, smooth=2)
    for s in (-1, 1):
        b.box((-13.80 + s * 0.13, -0.46, 0.16), (0.07, 0.26, 0.21), p["dark"], bevel=0.006)
    b.box((-13.80, -0.135, 0.37), (0.46, 0.27, 0.62), p["teal"], bevel=0.030, seg=4, tint=low)
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.bolt((-13.80 + sx * 0.19, -0.272, 0.37 + sz * 0.26), (0, -1, 0), 0.011, p["zinc"])
    guard = [(-0.30, 0), (0.30, 0), (0.30, 0.20)] + [(0.30 * math.cos(a), 0.36 + 0.24 * math.sin(a)) for a in [math.pi * i / 14 for i in range(15)]]
    b.prism(guard, 0.34, p["teal"], bevel=0.006, matrix=Matrix.Translation((-13.72, 0.36, 0.06)) @ Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))), tint=low)
    b.box((-13.416, 0.0, 0.10), (0.012, 0.10, 0.19), p["hole"])  # the slot for the cable
    b.box((-13.2895, 0.0, 0.030), (0.004, 0.10, 0.045), p["hole"])
    b.add(kit.text_mesh("LAUNCHER", 0.075), p["white"], Matrix.Translation((-14.3295, 0.345, 1.14)) @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))), closed=False)
    b.box((-13.50, 0, 0.12), (0.17, 0.16, 0.20), p["teal"], bevel=0.006, tint=low)
    # Power comes along the floor from the wall, in a steel channel.
    b.box((-14.60, 4.0, 0.012), (0.10, 6.6, 0.024), p["zinc"], bevel=0.004, tint=grease(-0.02, 0.03, 0.7))
    b.done()


def build():
    kit.remove("block_launcher")
    p = palette()
    p["teal"] = kit.worn("machine_teal", "#1F4650")
    p["beam"] = kit.worn("machine_grey", "#5B6166")
    rails(p)
    cable(p)
    sled(p).location = (END, 0, TOP)
    drive(p)
    camera("REVIEW_LAUNCHER", (-6.75, -2.05, 1.15), (-4.75, 0.05, 0.30), 32)
    camera("REVIEW_DRIVE", (-11.3, -2.9, 1.55), (-13.9, -0.1, 0.55), 38)
