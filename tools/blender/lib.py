"""Shared helpers for authoring lightweight, articulated GLB models with Blender's Python API.

Conventions
-----------
* Blender is Z-up, glTF is Y-up. `axis_to_gltf` converts joint axes to glTF space.
* Every movable part is an object whose ORIGIN sits on its joint (hinge line, axle, slide origin).
* `extras.component` on a node is the contract the web viewer reads. See docs/COMPONENT_SPEC.md.
"""
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

RAW = os.path.join(os.path.dirname(__file__), "..", "..", "build", "raw")
TEX = os.path.join(os.path.dirname(__file__), "..", "..", "build", "tex")


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()


# --------------------------------------------------------------------- materials
_mats = {}


def srgb(hexcode):
    h = hexcode.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


def mat(name, color="#808080", rough=0.5, metal=0.0, emit=None, emit_strength=1.0, alpha=1.0,
        coat=0.0, coat_rough=0.03, transmission=0.0, tex=None, tint=True, editable=False, label=None, double=False):
    """Create (or fetch) a PBR material. `tex` = dict(color=, normal=, rough=) of image paths."""
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*srgb(color), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if coat:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = coat_rough
    if transmission:
        b.inputs["Transmission Weight"].default_value = transmission
    if emit:
        b.inputs["Emission Color"].default_value = (*srgb(emit), 1)
        b.inputs["Emission Strength"].default_value = emit_strength
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    m.use_backface_culling = not double
    if tex:
        def img(path, data):
            n = nt.nodes.new("ShaderNodeTexImage")
            n.image = bpy.data.images.load(path, check_existing=True)
            if data:
                n.image.colorspace_settings.name = "Non-Color"
            return n
        if "color" in tex:
            nt.links.new(img(tex["color"], False).outputs[0], b.inputs["Base Color"])
        if "normal" in tex:
            nm = nt.nodes.new("ShaderNodeNormalMap")
            nm.inputs["Strength"].default_value = tex.get("strength", 1.0)
            nt.links.new(img(tex["normal"], True).outputs[0], nm.inputs["Color"])
            nt.links.new(nm.outputs[0], b.inputs["Normal"])
    if editable:
        m["editable"] = True
        m["label"] = label or name
    _mats[name] = m
    return m


# --------------------------------------------------------------------- objects
def link(obj, parent=None):
    bpy.context.scene.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def empty(name, loc=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, None)
    o.location = loc
    return link(o, parent)


def from_bmesh(name, bm, material=None, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, smooth=True, angle=35):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if material:
        for x in (material if isinstance(material, (list, tuple)) else [material]):
            me.materials.append(x)
    o = bpy.data.objects.new(name, me)
    o.location = loc
    o.rotation_euler = rot
    link(o, parent)
    if smooth:
        shade(o, angle)
    return o


def shade(o, angle=35):
    me = o.data
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    bm = bmesh.new()
    bm.from_mesh(me)
    lim = math.radians(angle)
    for e in bm.edges:
        e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0) > lim)
    bm.to_mesh(me)
    bm.free()


def bevel_bm(bm, w, seg=2, angle=30):
    if w <= 0:
        return
    es = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(angle)]
    bmesh.ops.bevel(bm, geom=es, offset=w, segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)


