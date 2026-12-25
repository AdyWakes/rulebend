"""Small modelling kit for art/source/lab.blend. Everything is in metres, with z up.

A Build collects parts and turns them into ONE object. Building an object again replaces its mesh, and
nothing else in the file.
"""
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

TOOLS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.dirname(TOOLS)
TEXTURES = os.path.join(ART, "textures")


def linear(hex_colour):
    values = [int(hex_colour.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in values)


def flat(name, colour, rough=0.5, metal=0.0, emit=0.0, coat=0.0):
    """A material without textures."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes.clear()
    out = m.node_tree.nodes.new("ShaderNodeOutputMaterial")
    b = m.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
    m.node_tree.links.new(b.outputs[0], out.inputs[0])
    c = linear(colour) if isinstance(colour, str) else colour
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.06
    if emit:
        b.inputs["Emission Color"].default_value = (*c, 1)
        b.inputs["Emission Strength"].default_value = emit
    m.diffuse_color = (*c, 1)
    return m


def frame(a, b):
    """A matrix at a, with z towards b."""
    a, b = Vector(a), Vector(b)
    return Matrix.Translation(a) @ (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4()


class Build:
    def __init__(self, name, collection, seed=1):
        self.name, self.collection = name, collection
        self.verts, self.faces, self.face_mats, self.uvs, self.cols = [], [], [], [], []
        self.mats = []
        self.random = random.Random(seed)
        self.open_parts = 0

    # -- adding parts ---------------------------------------------------------------------------
    def add(self, bm, mat, matrix=None, uv=None, tint=None, closed=True):
        """Takes over a bmesh. uv(co, normal) gives texture coordinates, otherwise 1 m is 1 tile."""
        if closed:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            if bm.calc_volume(signed=True) < 0:
                bmesh.ops.reverse_faces(bm, faces=bm.faces)
        if any(not e.is_manifold for e in bm.edges):
            self.open_parts += 1
        if isinstance(mat, (list, tuple)):  # faces already have an index into this list
            index = [self._slot(m) for m in mat]
        else:
            index = None
            slot = self._slot(mat)
        base = len(self.verts)
        bm.normal_update()
        shift = (self.random.random() * 7, self.random.random() * 7)
        light = 1 + self.random.uniform(-0.035, 0.035)
        matrix = matrix or Matrix()
        bm.verts.index_update()
        world = [matrix @ v.co for v in bm.verts]
        self.verts += [tuple(w) for w in world]
        for f in bm.faces:
            self.faces.append([base + v.index for v in f.verts])
            self.face_mats.append(index[f.material_index] if index else slot)
            n = f.normal
            axis = max(range(3), key=lambda i: abs(n[i]))
            for v in f.verts:
                if uv:
                    self.uvs.append(uv(v.co, n))
                else:
                    c = v.co
                    u = (c.y, c.z) if axis == 0 else (c.x, c.z) if axis == 1 else (c.x, c.y)
                    self.uvs.append((u[0] + shift[0], u[1] + shift[1]))
                t = tint(world[v.index]) if callable(tint) else (tint if tint is not None else 1)
                t = t if isinstance(t, (tuple, list)) else (t, t, t)
                self.cols.append((t[0] * light, t[1] * light, t[2] * light, 1))
        bm.free()

    def _slot(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def box(self, centre, size, mat, bevel=0.0, seg=2, rot=(0, 0, 0), matrix=None, **more):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        if bevel:
            bevel = min(bevel, min(size) * 0.49)
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=seg, profile=0.5, affect="EDGES")
        m = Matrix.Translation(centre) @ Euler(rot).to_matrix().to_4x4()
        self.add(bm, mat, (matrix @ m) if matrix else m, **more)

    def span(self, x, y, z, mat, **more):
        """A box from its limits."""
        self.box([(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2], [x[1] - x[0], y[1] - y[0], z[1] - z[0]], mat, **more)

    def cyl(self, a, b, r, mat, n=24, r2=None, bevel=0.0, seg=2, matrix=None, **more):
        """A closed cylinder or cone from a to b."""
        a, b = Vector(a), Vector(b)
        length = (b - a).length
        r2 = r if r2 is None else r2
        profile = [(0, 0)]
        if bevel:
            for i in range(seg + 1):
                t = i / seg * math.pi / 2
                profile.append((r - bevel + bevel * math.sin(t), bevel - bevel * math.cos(t)))
            for i in range(seg + 1):
                t = i / seg * math.pi / 2
                profile.append((r2 - bevel + bevel * math.cos(t), length - bevel + bevel * math.sin(t)))
        else:
            profile += [(r, 0), (r2, length)]
        profile.append((0, length))
        m = frame(a, b)
        self.lathe(profile, mat, n=n, matrix=(matrix @ m) if matrix else m, **more)

    def lathe(self, profile, mat, n=32, matrix=None, closed=True, mats=None, **more):
        """Turns (radius, z) around the z axis. mats: one index into the list `mat` per step."""
        bm = bmesh.new()
        rings = []
        for r, z in profile:
            if r < 1e-6:
                rings.append([bm.verts.new((0, 0, z))])
            else:
                rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z)) for i in range(n)])
        for k, (p, q) in enumerate(zip(rings, rings[1:])):
            for i in range(n):
                j = (i + 1) % n
                if len(p) == 1 and len(q) == 1:
                    break
                if len(p) == 1:
                    f = bm.faces.new((p[0], q[j], q[i]))
                elif len(q) == 1:
                    f = bm.faces.new((p[i], p[j], q[0]))
                else:
                    f = bm.faces.new((p[i], p[j], q[j], q[i]))
                if mats:
                    f.material_index = mats[k]
        bm.normal_update()
        self.add(bm, mat, matrix, closed=closed, **more)

    def tube(self, points, r, mat, n=8, matrix=None, smooth=0, **more):
        """A round bar or cable through the points. smooth: how often corners are rounded."""
        pts = [Vector(p) for p in points]
        for _ in range(smooth):
            new = [pts[0]]
            for a, b in zip(pts, pts[1:]):
                new += [a.lerp(b, 0.25), a.lerp(b, 0.75)]
            pts = new + [pts[-1]]
        bm = bmesh.new()
        rings, up = [], None
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            if up is None:
                up = d.orthogonal().normalized()
            up = (up - d * up.dot(d)).normalized()
            side = d.cross(up)
            rings.append([bm.verts.new(p + r * (math.cos(2 * math.pi * k / n) * up + math.sin(2 * math.pi * k / n) * side)) for k in range(n)])
        for a, b in zip(rings, rings[1:]):
            for k in range(n):
                bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
        self.add(bm, mat, matrix, **more)

    def prism(self, outline, depth, mat, matrix=None, bevel=0.0, seg=2, holes=(), ends=True, **more):
        """An outline in x and y, pushed along z from 0 to depth. ends: False if other parts hide both ends."""
        bm = bmesh.new()
        n = len(outline)
        low = [bm.verts.new((x, y, 0)) for x, y in outline]
        high = [bm.verts.new((x, y, depth)) for x, y in outline]
        if ends:
            bm.faces.new(low[::-1])
            bm.faces.new(high)
        for i in range(n):
            bm.faces.new((low[i], low[(i + 1) % n], high[(i + 1) % n], high[i]))
        if not ends:
            more.setdefault("closed", False)
        if bevel:
            bm.normal_update()
            edges = [e for e in bm.edges if e.calc_face_angle(0) > 0.6]
            bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        self.add(bm, mat, matrix, **more)

    def sheet(self, corners, mat, uv=None, **more):
        """One open face, for glass, screens and decals. uv: one pair per corner."""
        bm = bmesh.new()
        vs = [bm.verts.new(c) for c in corners]
        bm.faces.new(vs)
        bm.normal_update()
        table = {tuple(round(k, 6) for k in Vector(c)): u for c, u in zip(corners, uv)} if uv else None
        look = (lambda co, n: table[tuple(round(k, 6) for k in co)]) if table else None
        self.add(bm, mat, closed=False, uv=look, **more)

    def slat(self, x, y, z, mat, along="y", bottom=True):
        """A bar from its limits, without the ends that sit in other parts. bottom: False if nobody can see it from below."""
        bm = bmesh.new()
        (a, c), (e, f) = (x, y) if along == "y" else (y, x)
        ring = [(a, z[0]), (a, z[1]), (c, z[1]), (c, z[0])]
        put = lambda k, w: bm.verts.new((ring[k][0], w, ring[k][1]) if along == "y" else (w, ring[k][0], ring[k][1]))
        rows = [[put(k, w) for k in range(4)] for w in (e, f)]
        for k in range(4 if bottom else 3):
            q = (rows[0][k], rows[0][(k + 1) % 4], rows[1][(k + 1) % 4], rows[1][k])
            bm.faces.new(q if along == "y" else q[::-1])
        self.add(bm, mat, closed=False)

    def far_bolt(self, at, normal, r, mat, head=None):
        """The outside of `bolt`, for bolts that are never seen from nearby: no hidden faces, six corners."""
        m = frame(at, Vector(at) + Vector(normal)) @ Matrix.Rotation(self.random.random() * 6, 4, "Z")
        t, h = r * 0.22, head or r * 0.8
        self.lathe([(r * 1.55, 0), (r * 1.55, t), (r * 0.9, t)], mat, n=6, matrix=m, closed=False)
        self.lathe([(r, t), (r * 0.95, t + h), (0, t + h)], mat, n=6, matrix=m, closed=False)

    def bolt(self, at, normal, r, mat, washer=True, head=None):
        """A hexagon head on a washer, turned at random as a real one."""
        m = frame(at, Vector(at) + Vector(normal)) @ Matrix.Rotation(self.random.random() * 6, 4, "Z")
        t = 0
        if washer:
            t = r * 0.22
            self.lathe([(0, 0), (r * 1.55, 0), (r * 1.55, t), (0, t)], mat, n=12, matrix=m)
        h = head or r * 0.8
        self.lathe([(0, t), (r, t), (r, t + h * 0.85), (r * 0.86, t + h), (0, t + h)], mat, n=6, matrix=m)

    # -- finishing ------------------------------------------------------------------------------
    def done(self, origin=(0, 0, 0), angle=50, weighted=True, bevel_normals=True):
        origin = Vector(origin)
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([tuple(Vector(v) - origin) for v in self.verts], [], self.faces)
        for m in self.mats:
            mesh.materials.append(m)
        mesh.polygons.foreach_set("material_index", self.face_mats)
        layer = mesh.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", np.array(self.uvs, dtype=np.float32).ravel())
        colour = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
        colour.data.foreach_set("color", np.array(self.cols, dtype=np.float32).ravel())
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mesh.set_sharp_from_angle(angle=math.radians(angle))
        mesh.update()
        return place(self.name, self.collection, mesh, origin, weighted)


def place(name, collection, mesh, origin=(0, 0, 0), weighted=False):
    """Puts a mesh into the object with this name, or into a new one."""
    obj = bpy.data.objects.get(name)
    if obj is None:
        obj = bpy.data.objects.new(name, mesh)
        bpy.data.collections[collection].objects.link(obj)
    else:
        old, obj.data = obj.data, mesh
        if old.users == 0:
            bpy.data.meshes.remove(old)
    obj.location = origin
    if weighted:
        mod = obj.modifiers.new("weighted", "WEIGHTED_NORMAL")
        mod.keep_sharp = True
        done = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        obj.modifiers.remove(mod)
        old, obj.data = obj.data, done
        bpy.data.meshes.remove(old)
    obj.data.name = name
    return obj


def copy(name, collection, source, location, rotation=(0, 0, 0)):
    """A copy that shares the mesh of its source."""
    obj = bpy.data.objects.get(name)
    if obj is None:
        obj = bpy.data.objects.new(name, source.data)
        bpy.data.collections[collection].objects.link(obj)
    obj.data = source.data
    obj.location, obj.rotation_euler = location, rotation
    return obj


def remove(*names):
    """Only for blockout objects that their finished version replaces."""
    for name in names:
        assert name.startswith("block_"), name
        for obj in [o for o in bpy.data.objects if o.name == name or o.name.startswith((name + ".", name + "_"))]:
            data = obj.data
            bpy.data.objects.remove(obj)
            if data and data.users == 0:
                {bpy.types.Mesh: bpy.data.meshes}.get(type(data), bpy.data.lights if isinstance(data, bpy.types.Light) else bpy.data.curves).remove(data)


def camera(name, location, aim, lens=35):
    obj = bpy.data.objects.get(name)
    if obj is None:
        obj = bpy.data.objects.new(name, bpy.data.cameras.new(name))
        bpy.data.collections["CAMERAS"].objects.link(obj)
    obj.data.lens = lens
    obj.data.clip_start, obj.data.clip_end = 0.02, 300
    obj.location = location
    obj.rotation_euler = (Vector(aim) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    return obj


def check(prefixes=("",)):
    """Counts, and looks for the usual faults."""
    report, total = {}, 0
    for obj in bpy.data.objects:
        if obj.type != "MESH" or obj.users_collection[0].name == "REF" or not obj.name.startswith(tuple(prefixes)):
            continue
        me = obj.data
        me.calc_loop_triangles()
        tris = len(me.loop_triangles)
        total += tris
        faults = []
        if any(abs(s - 1) > 1e-6 for s in obj.scale):
            faults.append("scale")
        used = np.zeros(len(me.vertices), bool)
        loops = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get("vertex_index", loops)
        used[loops] = True
        if not used.all():
            faults.append(f"{(~used).sum()} loose vertices")
        centres = np.empty(len(me.polygons) * 3, np.float32)
        me.polygons.foreach_get("center", centres)
        areas = np.empty(len(me.polygons), np.float32)
        me.polygons.foreach_get("area", areas)
        rows = np.round(centres.reshape(-1, 3)[areas > 1e-6], 5)
        twice = len(rows) - len(np.unique(rows, axis=0))
        if twice:
            faults.append(f"{twice} faces at the same place")
        report[obj.name] = [tris, len(me.materials), faults]
    return {"triangles": total, "objects": report}


def save():
    path = bpy.data.filepath
    assert path.replace("\\", "/").endswith("art/source/lab.blend"), path
    bpy.ops.wm.save_mainfile(compress=True)
    return not bpy.data.is_dirty


def image(name, colour=False):
    path = os.path.join(TEXTURES, name + ".png")
    if not os.path.exists(path):
        path = os.path.join(TEXTURES, name + ".jpg")
    img = bpy.data.images.get(name)
    if img is None:
        img = bpy.data.images.load(path)
        img.name = name
    img.filepath = bpy.path.relpath(path)
    img.reload()
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return img


class Nodes:
    """Short words for shader nodes. `tex` returns the colour socket; `split` its three channels."""

    def __init__(self, name):
        self.material = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.tree.nodes.clear()
        self.out = self.new("ShaderNodeOutputMaterial")
        self.bsdf = self.new("ShaderNodeBsdfPrincipled")
        self.link(self.bsdf.outputs[0], self.out.inputs[0])

    def new(self, kind, **settings):
        node = self.tree.nodes.new(kind)
        for key, value in settings.items():
            setattr(node, key, value)
        return node

    def link(self, a, b):
        self.tree.links.new(a, b)

    def put(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.link(value, socket)
        elif isinstance(value, (tuple, list)):
            socket.default_value = (*value, 1) if len(value) == 3 and len(socket.default_value) == 4 else value
        else:
            socket.default_value = (value,) * len(socket.default_value) if hasattr(socket.default_value, "__len__") else value

    def tex(self, name, scale=(1, 1), offset=(0, 0), turn=0, colour=False, extension="REPEAT", uv="UVMap"):
        """scale: tiles per metre. The offset is in metres."""
        coord = self.new("ShaderNodeUVMap", uv_map=uv)
        m = self.new("ShaderNodeMapping", vector_type="POINT")
        m.inputs["Scale"].default_value = (*scale, 1)
        m.inputs["Location"].default_value = (offset[0] * scale[0], offset[1] * scale[1], 0)
        m.inputs["Rotation"].default_value = (0, 0, turn)
        self.link(coord.outputs[0], m.inputs[0])
        t = self.new("ShaderNodeTexImage", image=image(name, colour), extension=extension)
        self.link(m.outputs[0], t.inputs[0])
        return t.outputs[0]

    def split(self, colour):
        s = self.new("ShaderNodeSeparateColor")
        self.link(colour, s.inputs[0])
        return s.outputs[0], s.outputs[1], s.outputs[2]

    def math(self, operation, a, b=0.0, c=0.0, clamp=False):
        n = self.new("ShaderNodeMath", operation=operation, use_clamp=clamp)
        for socket, value in zip(n.inputs, (a, b, c)):
            self.put(socket, value)
        return n.outputs[0]

    def mix(self, factor, a, b, blend="MIX"):
        n = self.new("ShaderNodeMix", data_type="RGBA", blend_type=blend)
        self.put(n.inputs[0], factor)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return n.outputs[2]

    def times(self, colour, factor):
        n = self.new("ShaderNodeVectorMath", operation="SCALE")
        self.put(n.inputs[0], colour)
        self.put(n.inputs["Scale"], factor)
        return n.outputs[0]

    def normal(self, colour, strength=1.0):
        n = self.new("ShaderNodeNormalMap", uv_map="UVMap")
        n.inputs["Strength"].default_value = strength
        self.link(colour, n.inputs["Color"])
        return n.outputs[0]

    def set(self, **inputs):
        for key, value in inputs.items():
            self.put(self.bsdf.inputs[key.replace("_", " ")], value)
        return self.material


def textured(name, colour, maps, scale=0.5, metal=None, rough=0.0, bump=0.07, normal=None, coat=0.0):
    """colour x map x vertex colour, as glTF does it. rough is added to the map. scale: tiles per metre."""
    n = Nodes(name)
    base = n.tex(maps + "_color", (scale, scale), colour=True)
    if colour is not None:
        c = linear(colour) if isinstance(colour, str) else colour
        base = n.mix(1, base, tuple(min(1, v / 0.85) for v in c), "MULTIPLY")
    paint = n.new("ShaderNodeVertexColor", layer_name="Color")
    base = n.mix(1, base, paint.outputs[0], "MULTIPLY")
    _, r, m = n.split(n.tex(maps + "_orm", (scale, scale)))
    if rough:
        r = n.math("ADD", r, rough, clamp=True)
    up = n.tex(normal, (1, 1)) if normal else n.tex(maps + "_normal", (scale, scale))
    return n.set(Base_Color=base, Roughness=r, Metallic=m if metal is None else metal, Normal=n.normal(up, bump),
                 Coat_Weight=coat, Coat_Roughness=0.06)


# Colours of ART.md, for everything in the hall.
def palette():
    p = {
        "teal": textured("paint_teal", "#1F4650", "coat"),
        "grey": textured("paint_grey", "#8E9497", "coat"),
        "pale": textured("paint_pale", "#B9BDBE", "coat"),
        "dark": textured("paint_dark", "#2B2F32", "coat"),
        "beam": textured("paint_steel", "#5B6166", "coat"),
        "steel": textured("bare_steel", "#A9ABAB", "steel", metal=1.0),
        "zinc": textured("zinc", "#8D9294", "steel", metal=1.0, rough=0.1),
        "yellow": textured("paint_yellow", "#A98436", "coat", rough=0.1),
        "red": textured("paint_red", "#9C2A20", "coat", rough=-0.1),
        "blue": textured("paint_blue", "#4A6C86", "coat"),
        "rubber": textured("rubber_black", "#232323", "rubber"),
        "plastic": textured("plastic_black", "#1C1E1F", "coat", rough=0.08),
        "concrete": flat("grout", "#8A8885", 0.85),
        "white": flat("sign_white", "#DCDCD6", 0.45),
        "ink": flat("sign_ink", "#1F4650", 0.5),
        "hole": flat("shadow_gap", "#0D0E0F", 0.9),
    }
    return p


_fonts = {}


def text_mesh(words, height, extrude=0.0, resolution=3, bold=True):
    """Flat letters as a bmesh, centred, in the xy plane. The font is Inter (OFL), which comes with Blender."""
    if "inter" not in _fonts:
        folder = os.path.join(bpy.utils.system_resource("DATAFILES"), "fonts")
        found = [f for f in os.listdir(folder) if f.lower().startswith("inter")]
        _fonts["inter"] = bpy.data.fonts.load(os.path.join(folder, found[0]), check_existing=True)
    curve = bpy.data.curves.new("text", "FONT")
    curve.font = _fonts["inter"]
    curve.body, curve.size, curve.align_x, curve.align_y = words, height / 0.73, "CENTER", "CENTER"
    curve.extrude, curve.resolution_u = extrude, resolution
    curve.offset = height * 0.02 if bold else 0
    obj = bpy.data.objects.new("text", curve)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bpy.data.objects.remove(obj)
    bpy.data.curves.remove(curve)
    bpy.data.meshes.remove(mesh)
    if not extrude:  # all letters face +z
        for f in bm.faces:
            if f.normal.z < 0:
                f.normal_flip()
    return bm


def around(turns=1.0, along=1.0):
    """uv for round parts: u goes `turns` times around the z axis, v is `along` tiles per metre.

    The normal of the face tells on which side of the seam a corner lies. Inside faces look the other way."""
    def uv(c, n):
        fx, fy = (n.x, n.y) if n.x * c.x + n.y * c.y >= 0 else (-n.x, -n.y)
        a, f = math.atan2(c.y, c.x), math.atan2(fy, fx)
        while a - f > math.pi:
            a -= 2 * math.pi
        while a - f < -math.pi:
            a += 2 * math.pi
        return a / (2 * math.pi) * turns, c.z * along
    return uv


def worn(name, colour, under="#8F908E", dust="#8A8781", rough=0.0, chips=0.6):
    """Paint with chips that show grey steel, and a little dust. Both come from one mask."""
    n = Nodes(name)
    c = tuple(min(1, v / 0.85) for v in linear(colour))
    base = n.mix(1, n.tex("worn_color", (0.5, 0.5), colour=True), c, "MULTIPLY")
    chip, dirt, _ = n.split(n.tex("worn_mask", (0.5, 0.5)))
    base = n.mix(n.math("MULTIPLY", dirt, 0.14), base, linear(dust))
    base = n.mix(n.math("MULTIPLY", chip, chips), base, linear(under))
    paint = n.new("ShaderNodeVertexColor", layer_name="Color")
    base = n.mix(1, base, paint.outputs[0], "MULTIPLY")
    _, r, _ = n.split(n.tex("worn_orm", (0.5, 0.5)))
    if rough:
        r = n.math("ADD", r, rough, clamp=True)
    return n.set(Base_Color=base, Roughness=r, Metallic=0.0, Normal=n.normal(n.tex("worn_normal", (0.5, 0.5)), 0.05))
