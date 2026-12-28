"""The Blender side of art.mjs. It reads the hall or the car and writes plain numbers. It never saves a .blend file.

  blender -b lab_bake.blend --python export.py -- hall art/cache/export
  blender -b car.blend      --python export.py -- car  art/cache/export
  blender -b                --python export.py -- light art/cache/export public/models/light/mission_2 90

For every web file it writes NAME.json (nodes and materials) and NAME.bin (the vertices).
Axes of the web: x stays, up is y, and Blender's y points to -z.
"""
import json
import os
import sys
import bpy
import numpy as np

what, out, *rest = sys.argv[sys.argv.index("--") + 1:]
os.makedirs(out, exist_ok=True)

# Repeated props. Each family is stored once and drawn many times.
FAMILIES = ("lamp_fitting", "roof_truss", "concrete_barrier", "traffic_cone", "light_gate_post", "cable_reel_hanging")
LAUNCHER = ("launcher_rails", "launcher_drive", "launcher_cable")
CORE_PROPS = ("screen_face", "screen_frame", "status_bar")  # big parts that belong to the room
# These keep a node of their own: the game moves, measures or colours them, or they are see-through.
SINGLE = ("floor", "lane_edges", "goal_zone_fill", "goal_zone_line_a", "goal_zone_line_b", "screen_face", "status_bar",
          "window_glass", "wear_floor", "wear_dust_walls", "wear_dust_props")
FLAT_ON_FLOOR = ("floor", "lane_", "goal_zone_", "wear_")

# car.glb has 10 materials. Left: names in Blender, right: names in the file.
CAR = {
    "car_paint": "car_paint", "car_bumper": "car_bumper", "car_glass": "car_glass", "car_cloth": "car_cloth", "tyre": "car_tyre",
    "car_lens_clear": "car_lens", "car_lens_blinker": "car_lens", "car_lens_amber": "car_lens", "car_lens_red": "car_lens",
    "car_lamp_housing": "car_lamps", "car_lamp_housing_dark": "car_lamps", "car_bulb": "car_lamps", "car_chrome": "car_lamps",
    "car_sticker": "car_decals", "car_frit": "car_decals",
}
WHEEL = ("wheel_machined", "wheel_dark", "plastic_black", "shadow_gap", "zinc", "rubber_black", "wheel_kerb_mark", "brake_ring", "paint_steel")


# ---------------------------------------------------------------- materials

def number(x):
    return round(float(x), 5)


def constant(socket):
    v = socket.default_value
    return [number(c) for c in v][:3] if hasattr(v, "__len__") else number(v)


def before(socket):
    return socket.links[0].from_node, socket.links[0].from_socket


def picture(node):
    """Image name and how often it repeats: u = scale * turn(u) + move, in Blender's directions."""
    d = {"image": os.path.splitext(node.image.name)[0], "scale": [1, 1], "move": [0, 0], "turn": 0, "clamp": node.extension != "REPEAT"}
    if node.inputs[0].is_linked:
        m, _ = before(node.inputs[0])
        if m.type == "MAPPING":
            d.update(scale=constant(m.inputs["Scale"])[:2], move=constant(m.inputs["Location"])[:2], turn=constant(m.inputs["Rotation"])[2])
    return d


def colour(socket):
    """Everything in the hall is picture x tint x vertex colour, in any order."""
    if not socket.is_linked:
        return {"tint": constant(socket)}
    n, s = before(socket)
    if n.type == "TEX_IMAGE":
        return {"picture": picture(n)}
    if n.type == "VERTEX_COLOR":
        return {"vertex": True}
    if n.type == "MIX" and n.blend_type == "MULTIPLY":
        a, b = colour(n.inputs[6]), colour(n.inputs[7])
        if "tint" in a and "tint" in b:
            a["tint"] = [x * y for x, y in zip(a["tint"], b.pop("tint"))]
        return {**b, **a}
    if n.type == "MIX" and n.blend_type == "MIX":  # worn paint: chips on top of dirt on top of paint
        dirt, _ = before(n.inputs[6])
        worn = colour(dirt.inputs[6])
        share = lambda node: constant(before(node.inputs[0])[0].inputs[1])
        worn["worn"] = {"tint": worn.pop("tint"), "dirt": [share(dirt), constant(dirt.inputs[7])], "chips": [share(n), constant(n.inputs[7])]}
        return worn
    raise ValueError(f"cannot read the colour node {n.name} of type {n.type}")


