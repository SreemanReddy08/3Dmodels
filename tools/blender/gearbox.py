"""Motor and two-stage helical reducer. Real tooth counts; the baked clip loops because every shaft ends on a whole turn."""
import math
import sys
import numpy as np
import bpy
import bmesh
from mathutils import Matrix, Vector
from lib import *


def gear(name, z, m, width, material, bore, helix=0.0, hand=1, web=True, slices=5):
    """Involute spur/helical gear about X. Returns object centred on its axle, tooth 0 pointing +Z."""
    pa = math.radians(20)
    rp = m * z / 2
    rb, ra, rf = rp * math.cos(pa), rp + m, rp - 1.2 * m
    inv = lambda r: math.sqrt(max(0, (r / rb)**2 - 1)) - math.acos(min(1, rb / r))
    half = math.pi / (2 * z) + inv(rp) - .012 / z * 3
    prof = []
    for r in np.linspace(max(rf, rb), ra, 5):
        prof.append((r, half - inv(r)))
    if rf < rb:
        prof.insert(0, (rf, half + .006))
    pts = []
    for k in range(z):
        c = 2 * math.pi * k / z
        pts += [(r, c - a) for r, a in prof] + [(r, c + a) for r, a in prof[::-1]]
    bm = bmesh.new()
    n = len(pts)
    rings = []
    tw = math.tan(helix) * width / rp * hand
    for i in range(slices):
        f = i / (slices - 1)
        x = (f - .5) * width
        rings.append([bm.verts.new((x, r * math.sin(a + tw * (f - .5)), r * math.cos(a + tw * (f - .5)))) for r, a in pts])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    # faces: annulus from tooth root to bore, with a recessed web on large gears
    for ring, s in ((rings[0], -1), (rings[-1], 1)):
        x = s * width / 2
        prev = ring
        steps = [(rf - 1.1 * m, x)]
        if web:
            steps += [(rf - 1.5 * m, x - s * width * .30), (bore * 2.3, x - s * width * .30), (bore * 2.1, x)]
        steps.append((bore, x))
        for r, xx in steps:
            cur = [bm.verts.new((xx, r * math.sin(a), r * math.cos(a))) for _, a in [(0, 2 * math.pi * i / (z * 2)) for i in range(z * 2)]]
            if len(prev) == len(cur):
                for i in range(len(cur)):
                    j = (i + 1) % len(cur)
                    bm.faces.new((prev[i], prev[j], cur[j], cur[i]))
            else:
                edges = [bm.edges.get((prev[i], prev[(i + 1) % len(prev)])) or bm.edges.new((prev[i], prev[(i + 1) % len(prev)])) for i in range(len(prev))]
                edges += [bm.edges.new((cur[i], cur[(i + 1) % len(cur)])) for i in range(len(cur))]
                bmesh.ops.triangle_fill(bm, use_beauty=True, edges=edges)
            prev = cur
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bmesh(name, bm, material, angle=28)