def box(name, size, material, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, bevel=0.0, seg=2, uv=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bevel_bm(bm, min(bevel, min(size) * 0.45), seg)
    o = from_bmesh(name, bm, material, loc, rot, parent, smooth=bevel > 0, angle=50)
    if uv:
        box_uv(o, uv)
    if bevel > 0:
        weighted(o)
    return o


def weighted(o):
    """Face-weighted normals: flat faces stay flat and only bevels shade. The cheap 'premium' look."""
    m = o.modifiers.new("wn", "WEIGHTED_NORMAL")
    m.keep_sharp = True
    apply_mods(o)


def cyl(name, r, h, material, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, seg=48, bevel=0.0, r2=None, axis="Z", bseg=2):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bevel_bm(bm, bevel, bseg, 50)
    if axis == "X":
        bmesh.ops.rotate(bm, matrix=Matrix.Rotation(math.pi / 2, 3, "Y"), verts=bm.verts)
    elif axis == "Y":
        bmesh.ops.rotate(bm, matrix=Matrix.Rotation(-math.pi / 2, 3, "X"), verts=bm.verts)
    return from_bmesh(name, bm, material, loc, rot, parent, angle=45)


def lathe(name, profile, material, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, seg=64, axis="Z", angle=35):
    """Revolve [(radius, height), ...] about the axis."""
    bm = bmesh.new()
    rings = []
    for r, h in profile:
        if r < 1e-6:
            rings.append([bm.verts.new((0, 0, h))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), h)) for i in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            q = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            q = list(dict.fromkeys(q))
            if len(q) >= 3:
                bm.faces.new(q)
    if axis == "X":
        bmesh.ops.rotate(bm, matrix=Matrix.Rotation(math.pi / 2, 3, "Y"), verts=bm.verts)
    elif axis == "Y":
        bmesh.ops.rotate(bm, matrix=Matrix.Rotation(-math.pi / 2, 3, "X"), verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bmesh(name, bm, material, loc, rot, parent, angle=angle)


def prism(name, pts, depth, material=None, plane="XZ", loc=(0, 0, 0), rot=(0, 0, 0), parent=None, bevel=0.0, seg=2, uv=None, smooth=True, holes=()):
    """Extrude a 2D polygon, centred on the plane. plane XZ extrudes along Y, XY along Z, YZ along X."""
    bm = bmesh.new()
    def P(u, v, w):
        return {"XZ": (u, w, v), "XY": (u, v, w), "YZ": (w, u, v)}[plane]
    if holes:
        edges = []
        for loop in (pts, *holes):
            vs = [bm.verts.new(P(u, v, -depth / 2)) for u, v in loop]
            edges += [bm.edges.new((vs[i], vs[(i + 1) % len(vs)])) for i in range(len(vs))]
        bmesh.ops.triangle_fill(bm, use_beauty=True, edges=edges)
    else:
        bm.faces.new([bm.verts.new(P(u, v, -depth / 2)) for u, v in pts])
    ret = bmesh.ops.extrude_face_region(bm, geom=list(bm.faces))
    vs = [g for g in ret["geom"] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=Vector(P(0, 0, depth)), verts=vs)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bevel_bm(bm, bevel, seg, 40)
    o = from_bmesh(name, bm, material, loc, rot, parent, smooth=smooth, angle=40)
    if uv:
        box_uv(o, uv)
    if bevel:
        weighted(o)
    return o


def tube(name, pts, r, material, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, seg=12, closed=False, sub=6):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = max(1, seg // 4)
    cu.resolution_u = sub
    cu.use_fill_caps = True
    sp = cu.splines.new("NURBS" if sub > 1 else "POLY")
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        p.co = (*q, 1)
    if sub > 1:
        sp.order_u = 3
        sp.use_endpoint_u = not closed
    sp.use_cyclic_u = closed
    tmp = bpy.data.objects.new(name, cu)
    link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp)
    me.materials.clear()
    me.materials.append(material)
    me.polygons.foreach_set("material_index", [0] * len(me.polygons))
    o = bpy.data.objects.new(name, me)
    o.location = loc
    o.rotation_euler = rot
    link(o, parent)
    shade(o, 50)
    return o


def box_uv(o, scale):
    """World-scale box projection. `scale` = metres per texture tile, optionally with 'grain' axis swap."""
    grain = None
    if isinstance(scale, tuple):
        scale, grain = scale
    me = o.data
    uv = me.uv_layers.new(name="UVMap") if not me.uv_layers else me.uv_layers[0]
    for p in me.polygons:
        n = p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            u, v = [(c.y, c.z), (c.x, c.z), (c.x, c.y)][ax]
            if grain is not None:
                g = c[grain]
                rest = [c[i] for i in range(3) if i != grain and i != ax]
                u, v = (rest[0] if rest else 0), g
                if ax == grain:
                    u, v = rest[0], [c[i] for i in range(3) if i != grain][1]
            uv.data[li].uv = (u / scale, v / scale)
    return o


def apply_mods(o):
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    o.modifiers.clear()
    old = o.data
    o.data = me
    me.name = old.name
    return o


def boolean(o, cutter, op="DIFFERENCE", solver="MANIFOLD", drop=False):
    m = o.modifiers.new("b", "BOOLEAN")
    m.operation = op
    m.object = cutter
    m.solver = solver
    apply_mods(o)
    if drop:
        bpy.data.objects.remove(cutter)
    return o


def clone(o, name, parent=None):
    c = o.copy()
    c.data = o.data.copy()
    c.name = name
    c.data.name = name
    bpy.context.scene.collection.objects.link(c)
    if parent is not None:
        c.parent = parent
    return c


def instance(o, name, loc, rot=(0, 0, 0), parent=None, scale=(1, 1, 1)):
    """Share mesh data: glTF exports one mesh used by many nodes."""
    c = bpy.data.objects.new(name, o.data)
    c.location, c.rotation_euler, c.scale = loc, rot, scale
    return link(c, parent)


def join(objs, name, parent=None):
    """Bake transforms to world space and merge. One draw call per material."""
    bpy.context.view_layer.update()
    bm = bmesh.new()
    mats = []
    for o in objs:
        me = o.data.copy()
        me.transform(o.matrix_world)
        if o.matrix_world.determinant() < 0:
            me.flip_normals()
        remap = []
        for m in o.data.materials:
            if m not in mats:
                mats.append(m)
            remap.append(mats.index(m))
        if remap:
            idx = [remap[p.material_index] for p in me.polygons]
            me.polygons.foreach_set("material_index", idx)
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    for o in objs:
        bpy.data.objects.remove(o)
    r = bpy.data.objects.new(name, me)
    link(r)
    r.parent = parent          # geometry was authored in the parent's local space
    return r


def reparent(o, parent):
    bpy.context.view_layer.update()
    w = o.matrix_world.copy()
    o.parent = parent
    o.matrix_parent_inverse = Matrix.Identity(4)
    o.matrix_basis = parent.matrix_world.inverted() @ w


def set_origin(o, p):
    p = Vector(p)
    o.data.transform(Matrix.Translation(-p))
    o.location = o.location + p


# --------------------------------------------------------------------- component contract
def axis_to_gltf(a):
    x, y, z = a
    return [round(x, 5), round(z, 5), round(-y, 5)]


def comp(o, kind, label, joint=None, axis=None, lo=None, hi=None, tags=(), group=None, **extra):
    """Attach interaction metadata. Angles in degrees, distances in metres. axis given in Blender space."""
    c = {"kind": kind, "label": label}
    if tags:
        c["tags"] = list(tags)
    if group:
        c["group"] = group
    if joint:
        c["joint"] = {"type": joint, "axis": axis_to_gltf(axis)}
        if lo is not None:
            c["joint"]["min"] = lo
        if hi is not None:
            c["joint"]["max"] = hi
    c.update(extra)
    o["component"] = c
    return o


def light(o, kind, label, color="#ffffff", emissive=6.0, lamp=None, tags=(), group=None, **extra):
    """Switchable emitter. `lamp` optionally adds a real light: dict(type, intensity, distance, angle, dir)."""
    c = {"kind": kind, "label": label, "light": {"color": color, "emissive": emissive}}
    if lamp:
        l = dict(lamp)
        for k in ("dir", "offset"):
            if k in l:
                l[k] = axis_to_gltf(l[k])
        c["light"]["lamp"] = l
    if tags:
        c["tags"] = list(tags)
    if group:
        c["group"] = group
    c.update(extra)
    o["component"] = c
    return o


def export(name, model_meta):
    bpy.context.scene["model"] = model_meta
    os.makedirs(RAW, exist_ok=True)
    path = os.path.join(RAW, name + ".glb")
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_extras=True, export_apply=False,
                              export_yup=True, export_cameras=False, export_lights=False,
                              export_animations=bool(bpy.data.actions), export_animation_mode="NLA_TRACKS" if any(o.animation_data and o.animation_data.nla_tracks for o in bpy.data.objects) else "ACTIONS",
                              export_tangents=False)
    tris = 0
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.data.calc_loop_triangles()
            tris += len(o.data.loop_triangles)
    print(f"[{name}] {len(bpy.data.objects)} nodes, {tris} tris, {os.path.getsize(path) / 1024:.0f} KB raw")