def value(socket):
    if not socket.is_linked:
        return {"value": constant(socket)}
    n, s = before(socket)
    if n.type == "MATH" and n.operation == "ADD":
        return {**value(n.inputs[0]), "add": constant(n.inputs[1])}
    if n.type == "SEPARATE_COLOR":
        t, _ = before(n.inputs[0])
        return {"picture": picture(t), "channel": "RGB"[["Red", "Green", "Blue"].index(s.name)]}
    if n.type == "TEX_IMAGE":
        return {"picture": picture(n), "channel": "A"}
    raise ValueError(f"cannot read the value node {n.name} of type {n.type}")


def bumps(socket):
    if not socket.is_linked:
        return None
    n, _ = before(socket)
    t, _ = before(n.inputs["Color"])
    return {"picture": picture(t), "strength": constant(n.inputs["Strength"])}


def describe(m):
    b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if b is None:
        tint = next((constant(n.inputs[0]) for n in m.node_tree.nodes if n.type == "BSDF_TRANSPARENT" and not n.inputs[0].is_linked), None)
        return {"special": "glass", "tint": tint}
    if m.name == "floor_concrete":
        a = next(n for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image.name.startswith("floor_a_color"))
        xf = picture(a)
        return {"special": "floor", "colour": {"picture": xf}, "rough": {"picture": {**xf, "image": "floor_a_orm"}, "channel": "G"},
                "metal": {"value": 0}, "normal": {"picture": {**xf, "image": "floor_a_normal"}, "strength": 0.04}}
    d = {"colour": colour(b.inputs["Base Color"]), "rough": value(b.inputs["Roughness"]), "metal": value(b.inputs["Metallic"])}
    if (n := bumps(b.inputs["Normal"])):
        d["normal"] = n
    if b.inputs["Alpha"].is_linked:
        d["alpha"] = value(b.inputs["Alpha"])
    if constant(b.inputs["Emission Strength"]) > 0:
        d["glow"] = {**colour(b.inputs["Emission Color"]), "strength": constant(b.inputs["Emission Strength"])}
    if b.inputs["Coat Weight"].is_linked or constant(b.inputs["Coat Weight"]) > 0:
        d["coat"] = {"weight": value(b.inputs["Coat Weight"]), "rough": value(b.inputs["Coat Roughness"]), "normal": bumps(b.inputs["Coat Normal"])}
    if min(tint := constant(b.inputs["Specular Tint"])) < 1:
        d["shine"] = tint
    return d


_means = {}


def mean(image):
    """Average of a picture, as linear numbers."""
    if image not in _means:
        i = next(i for i in bpy.data.images if os.path.splitext(i.name)[0] == image)
        px = np.empty(i.size[0] * i.size[1] * 4, np.float32)
        i.pixels.foreach_get(px)
        px = px.reshape(-1, 4)[:, :3]
        if i.colorspace_settings.name == "sRGB":
            px = np.where(px <= 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4)
        _means[image] = px.mean(0)
    return _means[image]


def flat(d):
    """The same material without pictures: their average instead. Returns tint, uses vertex colour, and the palette entry."""
    c, r = d["colour"], d["rough"]
    tint = np.array(c.get("tint", (1, 1, 1)), float)
    if "picture" in c:
        tint = tint * mean(c["picture"]["image"])
    rough = r["value"] if "value" in r else mean(r["picture"]["image"])["RGB".index(r["channel"])] + r.get("add", 0)
    metal = d["metal"]["value"] if "value" in d["metal"] else round(float(mean(d["metal"]["picture"]["image"])[2]))
    glow = [g * d["glow"]["strength"] for g in d["glow"]["tint"]] if "glow" in d else [0, 0, 0]
    coat = [d["coat"]["weight"]["value"], d["coat"]["rough"]["value"]] if "coat" in d else [0, 0]
    entry = {"rough": round(float(min(1, max(0, rough))), 3), "metal": metal, "glow": [round(g, 4) for g in glow], "coat": coat}
    return tint, bool(c.get("vertex")), entry