def build():
    reset()
    steel = mat("Gear steel", "#b4b8bb", .30, 1, editable=True, label="Gears")
    bronze = mat("Bronze", "#b98a4a", .34, 1, editable=True, label="Output gear")
    shaft = mat("Shaft steel", "#d2d5d7", .20, 1)
    cast = mat("Cast housing", "#2f6f73", .55, .1, tex=None, coat=.15, editable=True, label="Housing")
    motorc = mat("Motor body", "#2f6f73", .5, .1, coat=.15, editable=True, label="Motor")
    dark = mat("Blackened steel", "#25282a", .45, .8)
    bear = mat("Bearing", "#8f9498", .28, 1)
    plate = mat("Base plate", "#54585b", .5, .7, editable=True, label="Base plate")
    brass = mat("Brass", "#c9a24e", .3, 1)
    lab = mat("Label", "#dcdcd6", .5)
    grn = mat("Run lamp", "#1d3b26", .25, 0, emit="#58ff8a", emit_strength=.0001)
    clear = mat("Sight glass", "#e8f0ee", .05, 0, alpha=.3)
    root = empty("Gearbox")
    m = .040
    z1, z2, z3, z4 = 15, 45, 16, 48          # 3.0 x 3.0 = 9:1
    a1, a2 = m * (z1 + z2) / 2, m * (z3 + z4) / 2
    beta = math.radians(14)
    zc = 1.12
    yi = -1.10
    ym, yo = yi + a1, yi + a1 + a2
    xa, xb = .34, -.34                        # stage planes
    hx = .84
    # ---------- housing: half open box, front wall is the removable cover
    prof = lambda g: [(yi - .62 - g, .24), (yo + 1.12 + g, .24), (yo + 1.12 + g, 1.75), (yo + .86 + g, 2.16 + g), (ym - .1, 2.16 + g), (yi - .30, 1.78 + g), (yi - .62 - g, 1.52)]
    inner = [(y * .955 + .020, z if z > .3 else .34) for y, z in [(p[0], p[1] - (.08 if p[1] > 1 else 0)) for p in prof(0)]]
    h = [prism("rim", prof(0), 2 * hx - .13, cast, "YZ", (.005, 0, 0), holes=[inner[::-1]]), prism("bw", prof(0), .07, cast, "YZ", (-hx + .035, 0, 0))]
    h += [prism("fl", prof(.06), .06, cast, "YZ", (hx - .03, 0, 0), holes=[inner[::-1]])]
    for y in (yi, ym, yo):
        h.append(lathe("bo", [(.0, .0), (.30, 0), (.27, .09), (.0, .09)], cast, (-hx, y, zc), (0, math.pi, 0), seg=40, axis="X"))
        h.append(cyl("be", .20, .10, bear, (-hx + .10, y, zc), axis="X", seg=36, bevel=.01))
    for y in (-1.4, -.5, .5, 1.45):
        h.append(box("rb", (2 * hx - .1, .05, .30), cast, (0, y, .20), bevel=.01))
    case = join(h, "Housing", root)
    comp(case, "housing", "Housing", tags=["housing", "case", "body"], group="Structure")
    # ---------- cover with bolts and sight glass, slides off along +X
    c = [prism("cv", prof(.06), .06, cast, "YZ", bevel=.012, holes=[[(ym + .30 * math.cos(t), 1.62 + .0 + .26 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 33)[:-1]][::-1]])]
    c.append(lathe("rg", [(.245, .03), (.32, .03), (.32, .055), (.245, .055)], brass, (0, ym, 1.62), seg=48, axis="X"))
    c[-1].scale = (1, 1.12, 1)
    c.append(cyl("sg", .285, .012, clear, (0.012, ym, 1.62), axis="X", seg=40))
    for y in (yi, yo):
        c.append(lathe("bo", [(0, .02), (.32, .02), (.30, .10), (.17, .13), (.0, .13)], cast, (0, y, zc), seg=40, axis="X"))
    pp = prof(.0)
    for (y0, zz0), (y1, zz1) in zip(pp, pp[1:] + pp[:1]):
        n = max(1, int(math.hypot(y1 - y0, zz1 - zz0) / .55))
        for k in range(n):
            f = k / n
            c.append(cyl("bt", .042, .04, dark, (.045, y0 + (y1 - y0) * f, zz0 + (zz1 - zz0) * f), axis="X", seg=6, bevel=.006, bseg=1))
    c.append(box("lb", (.006, .52, .20), lab, (.034, yo - .05, .52), bevel=.002))
    cov = join(c, "Front_Cover", root)
    cov.location = (hx + .03, 0, 0)
    comp(cov, "cover", "Front cover", "slide", (1, 0, 0), 0, 1.7, tags=["cover", "front", "panel", "lid"], group="Structure", access=True)
    # ---------- shafts and gears, built as rotating assemblies
    def assembly(name, label, y, parts, tags, ratio):
        o = join(parts, name, root)
        o.location = (0, y, zc)
        comp(o, "gear", label, "spin", (1, 0, 0), tags=["gear", *tags], group="Rotating parts", rpm=60, internal=True, drivenBy=None if ratio == 1 else {"node": "Input_Gear", "ratio": ratio}, clip="Run")
        return o
    def turn(o, a):
        o.data.transform(Matrix.Rotation(a, 4, "X"))
        return o
    key = lambda x, r: box("k", (.22, .05, .05), dark, (x, 0, r), bevel=.006)
    g1 = gear("g1", z1, m, .40, steel, .10, beta, 1, web=False)
    ip = assembly("Input_Gear", f"Input pinion ({z1} teeth)", yi, [g1, cyl("s", .10, 2.7, shaft, (-.50, 0, 0), axis="X", seg=32, bevel=.012)], ["input", "pinion", "first"], 1)
    # tooth k at angle 2πk/z from +Z toward +Y. Driver offset at +Y (π/2):
    od = (math.pi / 2) % (2 * math.pi / z1) / (2 * math.pi / z1)
    need = (1 - od + .5) % 1             # driven phase at -Y, direction reversed
    at = (-math.pi / 2) % (2 * math.pi / z2) / (2 * math.pi / z2)
    rot2 = -(at - need) * (2 * math.pi / z2)
    g2 = turn(gear("g2", z2, m, .36, steel, .12, beta, -1), rot2)
    g3 = gear("g3", z3, m, .46, steel, .12, beta, 1, web=False)
    g3.data.transform(Matrix.Translation((xb - xa, 0, 0)))
    ms = assembly("Intermediate_Gears", f"Intermediate gears ({z2} and {z3} teeth)", ym, [g2, g3, cyl("s", .12, 1.62, shaft, (-xa, 0, 0), axis="X", seg=32, bevel=.012), key(-.0, .115)], ["intermediate", "middle", "second"], -z1 / z2)
    od = (math.pi / 2) % (2 * math.pi / z3) / (2 * math.pi / z3)
    need = (1 - od + .5) % 1
    at = (-math.pi / 2) % (2 * math.pi / z4) / (2 * math.pi / z4)
    g4 = turn(gear("g4", z4, m, .42, bronze, .17, beta, -1), (need - at) * (2 * math.pi / z4))
    g4.data.transform(Matrix.Translation((xb, 0, 0)))
    ot = assembly("Output_Gear", f"Output gear ({z4} teeth)", yo, [g4, cyl("s", .17, 1.55, shaft, (-.02, 0, 0), axis="X", seg=36, bevel=.012), cyl("se", .13, .62, shaft, (1.02, 0, 0), axis="X", seg=32, bevel=.012), box("ky", (.40, .05, .06), dark, (1.10, 0, .13), bevel=.006)], ["output", "large", "third", "bronze"], (z1 / z2) * (z3 / z4))
    ip.location.x = xa
    ms.location.x = xa
    # ---------- motor behind the input shaft
    xm = -1.95
    mo = [cyl("mb", .50, 1.25, motorc, (xm, yi, zc), axis="X", seg=48, bevel=.02), cyl("mf", .60, .08, motorc, (-hx - .16, yi, zc), axis="X", seg=48, bevel=.012), cyl("mn", .34, .30, motorc, (-hx - .28, yi, zc), axis="X", seg=40), box("jb", (.46, .30, .22), motorc, (xm + .1, yi, zc + .58), bevel=.03, seg=3),
          cyl("gl", .05, .12, dark, (xm + .1, yi + .20, zc + .58), axis="Y", seg=16), box("ft", (.85, .95, .08), motorc, (xm, yi, .54), bevel=.015), box("fp", (.80, .72, .34), plate, (xm, yi, .34), bevel=.015), box("ml", (.44, .006, .22), lab, (xm, yi - .553, zc), bevel=.001)]
    for k in range(30):
        a = 2 * math.pi * k / 30
        if abs(math.sin(a)) < .25 and math.cos(a) < 0:
            continue
        mo.append(box("fi", (1.08, .018, .07), motorc, (xm, yi + .525 * math.sin(a), zc + .525 * math.cos(a)), (-a, 0, 0)))
    mo.append(lathe("fc", [(.50, -.18), (.52, -.16), (.52, .12), (.49, .12), (.49, -.15), (.40, -.17), (.40, -.18)], dark, (xm - .72, yi, zc), seg=48, axis="X"))
    for k in range(6):
        mo.append(box("gr", (.012, .82, .016), dark, (xm - .895, yi, zc), (k * math.pi / 6, 0, 0)))
    comp(join(mo, "Motor", root), "motor", "Motor", tags=["motor", "engine", "drive"], group="Structure")
    f = [cyl("h", .11, .10, dark, axis="X", seg=24, bevel=.01)]
    for k in range(9):
        a = 2 * math.pi * k / 9
        b = box("b", (.10, .012, .32), dark, (0, 0, .27), (0, 0, .5), bevel=.004, seg=1)
        bpy.context.view_layer.update()
        b.data.transform(b.matrix_world); b.location = (0, 0, 0); b.rotation_euler = (a, 0, 0)
        f.append(b)
    fan = join(f, "Motor_Fan", root)
    fan.location = (xm - .76, yi, zc)
    comp(fan, "fan", "Motor fan", "spin", (1, 0, 0), tags=["fan", "cooling"], group="Rotating parts", rpm=60, drivenBy={"node": "Input_Gear", "ratio": 1}, clip="Run")
    bp = [box("bp", (3.9, 4.0, .12), plate, (-.75, .28, .06), bevel=.02)]
    for x in (-2.5, 1.0):
        for y in (-1.5, 2.08):
            bp.append(cyl("bb", .07, .06, dark, (x, y, .145), seg=6, bevel=.008, bseg=1))
    bp += [cyl("dp", .05, .12, brass, (hx - .2, yi - .66, .42), axis="Y", seg=6), cyl("br", .06, .14, brass, (0, ym + .35, 2.21), seg=16, bevel=.01)]
    comp(join(bp, "Base_Plate", root), "frame", "Base plate", tags=["base", "plate"], group="Structure")
    lp = lathe("Run_Lamp", [(0, .10), (.035, .092), (.05, .06), (.052, 0), (0, 0)], grn, (xm + .1, yi, zc + .69), seg=28, parent=root)
    light(lp, "light", "Run lamp", "#58ff8a", 7, dict(type="point", intensity=.8, distance=2, offset=(0, 0, .15)), ["lamp", "light", "indicator", "status"], "Lights")
    # ---------- baked clip. One loop = input 9 turns, intermediate 3, output 1
    sc = bpy.context.scene
    sc.render.fps = 24
    N = 288
    sc.frame_start, sc.frame_end = 0, N
    for o, turns in ((ip, 9), (fan, 9), (ms, -3), (ot, 1)):
        o.rotation_mode = "QUATERNION"
        steps = abs(turns) * 4
        for k in range(steps + 1):
            a = 2 * math.pi * turns * k / steps
            o.rotation_quaternion = (math.cos(a / 2), math.sin(a / 2), 0, 0)
            o.keyframe_insert("rotation_quaternion", frame=N * k / steps)
        act = o.animation_data.action
        curves = act.fcurves if hasattr(act, "fcurves") else [f for l in act.layers for s in l.strips for b in s.channelbags for f in b.fcurves]
        for fc in curves:
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
        tr = o.animation_data.nla_tracks.new()
        tr.name = "Run"
        tr.strips.new("Run", 0, act)
        o.animation_data.action = None
        o.rotation_quaternion = (1, 0, 0, 0)
    export("gearbox", {"title": "Two-stage gearbox", "category": "machinery", "front": [1, 0, 0], "views": {}, "facts": {"ratio": "9 : 1"}})


if __name__ == "__main__":
    build()
    if "--still" in sys.argv:
        bpy.context.scene.frame_set(0)
        bpy.data.objects["Front_Cover"].location.x += 60
        preview("/tmp/gb1.png", (7.4, 3.6, 3.4), (-.4, .2, 1.05), 55)
        preview("/tmp/gb2.png", (5.5, .3, 1.1), (0, .3, 1.1), 75)