def preview(path, cam=(6, -7, 3), target=(0, 0, 0.6), lens=50, res=(960, 540), samples=12, world=0.9):
    """Quick Cycles still used only to check the modelling."""
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 5
    s.render.resolution_x, s.render.resolution_y = res
    c = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    c.data.lens = lens
    c.location = cam
    c.rotation_euler = (Vector(target) - Vector(cam)).to_track_quat("-Z", "Y").to_euler()
    link(c)
    s.camera = c
    objs = [c]
    for loc, size, e in (((2, -4, 7), 5, 500), ((-5, 5, 5), 4, 260), ((6, 3, 3), 3, 160)):
        l = bpy.data.lights.new("a", "AREA")
        l.size, l.energy = size, e
        a = bpy.data.objects.new("a", l)
        a.location = loc
        a.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        link(a)
        objs.append(a)
    w = s.world or bpy.data.worlds.new("w")
    s.world = w
    w.color = (world * .55,) * 3
    try:
        w.use_nodes = True
        w.node_tree.nodes["Background"].inputs[0].default_value = (.55, .57, .6, 1)
        w.node_tree.nodes["Background"].inputs[1].default_value = world
    except Exception:
        pass
    s.render.filepath = path
    s.view_settings.view_transform = "AgX"
    bpy.ops.render.render(write_still=True)
    for o in objs:
        bpy.data.objects.remove(o)