def pictures(d):
    return [p for p in (d["colour"].get("picture"), d["rough"].get("picture"), (d.get("normal") or {}).get("picture"), (d.get("glow") or {}).get("picture")) if p]


OWN = ("status_bar", "screen_face", "room_screen", "floor_concrete", "window_glass")


class Materials:
    """The materials of one web file. Materials that differ only by their tint become one: the tint goes into the vertices."""

    def __init__(self):
        self.list, self.keys, self.palette, self.cache = [], {}, [], {}

    def add(self, name, desc):
        key = json.dumps(desc, sort_keys=True)
        if key not in self.keys:
            self.keys[key] = len(self.list)
            self.list.append({"name": name, "from": [], **desc})
        return self.keys[key]

    def entry(self, e):
        if e not in self.palette:
            self.palette.append(e)
        return self.palette.index(e)

    def use(self, m):
        """Returns (number in the file, colour for the vertices or None, multiply by the vertex colour, palette entry or None)."""
        if m.name not in self.cache:
            self.cache[m.name] = self._use(m)
            source = self.list[self.cache[m.name][0]]["from"]
            if m.name not in source:
                source.append(m.name)
        return self.cache[m.name]

    def _use(self, m):
        d = describe(m)
        name = m.name
        if what == "car":
            name = CAR.get(m.name) or ("car_wheel" if m.name in WHEEL else "car_parts")
            if name == "car_glass":
                return self.add(name, {"special": "car_glass"}), None, False, None
            if name == "car_lens":
                return self.add(name, {"special": "car_lens"}), d["tint"] or self.lens(m), False, None
            if name == "car_decals":
                return self.add(name, {"special": "car_decals"}), None, False, None
            if name in ("car_lamps", "car_wheel", "car_parts"):
                tint, vertex, entry = flat(d)
                return self.add(name, {"palette": name}), tint, vertex, self.entry(entry)
            if name == "car_cloth":  # its roughness is 0.92 nearly everywhere
                d["rough"] = {"value": round(flat(d)[2]["rough"], 3)}
                d["metal"] = {"value": 0}
        if d.get("special") == "glass":
            return self.add(name, {"special": "window_glass", "tint": d["tint"]}), None, False, None
        if name in OWN or pictures(d):
            c = d["colour"]
            if c.get("vertex"):
                tint = c.pop("tint", None)
                if "picture" in c and tint is None and "worn" not in c:
                    c["gain"] = 1.04  # vertex colours reach 1.035, but a file holds at most 1
                    tint = [1 / 1.04] * 3
                return self.add(name, d), tint or [1 / 1.04] * 3 if "worn" not in c else [1 / 1.04] * 3, True, None
            return self.add(name, d), None, False, None
        tint, vertex, entry = flat(d)
        return self.add("flat", {"palette": "flat"}), tint, vertex, self.entry(entry)

    @staticmethod
    def lens(m):
        """The tint of a lens is the colour of its transparent node, or what feeds it."""
        for n in m.node_tree.nodes:
            if n.type == "BSDF_TRANSPARENT" and n.inputs[0].is_linked:
                s = before(n.inputs[0])[0]
                for i in s.inputs:
                    if i.type == "RGBA" and not i.is_linked:
                        return constant(i)
        raise ValueError(f"no tint in {m.name}")


# ---------------------------------------------------------------- geometry

def read(collection, name, count, kind=np.float32):
    a = np.empty(len(collection) * count, kind)
    collection.foreach_get(name, a)
    return a.reshape(-1, count) if count > 1 else a


def web(v):
    return np.stack((v[:, 0], v[:, 2], -v[:, 1]), 1)


