"""Electric fastback sedan. One lofted skin is cut into real panels, so every shut line matches."""
import math
import sys
import numpy as np
import bpy
import bmesh
from mathutils import Vector
from lib import *

L, W = 4.72, 1.90
WB_F, WB_R = 1.44, -1.42          # axle stations (+X is forward)
R = 0.345
TRACK = 0.80


def interp(xs, ys, x):
    """Monotone cubic through control points."""
    xs, ys = np.array(xs, float), np.array(ys, float)
    if xs[0] > xs[-1]:
        xs, ys = xs[::-1], ys[::-1]
    h = np.diff(xs)
    d = np.diff(ys) / h
    m = np.zeros_like(ys)
    m[1:-1] = np.where(d[:-1] * d[1:] > 0, 2 * d[:-1] * d[1:] / np.where(d[:-1] + d[1:] == 0, 1, d[:-1] + d[1:]), 0)
    m[0], m[-1] = d[0], d[-1]
    i = np.clip(np.searchsorted(xs, x) - 1, 0, len(h) - 1)
    t = (x - xs[i]) / h[i]
    return ((2 * t**3 - 3 * t**2 + 1) * ys[i] + (t**3 - 2 * t**2 + t) * h[i] * m[i]
            + (-2 * t**3 + 3 * t**2) * ys[i + 1] + (t**3 - t**2) * h[i] * m[i + 1])


# Longitudinal character lines, nose (+) to tail (-)
X = [2.36, 2.30, 2.12, 1.75, 1.30, 0.86, 0.35, -0.25, -0.85, -1.40, -1.90, -2.20, -2.32, -2.36]
TOP = [.60, .665, .735, .82, .885, .955, 1.285, 1.415, 1.375, 1.205, 1.045, .985, .94, .88]
BELT = [.58, .635, .70, .775, .83, .87, .895, .915, .935, .95, .955, .935, .90, .86]
WID = [.60, .74, .855, .925, .945, .945, .94, .94, .945, .955, .93, .865, .80, .72]
ROOFW = [.40, .50, .60, .66, .70, .70, .585, .565, .575, .60, .64, .64, .61, .56]
SILL = [.285, .265, .240, .21, .20, .20, .20, .20, .20, .20, .225, .275, .300, .33]


def section(x, n):
    """Right half section from sill to centreline. Returns (n,2) of (y, z)."""
    top, belt, w, rw, sill = (float(interp(X, a, np.array([x]))[0]) for a in (TOP, BELT, WID, ROOFW, SILL))
    mid = sill + (belt - sill) * .52
    cab = max(0.0, top - belt)
    pts = [(w * .90, sill), (w * .965, sill + .05), (w * .985, sill + (mid - sill) * .55), (w, mid),
           (w * .995, belt - .10), (w * .965, belt - .02),
           (w * .965 - (w * .965 - rw) * .16 - .02, belt + cab * .10 + .012)]
    # blend the cabin profile into the bonnet/boot profile so the cowl has no crease
    hi = [(rw + (w * .93 - rw) * .52, belt + cab * .50), (rw + .035, belt + cab * .86), (rw * .84, top - .022), (rw * .45, top - .004), (0, top)]
    lo = [(rw + (w * .93 - rw) * .5, belt + cab * .42 + .01), (rw + .03, belt + cab * .66 + .008), (rw * .78, top - .012), (rw * .42, top - .003), (0, top)]
    k = min(1, max(0, (cab - .05) / .33))
    k = k * k * (3 - 2 * k)
    pts += [(a[0] * k + b[0] * (1 - k), a[1] * k + b[1] * (1 - k)) for a, b in zip(hi, lo)]
    p = np.array(pts)
    seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    # Catmull-Rom through points, resampled uniformly by arc
    out = []
    P = np.vstack([p[0] * 2 - p[1], p, [-p[-2][0], p[-2][1]]])
    for k in range(len(p) - 1):
        a, b, c, d = P[k], P[k + 1], P[k + 2], P[k + 3]
        for t in np.linspace(0, 1, 9)[:-1]:
            out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
    out.append(p[-1])
    o = np.array(out)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(o, axis=0), axis=1))]
    t = np.linspace(0, s[-1], n)
    return np.c_[np.interp(t, s, o[:, 0]), np.interp(t, s, o[:, 1])]