# --------------------------------------------------------------------- procedural textures
def _save(name, arr):
    from PIL import Image
    os.makedirs(TEX, exist_ok=True)
    p = os.path.abspath(os.path.join(TEX, name + ".png"))
    Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8)).save(p)
    return p


def noise(size, freq, seed=0, octaves=4, aspect=(1, 1)):
    """Tileable fractal value noise built from wrapped bicubic-ish upsampling."""
    rng = np.random.default_rng(seed)
    out = np.zeros((size, size), np.float32)
    amp = 1.0
    tot = 0
    for k in range(octaves):
        fy, fx = max(1, int(freq * aspect[0] * 2 ** k)), max(1, int(freq * aspect[1] * 2 ** k))
        g = rng.random((fy, fx)).astype(np.float32)
        y = np.arange(size) * fy / size
        x = np.arange(size) * fx / size
        y0, x0 = np.floor(y).astype(int), np.floor(x).astype(int)
        ty, tx = y - y0, x - x0
        ty, tx = ty * ty * (3 - 2 * ty), tx * tx * (3 - 2 * tx)
        a = g[y0 % fy][:, x0 % fx]
        b = g[y0 % fy][:, (x0 + 1) % fx]
        c = g[(y0 + 1) % fy][:, x0 % fx]
        d = g[(y0 + 1) % fy][:, (x0 + 1) % fx]
        out += amp * ((a * (1 - tx) + b * tx) * (1 - ty)[:, None] + (c * (1 - tx) + d * tx) * ty[:, None])
        tot += amp
        amp *= 0.5
    return out / tot


def normal_from_height(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.dstack([-dx, dy, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * 0.5 + 0.5


def mix(a, b, t):
    a, b = np.array(a, np.float32), np.array(b, np.float32)
    return a + (b - a) * t[..., None]


def hexf(h):
    h = h.lstrip("#")
    return [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]


def tex_wood(name, light, dark, size=512, seed=1, rings=9):
    """Straight-grained veneer. Grain runs along V."""
    warp = noise(size, 2, seed, 3, (1, 2)) * 1.6
    u = np.arange(size)[None, :] / size
    r = 0.5 + 0.5 * np.sin(2 * np.pi * (u * rings + warp))
    fine = noise(size, 4, seed + 1, 3, (1, 40))
    pores = np.clip((noise(size, 6, seed + 2, 2, (1, 28)) - 0.62) * 6, 0, 1)
    t = np.clip(r * 0.45 + fine * 0.55, 0, 1)
    c = mix(hexf(light), hexf(dark), t) * (1 - 0.22 * pores[..., None])
    return dict(color=_save(name + "_c", c), normal=_save(name + "_n", normal_from_height(1 - pores * .6 + fine * .3, 1.0)), strength=0.5)


def tex_weave(name, color, size=256, n=32):
    y, x = np.mgrid[0:size, 0:size] / size * n * np.pi
    h = np.maximum(np.abs(np.sin(x)) * (np.sin(y) > 0), np.abs(np.sin(y)) * (np.sin(x) > 0))
    j = noise(size, 16, 3, 2)
    c = np.array(hexf(color))[None, None] * (0.72 + 0.28 * h + 0.18 * (j - .5))[..., None]
    return dict(color=_save(name + "_c", c), normal=_save(name + "_n", normal_from_height(h, 1.2)), strength=0.8)


def tex_planks(name, light, dark, size=512, planks=6, seed=5):
    """Horizontal cladding / floor boards. Boards run along U."""
    h = np.ones((size, size), np.float32)
    c = np.zeros((size, size, 3), np.float32)
    rng = np.random.default_rng(seed)
    g = noise(size, 5, seed, 4, (24, 1))
    pw = size // planks
    for i in range(planks):
        t = np.clip(np.roll(g, int(rng.integers(size)), 1)[i * pw:(i + 1) * pw] * .8 + rng.random() * .35 - .05, 0, 1)
        c[i * pw:(i + 1) * pw] = mix(hexf(light), hexf(dark), t)
        h[i * pw:i * pw + 4] = 0
        c[i * pw:i * pw + 3] *= 0.35
    c[planks * pw:] = c[:size - planks * pw]
    return dict(color=_save(name + "_c", c), normal=_save(name + "_n", normal_from_height(h + g * .15, 1.4)), strength=0.7)


def tex_plaster(name, color, size=256, seed=9, amt=.05):
    n = noise(size, 6, seed, 5)
    c = np.array(hexf(color))[None, None] + ((n - .5) * amt)[..., None]
    return dict(color=_save(name + "_c", c), normal=_save(name + "_n", normal_from_height(noise(size, 24, seed + 1, 3), 1.2)), strength=0.35)