class File:
    def __init__(self, name):
        self.name, self.nodes, self.materials, self.blob, self.size = name, [], Materials(), [], 0

    def store(self, a):
        a = np.ascontiguousarray(a)
        start, self.size = self.size, self.size + a.nbytes
        self.blob.append(a.tobytes())
        assert self.size % 4 == 0, a.shape
        return start

    def node(self, name, objects, origin=(0, 0, 0), local=False, light=None, instances=None, only=None, grid=12, normal_grid=64, parent=None, turn=None, extras=None):
        """Joins the objects by material into one node. local = keep the origin of the (single) object."""
        parts = {}
        for o in objects:
            me = o.data
            me.calc_loop_triangles()
            corner = read(me.loop_triangles, "loops", 3, np.int32)
            which = read(me.loop_triangles, "material_index", 1, np.int32)
            co, no = read(me.vertices, "co", 3).astype(float), read(me.corner_normals, "vector", 3).astype(float)
            vertex = read(me.loops, "vertex_index", 1, np.int32)
            if not local:
                m = np.array(o.matrix_world, float)
                co, no = co @ m[:3, :3].T + m[:3, 3], no @ m[:3, :3].T
                assert np.linalg.det(m[:3, :3]) > 0.999, o.name
            uv = read(me.uv_layers["UVMap"].uv, "vector", 2).astype(float) if "UVMap" in me.uv_layers else np.zeros((len(vertex), 2))
            col = read(me.color_attributes["Color"].data, "color", 4)[:, :3].astype(float) if "Color" in me.color_attributes else np.ones((len(vertex), 3))
            lm = None
            if light:
                move = np.array(o["light_offset"][:2], float)
                assert o["light_map"] == light, o.name
                lm = read(me.uv_layers["light"].uv, "vector", 2).astype(float) + move
            for i in np.unique(which):
                m = me.materials[i]
                if only and not only(m.name):
                    continue
                number_, tint, times, entry = self.materials.use(m)
                c = corner[which == i].reshape(-1)
                p = {"co": web(co)[vertex[c]] - np.array(origin, float), "no": web(no)[c], "uv": uv[c].copy()}
                if entry is not None:
                    p["uv"][:] = ((entry * 4 + 2), 0.5)  # in pixels of the palette: art.mjs divides by its width
                elif m.name in ("car_frit", "car_sticker"):  # both in one picture: stickers above, the dots of the frit below
                    u, v = p["uv"].T
                    p["uv"] = np.stack((u / 8, (1024 - 640 - 320 + v * 320) / 1024) if m.name == "car_frit" else (u, 0.5 + v / 2), 1)
                p["uv"][:, 1] = 1 - p["uv"][:, 1]
                if tint is not None:
                    p["col"] = np.array(tint, float) * (col[c] if times else np.ones((len(c), 3)))
                if lm is not None:
                    p["lm"] = np.stack((lm[c][:, 0], 1 - lm[c][:, 1]), 1)
                parts.setdefault(number_, []).append(p)
        prims = [self.prim(number_, {k: np.concatenate([p[k] for p in ps]) for k in ps[0]}, grid, normal_grid) for number_, ps in sorted(parts.items())]
        n = {"name": name, "prims": prims, "origin": [float(x) for x in origin], "extras": {**({"light": light} if light else {}), **(extras or {})}}
        names = [o.name for o in objects]
        if len(names) > 1:
            n["extras"]["parts"] = names
        if parent:
            n["parent"] = parent
        if turn:
            n["turn"] = turn
        if instances:
            n["instances"] = instances
        self.nodes.append(n)
        return n

    def prim(self, material, p, grid, normal_grid):
        step = 2.0 ** grid
        exact = p["co"]
        co = (np.round(exact * step) / step).astype(np.float32)
        no = p["no"] / np.maximum(np.linalg.norm(p["no"], axis=1, keepdims=True), 1e-9)
        no = (np.round(no * (32767 // normal_grid)) * normal_grid).astype(np.int16)
        fine = 65536 if np.ptp(p["uv"], axis=0).max() < 2 else 4096  # a repeating picture needs an eighth of a pixel, a single one more
        uv = (np.round(p["uv"] * fine) / fine).astype(np.float32)
        columns = [co.view(np.uint32), np.concatenate((no, np.zeros((len(no), 1), np.int16)), 1).view(np.uint32), uv.view(np.uint32)]
        d = {"material": material, "errors": {"position_mm": number(np.abs(co - exact).max() * 1000)}}
        if "col" in p:
            assert p["col"].max() <= 1.0001, (self.materials.list[material]["name"], p["col"].max())
            col = np.round(np.clip(p["col"], 0, 1) * 65535).astype(np.uint16)
            see = np.full((len(col), 1), 65535, np.uint16)
            if self.materials.list[material]["name"] == "car_lens":  # a simple lens: the stronger its colour, the less one sees behind it
                see = np.round((1 - p["col"].min(1, keepdims=True)) * 0.85 * 65535).astype(np.uint16)
            columns.append(np.concatenate((col, see), 1).view(np.uint32))
        if "lm" in p:
            inside = p["lm"].min() >= 0 and p["lm"].max() <= 1
            lm = np.round(p["lm"] * 65535).astype(np.uint16) if inside else p["lm"].astype(np.float32)
            d["light_bits"] = 16 if inside else 32
            d["errors"]["light_uv"] = float(np.abs(lm / (65535 if inside else 1) - p["lm"]).max())
            columns.append(lm.view(np.uint32))
        rows = np.concatenate(columns, 1)
        _, first, index = np.unique(rows.view(np.dtype((np.void, rows.shape[1] * 4))).ravel(), return_index=True, return_inverse=True)
        tri = index.reshape(-1, 3)
        same = (tri[:, 0] == tri[:, 1]) | (tri[:, 1] == tri[:, 2]) | (tri[:, 0] == tri[:, 2])
        d["triangles"], d["dropped"], d["vertices"] = int((~same).sum()), int(same.sum()), len(first)
        d["index"] = self.store(tri[~same].astype(np.uint32))
        d["position"], d["normal"], d["uv"] = self.store(co[first]), self.store(columns[1][first]), self.store(uv[first])
        if "col" in p:
            d["color"] = self.store(columns[3][first])
        if "lm" in p:
            d["light"] = self.store(columns[-1][first])
        return d

    def write(self):
        with open(os.path.join(out, self.name + ".bin"), "wb") as f:
            f.write(b"".join(self.blob))
        with open(os.path.join(out, self.name + ".json"), "w") as f:
            json.dump({"name": self.name, "nodes": self.nodes, "materials": self.materials.list, "palette": self.materials.palette}, f)
        tris = sum(p["triangles"] * len(n.get("instances", [0])) for n in self.nodes for p in n["prims"])
        print(f"DONE {self.name}: {len(self.nodes)} nodes, {sum(len(n['prims']) for n in self.nodes)} draw calls, {tris} triangles, {len(self.materials.list)} materials, "
              f"{sum(p['vertices'] for n in self.nodes for p in n['prims'])} vertices, {sum(p['dropped'] for n in self.nodes for p in n['prims'])} empty triangles left out")


def turned(o):
    q = o.matrix_world.to_quaternion()
    return [number(q.x), number(q.z), number(-q.y), number(q.w)]


def place(o, base):
    """Position, turn and light offset of one copy, measured from the first one."""
    p = o.matrix_world.translation
    a, b = o["light_offset"], base["light_offset"]
    return {"name": o.name, "move": [float(p.x), float(p.z), float(-p.y)], "turn": turned(o), "light": [a[0] - b[0], b[1] - a[1]]}


def in_collection(name):
    found = []
    todo = [bpy.data.collections[name]]
    while todo:
        c = todo.pop()
        todo += c.children
        found += [o for o in c.objects if o.type == "MESH"]
    return sorted(found, key=lambda o: o.name)


def hall():
    everything = {o.name: o for c in ("ROOM_STATIC", "PROPS_STATIC", "LANE") for o in in_collection(c)}
    room = {o.name for c in ("ROOM_STATIC", "LANE") for o in in_collection(c)} | set(CORE_PROPS)
    launcher = File("launcher")
    done = set()
    objects = [everything[n] for n in LAUNCHER]
    launcher.node("launcher_static", objects, light="props", grid=13)
    sled = everything["launcher_sled"]
    p = sled.matrix_world.translation
    launcher.node("launcher_sled", [sled], origin=(p.x, p.z, -p.y), grid=13)
    done |= {*LAUNCHER, "launcher_sled"}
    launcher.write()
    for name in ("lab_core", "lab_props"):
        f = File(name)
        mine = [o for n, o in sorted(everything.items()) if (n in room) == (name == "lab_core") and n not in done]
        for family in FAMILIES:
            copies = [o for o in mine if o.name.startswith(family)]
            if not copies:
                continue
            first, light = copies[0], copies[0]["light_map"]
            cover = lambda m: m.startswith("lamp_cover")
            f.node(family, [first], local=True, light=light, instances=[place(o, first) for o in copies], only=lambda m: not cover(m))
            if family == "lamp_fitting":
                for kind in sorted({o.data.name for o in copies}):
                    some = [o for o in copies if o.data.name == kind]
                    f.node(kind.replace("fitting", "cover"), [some[0]], local=True, light=light, instances=[place(o, some[0]) for o in some], only=cover)
            done |= {o.name for o in copies}
        for n in SINGLE:
            if n in everything and everything[n] in mine:
                f.node(n, [everything[n]], light=everything[n].get("light_map"), grid=14)
                done.add(n)
        numbers = [o for o in mine if o.name.startswith("lane_number_")]
        if numbers:
            f.node("lane_numbers", numbers, light="floor", grid=14)
            done |= {o.name for o in numbers}
        for light in ("floor", "walls", "props"):
            left = [o for o in mine if o.name not in done and o["light_map"] == light]
            if left:
                f.node(f"{name.removeprefix('lab_')}_{light}", left, light=light)
                done |= {o.name for o in left}
        f.write()
    assert done == set(everything), set(everything) - done


CENTRE = (-2.0, 0.8, 0.0)  # the origin of the physics body, when the nose is at x = 0


def car():
    f = File("car")
    bodies = in_collection("CAR_B_NEW")
    wheels = in_collection("WHEELS")
    for o in wheels:
        if o.data.shape_keys:  # the flat spot of a standing tyre must not turn with the wheel
            assert o.data.shape_keys.key_blocks[0].name == "Basis"
    f.node("car_body", [o for o in bodies if o.name != "car_b_glass"] + [o for o in wheels if o.name.startswith("brake_caliper")], origin=CENTRE, grid=14, normal_grid=8,
           parent="car", only=lambda m: not m.startswith("car_lens"))
    f.node("car_lens", [o for o in bodies if o.name in ("car_b_lamps", "car_b_fittings")], origin=CENTRE, grid=14, normal_grid=8, parent="car", only=lambda m: m.startswith("car_lens"))
    f.node("car_glass", [bpy.data.objects["car_b_glass"]], origin=CENTRE, grid=14, normal_grid=8, parent="car")
    for name in ("front_left", "front_right", "rear_left", "rear_right"):
        tail = "" if name == "front_right" else "_" + name
        pair = [bpy.data.objects["tyre" + tail], bpy.data.objects["wheel_rim" + tail]]
        p = pair[0].matrix_world.translation
        n = f.node("wheel_" + name, pair, origin=(p.x, p.z, -p.y), grid=14, normal_grid=8, parent="car")
        n["radius"] = max(float(np.hypot(v.co.x, v.co.z)) for v in pair[0].data.vertices)
    f.write()


def light(folder, quality):
    """The light maps as 16 bit HDR pictures with the DWAB compression. The numbers stay as they are."""
    import OpenImageIO as oiio
    os.makedirs(folder, exist_ok=True)
    weights = np.array((0.2126, 0.7152, 0.0722), np.float32)
    report = {}
    for name in ("floor", "walls", "props"):
        a = oiio.ImageBuf(f"art/lightmaps/mission_2/{name}.exr").get_pixels(oiio.FLOAT)[:, :, :3]
        spec = oiio.ImageSpec(a.shape[1], a.shape[0], 3, "half")
        spec.attribute("compression", f"dwab:{quality}")
        path = f"{folder}/{name}.exr"
        w = oiio.ImageOutput.create(path)
        assert w.open(path, spec) and w.write_image(a.astype(np.float32)), w.geterror()
        w.close()
        b = oiio.ImageBuf(path).get_pixels(oiio.FLOAT)[:, :, :3]
        before_, after = a @ weights, b @ weights
        e = np.abs(after - before_) / np.maximum(before_, 1e-3)
        report[name] = {"size": [a.shape[1], a.shape[0]], "brightest": number(a.max()), "average_change": float(after.mean() / before_.mean() - 1),
                        "error": {"half": float(np.median(e)), "95%": float(np.percentile(e, 95)), "99.9%": float(np.percentile(e, 99.9))}}
    with open(os.path.join(out, "light.json"), "w") as f:
        json.dump(report, f)
    print("DONE light")


{"hall": hall, "car": car, "light": lambda: light(rest[0], rest[1])}[what]()