def skin(name, nx=92, ns=30, thick=.022, inset=0.0):
    """Closed shell: outer surface plus inner offset, manifold so booleans are reliable."""
    u = np.linspace(0, 1, nx)
    xs = L / 2 * np.cos(np.pi * u) * .35 + (L / 2 - L * u) * .65
    bm = bmesh.new()
    rows = []
    for x in xs:
        s = section(x, ns)
        full = [(-y, z) for y, z in s] + [(y, z) for y, z in s[::-1][1:]]
        bow = [x - math.copysign(1, x) * .17 * (abs(x) / (L / 2))**6 * (y / .75)**2 for y, _ in full]
        rows.append([bm.verts.new((b, y, z)) for b, (y, z) in zip(bow, full)])
    for a, b in zip(rows, rows[1:]):
        for i in range(len(a) - 1):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    for r, x in ((rows[0], xs[0]), (rows[-1], xs[-1])):       # bowed nose and tail caps
        m, K = len(r), 14
        lines = []
        for i in range(m // 2):
            p, q = r[i], r[m - 1 - i]
            ln = [p]
            for k in range(1, K):
                c = p.co.lerp(q.co, k / K)
                c.x = x - math.copysign(1, x) * .17 * (abs(x) / (L / 2))**6 * (c.y / .75)**2
                ln.append(bm.verts.new(c))
            lines.append(ln + [q])
        for la, lb in zip(lines, lines[1:]):
            for k in range(K):
                bm.faces.new((la[k], la[k + 1], lb[k + 1], lb[k]))
        top = r[m // 2]
        for k in range(K):
            bm.faces.new((lines[-1][k], lines[-1][k + 1], top))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = from_bmesh(name, bm, None, smooth=False)
    o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
    return o


def solid(o, t=.022):
    m = o.modifiers.new("s", "SOLIDIFY")
    m.thickness = t
    m.offset = -1
    m.use_rim = True
    return apply_mods(o)


def cutter(pts, plane, lo, hi):
    c = prism("cut", pts, hi - lo, None, plane, smooth=False)
    c.location = {"XZ": (0, (lo + hi) / 2, 0), "XY": (0, 0, (lo + hi) / 2), "YZ": ((lo + hi) / 2, 0, 0)}[plane]
    bpy.context.view_layer.update()
    return c


def rounded(pts, r=.05, n=5):
    out = []
    m = len(pts)
    for i, p in enumerate(pts):
        a, b, c = Vector(pts[i - 1]), Vector(p), Vector(pts[(i + 1) % m])
        d1, d2 = (a - b), (c - b)
        rr = min(r, d1.length * .45, d2.length * .45)
        s, e = b + d1.normalized() * rr, b + d2.normalized() * rr
        for k in range(n + 1):
            t = k / n
            out.append(tuple((1 - t)**2 * s + 2 * t * (1 - t) * b + t * t * e))
    return out


def offset(pts, d):
    """Grow a polygon outward."""
    area = sum(pts[i - 1][0] * pts[i][1] - pts[i][0] * pts[i - 1][1] for i in range(len(pts)))
    sg = 1 if area > 0 else -1
    out = []
    for i in range(len(pts)):
        a, b, c = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[(i + 1) % len(pts)])
        n1 = Vector(((b - a).y, -(b - a).x)).normalized() * sg
        n2 = Vector(((c - b).y, -(c - b).x)).normalized() * sg
        k = n1 + n2
        k = k / max(.35, k.dot(n1)) if k.length > 1e-6 else n1
        out.append(tuple(b + k * d))
    return out


def take(src, name, pts, plane, lo, hi, material, gap=.0035, keep=True):
    """Cut `pts` out of src. Returns the removed panel, leaving a shut line of 2*gap."""
    c = cutter(pts, plane, lo, hi)
    p = clone(src, name)
    boolean(p, c, "INTERSECT", drop=True)
    p.data.materials.clear()
    p.data.materials.append(material)
    p.data.polygons.foreach_set("material_index", [0] * len(p.data.polygons))
    if keep:
        boolean(src, cutter(offset(pts, gap * 2), plane, lo, hi), "DIFFERENCE", drop=True)
    return p


def finish(o, ref):
    """Copy the uncut skin's normals back so reflections flow across shut lines."""
    me = o.data
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    from mathutils.interpolate import poly_3d_calc
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
    bm.to_mesh(me)
    bm.free()
    tree, rme = ref
    normals = []
    for p in me.polygons:
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            loc, n, fi, dist = tree.find_nearest(co)
            # The shell has two faces: the reference skin itself and its copy one skin thickness away.
            side = 1 if p.normal.dot(n) > 0 else -1
            on_skin = dist is not None and (dist < .003 if side > 0 else abs(dist - .022) < .008)
            if on_skin and abs(p.normal.dot(n)) > .6:
                vs = [rme.vertices[vi] for vi in rme.polygons[fi].vertices]
                acc = Vector()             # generalised barycentric weights: continuous across face borders
                for v, w in zip(vs, poly_3d_calc([v.co for v in vs], loc)):
                    acc += v.normal * (w * side)
                normals.append(tuple(acc.normalized()))
            else:
                normals.append(tuple(p.normal))
    me.normals_split_custom_set(normals)
    return o


def wheel(parent_mat, name):
    tire, rim, dark, disc = parent_mat
    t = lathe("t", [(.225, -.10), (.30, -.112), (.330, -.108), (R - .004, -.088), (R, -.07), (R, -.024), (R - .007, -.022), (R - .007, -.016), (R, -.014),
                    (R, .014), (R - .007, .016), (R - .007, .022), (R, .024), (R, .07), (R - .004, .088), (.330, .108), (.30, .112), (.243, .10)], tire, seg=56, axis="Y", angle=32)
    b = lathe("b", [(.243, .10), (.250, .104), (.244, .098), (.232, .085), (.222, .03), (.222, -.10)], rim, seg=56, axis="Y")
    parts = [t, b]
    for k in range(5):
        a = k * 2 * math.pi / 5
        for s in (-1, 1):
            sp = prism("s", [(s * .010, .05), (s * .034, .052), (s * .070, .234), (s * .040, .236)] if s > 0 else [(-.034, .052), (-.010, .05), (-.040, .236), (-.070, .234)], .026, rim, "XZ", bevel=.004, seg=1)
            sp.data.transform(Matrix.Translation((0, .072, 0)))
            for v in sp.data.vertices:
                v.co.y += .020 * (v.co.z / .235)**2 - .008
            sp.data.transform(Matrix.Rotation(a, 4, "Y"))
            parts.append(sp)
        parts.append(cyl("n", .008, .012, dark, (.030 * math.sin(a), .088, .030 * math.cos(a)), seg=8, axis="Y"))
    parts.append(cyl("h", .062, .05, rim, (0, .055, 0), seg=32, axis="Y", bevel=.006))
    parts.append(cyl("c", .022, .012, dark, (0, .084, 0), seg=20, axis="Y", bevel=.002))
    return join(parts, name)


def build(stage=None):
    reset()
    paint = mat("Body paint", "#b3221c", .32, .25, coat=1.0, coat_rough=.04, editable=True, label="Body")
    glass = mat("Glass", "#0b1013", .04, 0, alpha=.6)
    trim = mat("Trim", "#0c0d0e", .38, 0)
    black = mat("Underbody", "#0a0b0c", .85, 0)
    chrome = mat("Bright trim", "#c9ccd0", .16, 1, editable=True, label="Bright trim")
    tire = mat("Tyre", "#121314", .88, 0)
    rimm = mat("Wheel alloy", "#aeb3b8", .24, 1, editable=True, label="Wheels")
    disc = mat("Brake disc", "#85898c", .35, 1)
    cal = mat("Brake caliper", "#d6571d", .4, 0, editable=True, label="Brake calipers")
    leather = mat("Seat leather", "#c9a27c", .55, 0, editable=True, label="Seats", tex=None)
    dash = mat("Cabin trim", "#1b1c1e", .62, 0)
    lens = mat("Headlight LED", "#eef4ff", .15, 0, emit="#eaf2ff", emit_strength=.0001)
    house = mat("Lamp housing", "#15171a", .18, .3)
    red = mat("Taillight LED", "#7d0a0a", .2, 0, emit="#ff1a12", emit_strength=.0001)
    amber = mat("Indicator LED", "#b35a10", .25, 0, emit="#ff8a12", emit_strength=.0001)
    screen = mat("Centre display", "#060708", .12, 0, emit="#6fb7d8", emit_strength=.0001)
    cabl = mat("Cabin lamp", "#d8d2c4", .4, 0, emit="#ffd9a0", emit_strength=.0001)

    root = empty("Car")
    body = skin("Body")
    from mathutils.bvhtree import BVHTree
    refo = clone(body, "ref")
    rme = refo.data
    bm = bmesh.new(); bm.from_mesh(rme)
    ref = (BVHTree.FromBMesh(bm), rme)
    bm.free()
    solid(body)

    # wheel arches
    for x in (WB_F, WB_R):
        c = cyl("cut", R + .042, 3, None, (x, 0, R + .012), seg=64, axis="Y")
        bpy.context.view_layer.update()
        boolean(body, c, drop=True)

    # glasshouse openings, side view (x, z)
    fdoor = rounded([(.93, .27), (.985, .60), (.95, .853), (.30, 1.262), (-.10, 1.375), (-.155, .92), (-.155, .27)], .05)
    rdoor = rounded([(-.165, .27), (-.165, .92), (-.11, 1.378), (-.62, 1.352), (-1.04, 1.20), (-1.13, .95), (-1.03, .74), (-1.00, .56), (-.93, .27)], .05)
    fwin = rounded([(.80, .905), (.29, 1.225), (-.085, 1.335), (-.125, .930)], .028)
    rwin = rounded([(-.195, .933), (-.150, 1.338), (-.60, 1.312), (-.965, 1.180), (-1.055, .955)], .028)
    parts = {}
    for side, lo, hi in (("L", .30, 1.2), ("R", -1.2, -.30)):
        for nm, d, w in (("front", fdoor, fwin), ("rear", rdoor, rwin)):
            p = take(body, f"Door_{nm}_{side}", d, "XZ", lo, hi, paint)
            g = take(p, "gl", w, "XZ", lo, hi, glass, gap=.0)
            parts[(nm, side)] = (p, g)
    # windscreen, rear glass, glass roof: plan view (x, y)
    ws = rounded([(.93, -.60), (.93, .60), (.27, .50), (.27, -.50)], .06)
    rg = rounded([(-.98, -.50), (-.98, .50), (-1.70, .53), (-1.70, -.53)], .06)
    rf = rounded([(.20, -.46), (.20, .46), (-.90, .46), (-.90, -.46)], .05)
    screens = [take(body, "g", p, "XY", .86, 1.6, glass, gap=.001) for p in (ws, rf, rg)]
    # bonnet, boot
    bon = rounded([(1.00, -.66), (1.00, .66), (2.10, .60), (2.20, .40), (2.20, -.40), (2.10, -.60)], .06)
    bonnet = take(body, "Bonnet", bon, "XY", .55, 1.1, paint)
    # lamps cut straight from the skin
    lamps = {}
    for side, s in (("L", 1), ("R", -1)):
        hl = rounded([(s * .44, .590), (s * .80, .640), (s * .93, .690), (s * .93, .632), (s * .80, .575), (s * .44, .548)], .015)
        lamps["H" + side] = take(body, "h", hl, "YZ", 1.75, 2.5, house, gap=.002)
        ind = rounded([(s * .52, .420), (s * .86, .455), (s * .86, .432), (s * .52, .398)], .008)
        lamps["F" + side] = take(body, f"i", ind, "YZ", 1.75, 2.5, amber, gap=.0015)
        ri = rounded([(s * .56, .72), (s * .90, .745), (s * .90, .715), (s * .56, .69)], .008)
        lamps["R" + side] = take(body, "ri", ri, "YZ", -2.5, -1.9, amber, gap=.0015)
    tl = rounded([(-.90, .858), (-.6, .828), (.6, .828), (.90, .858), (.90, .812), (.6, .782), (-.6, .782), (-.90, .812)], .01)
    tail = take(body, "Taillight_bar", tl, "YZ", -2.5, -1.9, red, gap=.002)
    bt = rounded([(-1.75, -.60), (-1.75, .60), (-2.42, .60), (-2.42, -.60)], .05)
    boot = take(body, "Boot", bt, "XY", .872, 1.2, paint)
    # lower intake and diffuser
    intake = take(body, "in", rounded([(-.58, .275), (.58, .275), (.50, .375), (-.50, .375)], .02), "YZ", 1.9, 2.5, trim, gap=.001)
    diff = take(body, "df", rounded([(-.60, .30), (.60, .30), (.54, .44), (-.54, .44)], .02), "YZ", -2.5, -1.9, trim, gap=.001)

    body.data.materials.clear(); body.data.materials.append(paint)
    body.data.polygons.foreach_set("material_index", [0] * len(body.data.polygons))
    for o in [body, bonnet, boot, tail, intake, diff, *lamps.values(), *screens] + [x for v in parts.values() for x in v]:
        finish(o, ref)
    body.name = "Body_shell"
    body.parent = root
    comp(body, "panel", "Body shell", tags=["body"], group="Body")
    bpy.data.objects.remove(refo)

    fixed = screens + [intake, diff]
    # ---- doors
    for (nm, side), (p, g) in parts.items():
        s = 1 if side == "L" else -1
        hx = .90 if nm == "front" else -.20
        hinge = (hx, s * .905, 0)
        extra = []
        ow = .30 if nm == "front" else -.66
        # inner card, belt trim, flush handle, all swing with the door
        cx = (.33, 1.04) if nm == "front" else (-.60, .66)
        extra.append(box("card", (cx[1], .035, .50), dash, (cx[0], s * .868, .60), bevel=.012))
        extra.append(box("arm", (cx[1] * .62, .075, .035), leather, (cx[0], s * .825, .64), bevel=.012))
        extra.append(box("hnd", (.17, .012, .024), chrome, ((-.02 if nm == "front" else -.86), s * .9335, .785), bevel=.005))
        if nm == "front":
            extra.append(prism("mir", rounded([(.0, .0), (.14, .01), (.15, .07), (.10, .115), (0, .115)], .03, 4), .17, paint, "XZ", (.62, s * 1.005, .895), bevel=.022, seg=3))
            extra.append(box("mg", (.004, .15, .09), chrome, (.617, s * 1.005, .952), bevel=.001))
            extra.append(box("ms", (.05, .10, .02), trim, (.70, s * .93, .912), bevel=.006))
        pos = "Front" if nm == "front" else "Rear"
        sd = "left" if side == "L" else "right"
        name = f"Door_{pos}_{sd.title()}"
        d = join([p, g, *extra], name, root)
        set_origin(d, hinge)
        # Opening swings the trailing edge outward
        comp(d, "door", f"{pos} {sd} door", "hinge", (0, 0, -s), 0, 64, tags=["door", pos.lower(), sd], group="Doors")
    # ---- bonnet (hinged at the windscreen) and boot
    bonnet.parent = root
    set_origin(bonnet, (1.00, 0, .92))
    comp(bonnet, "hood", "Bonnet", "hinge", (0, -1, 0), 0, 52, tags=["bonnet", "hood", "frunk"], group="Lids")
    badge = cyl("bd", .028, .006, chrome, (-2.352, 0, .88), axis="X", seg=24)
    boot = join([boot, badge], "Boot", root)
    set_origin(boot, (-1.76, 0, 1.06))
    comp(boot, "trunk", "Boot", "hinge", (0, 1, 0), 0, 62, tags=["boot", "trunk", "tailgate"], group="Lids")

    # ---- lamps
    for side, s in (("L", 1), ("R", -1)):
        sd = "left" if side == "L" else "right"
        h = lamps["H" + side]
        proj = []
        for i in range(3):
            y = s * (.52 + i * .125)
            z = .583 + i * .020
            bow = .17 * ((y / .75)**2)
            proj.append(cyl("p", .024, .02, lens, (2.318 - bow - i * .012, y, z), axis="X", seg=20, bevel=.004))
        drl = tube("drl", [(2.345 - .17 * (y / .75)**2 - max(0, y - .7) * .55, s * y, .556 + (y - .45) * .13) for y in np.linspace(.46, .86, 7)], .0075, lens, seg=8, sub=3)
        o = join([h, *proj, drl], f"Headlight_{sd.title()}", root)
        set_origin(o, (2.2, s * .66, .60))
        light(o, "headlight", f"{sd.title()} headlight", "#eaf2ff", 14, dict(type="spot", intensity=90, distance=14, angle=34, penumbra=.9, dir=(1, 0, -.30), offset=(.22, 0, 0)), ["headlight", "front", sd, "light"], "Lights", material="Headlight LED")
        for k, pos, lx in (("F", "Front", 2.15), ("R", "Rear", -2.2)):
            o = lamps[k + side]
            o.name = f"Indicator_{pos}_{sd.title()}"
            o.parent = root
            set_origin(o, (lx, s * .7, .43 if k == "F" else .72))
            light(o, "indicator", f"{pos} {sd} indicator", "#ff8a12", 9, None, ["indicator", "turn signal", "blinker", pos.lower(), sd], "Lights", blink=1.5)
    tail.parent = root
    set_origin(tail, (-2.25, 0, .82))
    light(tail, "taillight", "Taillights", "#ff1a12", 8, dict(type="point", intensity=2.4, distance=3, offset=(-.35, 0, 0)), ["taillight", "tail light", "brake light", "rear", "light"], "Lights")

    # ---- wheels: steer group > spin node
    base = wheel((tire, rimm, trim, disc), "wheelmesh")
    for x, pos in ((WB_F, "Front"), (WB_R, "Rear")):
        for s, sd in ((1, "left"), (-1, "right")):
            loc = Vector((x, s * TRACK, R))
            par = root
            if pos == "Front":
                hub = empty(f"Hub_Front_{sd.title()}", loc, root)
                hub["component"] = {"kind": "linkage", "label": f"Front {sd} hub", "hidden": True,
                                    "drivenBy": {"node": "Steering_Wheel", "ratio": .075, "axis": axis_to_gltf((0, 0, 1))}}
                par, loc = hub, Vector((0, 0, 0))
            w = instance(base, f"Wheel_{pos}_{sd.title()}", loc, (0, 0, 0 if s > 0 else math.pi), par)
            comp(w, "wheel", f"{pos} {sd} wheel", "spin", (0, s, 0), tags=["wheel", "tyre", "tire", "rim", pos.lower(), sd], group="Wheels", rpm=90)
            dsk = cyl("Brake", .165, .022, disc, loc + Vector((0, s * .005, 0)), axis="Y", seg=40)
            k = prism("k", [(.09 * math.cos(a), .09 * math.sin(a)) for a in np.linspace(.4, 1.9, 8)] + [(.175 * math.cos(a), .175 * math.sin(a)) for a in np.linspace(1.9, .4, 8)], .055, cal, "XZ", loc + Vector((0, s * .012, 0)), bevel=.006)
            j = join([dsk, k], f"Brake_{pos}_{sd.title()}")
            if pos == "Front":
                j.data.transform(Matrix.Translation(-0 * loc))
            j.parent = par
    bpy.data.objects.remove(base)

    # ---- cabin
    cab = []
    cab.append(box("floor", (3.0, 1.62, .05), black, (-.05, 0, .235), bevel=.01))
    cab.append(box("tub", (4.0, 1.06, .16), black, (0, 0, .30), bevel=.02))
    cab.append(box("fw", (.05, 1.62, .55), black, (.98, 0, .54)))
    cab.append(box("rb", (.05, 1.30, .62), black, (-1.36, 0, .56)))
    cab.append(prism("ds", rounded([(.96, .55), (.99, .86), (.72, .835), (.60, .77), (.62, .70), (.80, .62), (.80, .55)], .03), 1.56, dash, "XZ", bevel=.012))
    cab.append(prism("cowl", [(.88, .80), (1.05, .80), (1.05, .900), (.94, .918), (.88, .905)], 1.36, dash, "XZ"))
    cab.append(box("dt", (.012, 1.50, .035), leather, (.613, 0, .738), bevel=.004))
    cab.append(box("tun", (1.25, .22, .22), dash, (.02, 0, .37), bevel=.03, seg=3))
    cab.append(box("pan", (.40, .20, .02), chrome, (.16, 0, .487), bevel=.006))
    def seat(x, y, w=.50):
        b = [box("c", (.52, w, .15), leather, (x, y, .40), (0, -.10, 0), bevel=.055, seg=4)]
        for s in (-1, 1):
            b.append(box("cb", (.48, .09, .13), leather, (x, y + s * (w / 2 - .03), .45), (0, -.12, 0), bevel=.04, seg=3))
            b.append(box("sb", (.11, .09, .50), leather, (x - .28, y + s * (w / 2 - .045), .72), (0, -.30, 0), bevel=.04, seg=3))
        b.append(box("bk", (.13, w - .06, .62), leather, (x - .315, y, .745), (0, -.30, 0), bevel=.05, seg=4))
        b.append(box("hr", (.09, .25, .17), leather, (x - .455, y, 1.12), (0, -.22, 0), bevel=.04, seg=4))
        return b
    for y in (-.38, .38):
        cab += seat(.02, y)
    cab.append(box("rs", (.50, 1.24, .15), leather, (-.86, 0, .41), (0, -.10, 0), bevel=.05, seg=4))
    cab.append(box("rk", (.13, 1.22, .56), leather, (-1.17, 0, .72), (0, -.38, 0), bevel=.05, seg=4))
    for y in (-.38, .38):
        cab.append(box("rh", (.08, .24, .13), leather, (-1.30, y, 1.03), (0, -.30, 0), bevel=.035, seg=3))
    # front trunk tub and drive unit are visible under the bonnet; boot floor under the boot
    cab.append(box("ft", (.86, 1.10, .03), black, (1.55, 0, .50), bevel=.01))
    for y in (-.56, .56):
        cab.append(box("fs", (.86, .03, .26), black, (1.55, y, .60)))
    cab.append(box("fc", (.52, .74, .15), dash, (1.50, 0, .60), bevel=.03, seg=3))
    cab.append(box("fcl", (.30, .40, .01), chrome, (1.50, 0, .678), bevel=.004))
    cab.append(cyl("fr1", .035, .03, amber if False else cal, (1.86, .32, .66), seg=20, bevel=.004))
    cab.append(cyl("fr2", .035, .03, chrome, (1.86, -.32, .66), seg=20, bevel=.004))
    cab.append(box("bf", (.86, 1.12, .03), dash, (-1.80, 0, .56), bevel=.01))
    cab.append(box("bfw", (.03, 1.12, .24), dash, (-2.20, 0, .70)))
    # wheel arch liners
    for x in (WB_F, WB_R):
        for s in (1, -1):
            pr = [(R + .062) * np.array((math.cos(a), math.sin(a))) for a in np.linspace(.02, math.pi - .02, 22)]
            inn = [(R + .048) * np.array((math.cos(a), math.sin(a))) for a in np.linspace(math.pi - .02, .02, 22)]
            cab.append(prism("li", [tuple(p) for p in pr + inn], .32, black, "XZ", (x, s * .74, R + .012), smooth=True))
    cabin = join(cab + fixed, "Cabin", root)
    comp(cabin, "interior", "Cabin and glass", tags=["interior", "cabin", "inside", "seat"], group="Interior")

    # ---- steering wheel: the front hubs follow it
    st = [tube("rim", [(0, .178 * math.cos(a), .178 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 25)[:-1]], .0155, dash, seg=12, closed=True, sub=3),
          box("sp1", (.022, .32, .036), dash, (0, 0, 0), bevel=.008), box("sp2", (.022, .036, .16), dash, (0, 0, -.085), bevel=.008),
          box("hub", (.045, .13, .10), dash, (-.006, 0, 0), bevel=.02, seg=3), cyl("em", .017, .006, chrome, (-.03, 0, 0), axis="X", seg=20)]
    sw = join(st, "Steering_Wheel", root)
    sw.location = (.47, .38, .775)
    sw.rotation_euler = (0, math.radians(20), 0)
    comp(sw, "steering", "Steering wheel", "hinge", (-1, 0, 0), -400, 400, tags=["steering", "steering wheel"], group="Interior", rest=0)
    # ---- screen and cabin light
    sc = box("Centre_Display", (.012, .36, .21), [screen][0], (.585, 0, .84), (0, .16, 0), root, bevel=.004)
    light(sc, "screen", "Centre display", "#7cc4e6", 1.6, None, ["screen", "display", "infotainment"], "Interior")
    cl = box("Cabin_Light", (.09, .20, .012), cabl, (.20, 0, 1.262), (0, .16, 0), root, bevel=.004)
    light(cl, "lamp", "Cabin light", "#ffd9a0", 5, dict(type="point", intensity=1.6, distance=2.2, offset=(-.2, 0, -.08)), ["cabin light", "interior light", "dome light", "light"], "Lights")

    if stage:
        return
    export("car", {"title": "Fastback EV", "category": "vehicle", "front": [1, 0, 0],
                   "views": {"Driver seat": {"position": [-.14, 1.12, -.36], "target": [.8, .93, -.36], "inside": True}}})


if __name__ == "__main__":
    build()
    if "--still" in sys.argv:
        preview("/tmp/car1.png", (6.4, 3.6, 1.7), (0, 0, .62), 62)
        preview("/tmp/car3.png", (-6.6, -3.4, 1.8), (0, 0, .62), 62)
        for o in bpy.data.objects:
            c = o.get("component")
            if c and c["kind"] in ("door", "hood", "trunk"):
                j = c["joint"]; ax = j["axis"]
                o.matrix_basis = o.matrix_basis @ Matrix.Rotation(math.radians(j["max"]), 4, Vector((ax[0], -ax[2], ax[1])))
        preview("/tmp/car2.png", (-5.4, 4.8, 3.0), (0, 0, .62), 50)
