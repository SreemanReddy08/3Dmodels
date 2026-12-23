"""Two-storey modern house. Upper floor and roof lift away as assemblies, so each floor can be explored."""
import math
import sys
import bpy
import numpy as np
import bmesh
from mathutils import Vector
from lib import *

T = .22          # wall thickness
H = 2.75         # storey height


def wall(name, p0, p1, z0, h, material, openings=(), t=T, uv=1.6, lining=None):
    """Straight wall from p0 to p1 with rectangular openings [(u0, u1, v0, v1)]."""
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    ln = math.hypot(dx, dy)
    # Slice into boxes around openings: tiny triangle count, no booleans
    us = sorted({0, ln, *[u for o in openings for u in o[:2]]})
    parts = []
    for a, b in zip(us, us[1:]):
        mid = (a + b) / 2
        vs = [0]
        for o in sorted((o for o in openings if o[0] < mid < o[1]), key=lambda o: o[2]):
            vs += [o[2], o[3]]
        vs.append(h)
        for v0, v1 in zip(vs[::2], vs[1::2]):
            if v1 - v0 > .001:
                parts.append(box("w", (b - a, t, v1 - v0), material, (mid, 0, (v0 + v1) / 2)))
    if lining:           # local +Y faces the rooms on every outside wall
        for p in parts:
            p.data.materials.append(lining)
            for f in p.data.polygons:
                f.material_index = int(f.normal.y > .5)
    e = empty("tmp", (p0[0], p0[1], z0))
    e.rotation_euler[2] = math.atan2(dy, dx)
    for p in parts:
        p.parent = e
    o = join(parts, name)
    bpy.data.objects.remove(e)
    box_uv(o, uv)
    return o


def window(name, p, w, h, ang, frame, glass, parent, label, tags, group):
    """Casement sash: origin on its hinge edge, opens outward."""
    f = .055
    parts = [box("f", (w, f, f), frame, (w / 2, 0, f / 2), bevel=.006, seg=1), box("f", (w, f, f), frame, (w / 2, 0, h - f / 2), bevel=.006, seg=1),
             box("f", (f, f, h), frame, (f / 2, 0, h / 2), bevel=.006, seg=1), box("f", (f, f, h), frame, (w - f / 2, 0, h / 2), bevel=.006, seg=1),
             box("g", (w - f, .012, h - f), glass, (w / 2, 0, h / 2)), box("hd", (.02, .05, .12), frame, (w - .03, .04, h * .45), bevel=.005, seg=1)]
    o = join(parts, name)
    o.parent = parent
    o.location = p
    o.rotation_euler = (0, 0, ang)
    comp(o, "window", label, "hinge", (0, 0, 1), 0, 72, tags=["window", *tags], group=group)
    return o


def build():
    reset()
    render = mat("Render", "#e9e4da", .92, tex=tex_plaster("plaster", "#e9e4da"), editable=True, label="Outside walls")
    clad = mat("Cladding", "#8a5a3a", .62, tex=tex_planks("cladding", "#a9744b", "#6d4227"), editable=True, label="Timber cladding")
    inner = mat("Inner wall", "#f0ece4", .95, editable=True, label="Inside walls")
    oak = mat("Oak floor", "#b98e60", .5, tex=tex_planks("floor", "#c9a174", "#a67c50", planks=8, seed=8), editable=True, label="Floors")
    frame = mat("Frame", "#23282a", .42, .3, editable=True, label="Window frames")
    doorm = mat("Front door", "#1f5a4c", .38, coat=.4, editable=True, label="Front door")
    glass = mat("Glass", "#9fb9bd", .04, 0, alpha=.28)
    conc = mat("Concrete", "#a7a59f", .85, tex=tex_plaster("concrete", "#a7a59f", seed=4, amt=.12))
    roofm = mat("Roof", "#33383a", .7, .2, editable=True, label="Roof")
    steel = mat("Steel", "#c8c9c7", .25, 1)
    white = mat("Joinery", "#f4f2ed", .5)
    fabric = mat("Sofa fabric", "#5b7570", .95, tex=tex_weave("weave", "#6f8c86"), editable=True, label="Soft furnishing")
    linen = mat("Linen", "#f1ede6", .95)
    dark = mat("Dark timber", "#4a3324", .5)
    grass = mat("Lawn", "#6f8748", 1.0, tex=tex_plaster("grass", "#718a4a", seed=12, amt=.35))
    leaf = mat("Foliage", "#4d6b3a", .9, double=True)
    shade_m = mat("Lamp shade", "#f3e6cf", .7, 0, emit="#ffd8a0", emit_strength=.0001)
    tv = mat("TV", "#050607", .1, 0, emit="#5c8fb5", emit_strength=.0001)

    root = empty("House")
    W, D = 9.6, 7.2
    x0, x1, y0, y1 = -W / 2, W / 2, -D / 2, D / 2
    # ------------------------------------------------ site
    site = [box("lawn", (15, 12.5, .25), grass, (0, 0, -.325), bevel=.05, uv=2), box("slab", (W + .5, D + .5, .2), conc, (0, 0, -.10), bevel=.02, uv=2),
            box("path", (1.7, 2.5, .06), conc, (-1.6, y0 - 1.5, -.18), bevel=.01, uv=2), box("deck", (4.2, 2.3, .10), clad, (2.4, y0 - 1.25, -.10), bevel=.01, uv=1.4),
            box("step", (1.8, .5, .1), conc, (-1.6, y0 - .4, -.09), bevel=.01, uv=2)]
    rng = np.random.default_rng(4)
    import mathutils.noise as mn
    for x, y, s in ((-6.2, -3.9, 1.0), (-6.4, 2.6, 1.25), (6.3, 3.4, 1.1), (6.2, -4.6, .5), (-5.9, -5.0, .45), (5.6, -5.2, .38)):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
        for v in bm.verts:
            v.co *= 1 + .38 * mn.noise(v.co * 2.1 + Vector((x, y, 0))) + .12 * mn.noise(v.co * 6)
        sc = Vector((.85, .85, 1.25)) * s
        bmesh.ops.scale(bm, vec=sc, verts=bm.verts)
        tall = s > .6
        site.append(from_bmesh("tree", bm, leaf, (x, y, (1.95 if tall else .35) * s - .15), angle=60))
        if tall:
            site.append(cyl("trunk", .07 * s, 1.5 * s, dark, (x, y, .5 * s), seg=10, r2=.05 * s))
    s = join(site, "Garden", root)
    comp(s, "ground", "Garden", tags=["garden", "site", "outside"], group="Structure")

    gf = empty("Ground_Floor", (0, 0, 0), root)
    ff = empty("First_Floor", (0, 0, H), root)
    rf = empty("Roof_Assembly", (0, 0, 2 * H), root)
    comp(gf, "floor", "Ground floor", tags=["ground floor", "floor 1", "downstairs"], group="Floors", assembly=True, order=0)
    comp(ff, "floor", "Upper floor", "slide", (0, 0, 1), 0, 3.4, tags=["upper floor", "first floor", "floor 2", "upstairs"], group="Floors", assembly=True, order=1)
    comp(rf, "roof", "Roof", "slide", (0, 0, 1), 0, 6.2, tags=["roof", "top"], group="Floors", assembly=True, order=2, follows={"node": "First_Floor", "gap": 0.35})

    # ------------------------------------------------ ground floor shell (z local 0..H)
    dW, dH = 1.05, 2.2
    front_g = [(2.7, 2.7 + dW, .02, dH), (5.0, 6.45, .02, 2.25), (6.75, 8.2, .02, 2.25), (.6, 1.8, .9, 2.1)]
    side_g = [(1.4, 2.6, .9, 2.1), (4.4, 5.6, .9, 2.1)]
    back_g = [(1.2, 2.4, 1.05, 2.1), (5.6, 6.8, .9, 2.1)]
    g = [wall("f", (x0, y0 + T / 2), (x1, y0 + T / 2), 0, H - .02, render, front_g, lining=inner), wall("b", (x1, y1 - T / 2), (x0, y1 - T / 2), 0, H - .02, render, back_g, lining=inner),
         wall("l", (x0 + T / 2, y1 - T), (x0 + T / 2, y0 + T), 0, H - .02, render, side_g, lining=inner), wall("r", (x1 - T / 2, y0 + T), (x1 - T / 2, y1 - T), 0, H - .02, render, side_g, lining=inner),
         box("fl", (W - .02, D - .02, .04), oak, (0, 0, .0), uv=1.6)]
    # partitions: hall | living (right) | kitchen (back left)
    g += [wall("p1", (-.5, y0 + T), (-.5, y1 - T), .02, H - .06, inner, [(1.2, 2.3, 0, 2.15), (4.9, 5.9, 0, 2.15)], t=.12),
          wall("p2", (x0 + T, .45), (-.56, .45), .02, H - .06, inner, [(2.4, 3.4, 0, 2.15)], t=.12)]
    shell = join(g, "Ground_Walls", gf)
    comp(shell, "wall", "Ground floor walls", tags=["wall"], group="Structure")
    # ------------------------------------------------ first floor shell (z local 0..H)
    front_u = [(.9, 2.1, .9, 2.15), (3.6, 4.8, .9, 2.15), (6.3, 7.5, .9, 2.15)]
    back_u = [(1.4, 2.6, .9, 2.1), (6.4, 7.6, .9, 2.1)]
    side_u = [(2.6, 3.8, .9, 2.1)]
    u = [wall("f", (x0 - .25, y0 + T / 2 - .3), (x1 + .25, y0 + T / 2 - .3), .0, H, clad, [(a + .25, b + .25, c, d) for a, b, c, d in front_u], uv=1.3, lining=inner),
         wall("b", (x1 + .25, y1 - T / 2), (x0 - .25, y1 - T / 2), 0, H, clad, [(a + .25, b + .25, c, d) for a, b, c, d in back_u], uv=1.3, lining=inner),
         wall("l", (x0 + T / 2 - .25, y1 - T), (x0 + T / 2 - .25, y0 + T - .3), 0, H, clad, side_u, uv=1.3, lining=inner),
         wall("r", (x1 - T / 2 + .25, y0 + T - .3), (x1 - T / 2 + .25, y1 - T), 0, H, clad, side_u, uv=1.3, lining=inner),
         box("fl", (W + .48, D + .28, .16), oak, (0, -.15, .06), uv=1.6), box("ce", (W + .4, D + .2, .02), white, (0, -.15, -.03)),
         wall("p1", (.3, y0 + T - .3), (.3, y1 - T), .14, H - .16, inner, [(3.2, 4.2, 0, 2.1)], t=.12),
         wall("p2", (x0, .6), (.24, .6), .14, H - .16, inner, [(3.4, 4.4, 0, 2.1)], t=.12)]
    ush = join(u, "Upper_Walls", ff)
    comp(ush, "wall", "Upper floor walls", tags=["wall"], group="Structure")
    r = [box("ro", (W + 1.5, D + 1.4, .26), roofm, (0, -.15, .16), bevel=.02), box("so", (W + 1.3, D + 1.2, .03), clad, (0, -.15, .02), uv=1.3),
         box("up", (W + .3, D + .1, .10), roofm, (0, -.15, .33), bevel=.02), box("sk", (1.8, 1.2, .16), frame, (2.4, .4, .42), bevel=.02), box("skg", (1.6, 1.0, .02), glass, (2.4, .4, .51))]
    for i in range(3):
        for j in range(2):
            r.append(box("pv", (1.05, 1.7, .04), mat("Solar", "#101a2a", .12, .5), (-3.6 + i * 1.12, -1.2 + j * 1.78, .50), (.14, 0, 0), bevel=.008, seg=1))
    join(r, "Roof_Deck", rf)

    # ------------------------------------------------ doors and windows
    fd = [box("d", (dW - .02, .06, dH - .04), doorm, ((dW - .02) / 2, 0, (dH - .04) / 2), bevel=.006), box("v", (.14, .064, 1.5), glass, (.78, 0, 1.2)),
          tube("h", [(.90, -.045, .75), (.90, -.085, .78), (.90, -.085, 1.42), (.90, -.045, 1.45)], .011, steel, seg=8, sub=3)]
    fd = join(fd, "Front_Door")
    fd.parent = gf
    fd.location = (x0 + 2.71, y0 + .09, .04)
    comp(fd, "door", "Front door", "hinge", (0, 0, 1), 0, 95, tags=["door", "front", "entrance", "main"], group="Doors")
    for i, (a, b, sx) in enumerate(((5.0, 6.45, 1), (6.75, 8.2, -1))):
        w = b - a - .02
        f = .07
        o = join([box("f", (w, .05, f), frame, (w / 2, 0, f / 2)), box("f", (w, .05, f), frame, (w / 2, 0, 2.2 - f / 2)), box("f", (f, .05, 2.2), frame, (f / 2, 0, 1.1)), box("f", (f, .05, 2.2), frame, (w - f / 2, 0, 1.1)),
                  box("g", (w - f, .014, 2.2 - f), glass, (w / 2, 0, 1.1)), box("h", (.02, .05, .3), steel, (w - .035 if sx > 0 else .035, -.03, 1.05), bevel=.004)], f"Patio_Door_{i + 1}")
        o.parent = gf
        o.location = (x0 + a + .01, y0 + .06 + .09 * i, .03)
        comp(o, "door", f"Patio door {'left' if i == 0 else 'right'}", "slide", (sx, 0, 0), 0, 1.35, tags=["door", "patio", "sliding", "left" if i == 0 else "right"], group="Doors")
    def intdoor(nm, label, par, p, ang, tags, z=.03):
        d = join([box("d", (.96, .045, 2.08), white, (.48, 0, 1.04), bevel=.005, seg=1), cyl("k", .022, .13, steel, (.88, 0, 1.0), axis="Y", seg=14, bevel=.004)], nm)
        d.parent = par
        d.location = (*p, z)
        d.rotation_euler[2] = ang
        comp(d, "door", label, "hinge", (0, 0, 1), 0, 88, tags=["door", "inside", *tags], group="Doors")
    intdoor("Living_Door", "Living room door", gf, (-.5, y0 + T + 1.25), math.pi / 2, ["living"])
    intdoor("Kitchen_Door", "Kitchen door", gf, (x0 + T + 2.42, .45), 0, ["kitchen"])
    intdoor("Bedroom_Door", "Bedroom door", ff, (.3, y0 + T - .3 + 3.22), math.pi / 2, ["bedroom"], .15)
    intdoor("Bathroom_Door", "Study door", ff, (x0 + 3.42, .6), 0, ["study"], .15)
    wi = lambda *a: window(*a)
    g01 = 1.19
    wi("Window_G_Hall", (x0 + .605, y0 + .06, .905), g01, g01, 0, frame, glass, gf, "Hall window", ["hall", "ground floor", "front"], "Windows")
    wi("Window_G_Kitchen", (x1 - 1.205 - .0, y1 - .06, 1.055), g01, 1.04, math.pi, frame, glass, gf, "Living rear window", ["living", "ground floor", "rear"], "Windows")
    wi("Window_G_Rear", (x1 - 5.605, y1 - .06, .905), g01, g01, math.pi, frame, glass, gf, "Kitchen rear window", ["kitchen", "ground floor", "rear"], "Windows")
    for k, (nm, lb) in enumerate((("Kitchen", "Kitchen side window"), ("HallSide", "Hall side window"))):
        a = side_g[k][0]
        wi(f"Window_G_{nm}2", (x0 + .06, y1 - T - a - .005, .905), g01, g01, -math.pi / 2, frame, glass, gf, lb, [nm.lower(), "ground floor", "side", "left"], "Windows")
        wi(f"Window_G_Living{k + 1}", (x1 - .06, y0 + T + a + .005, .905), g01, g01, math.pi / 2, frame, glass, gf, f"Living side window {k + 1}", ["living", "ground floor", "side", "right"], "Windows")
    for k, (a, lb) in enumerate(((.9, "Landing"), (3.6, "Landing middle"), (6.3, "Bedroom"))):
        wi(f"Window_U_{k + 1}", (x0 + a + .005, y0 - .24, .905), g01, 1.24, 0, frame, glass, ff, f"{lb} window", [lb.split()[0].lower(), "upper floor", "upstairs", "front"], "Windows")
    for k, (a, lb) in enumerate(((1.4, "Bedroom rear"), (6.4, "Study rear"))):
        wi(f"Window_U_{k + 4}", (x1 - a - .005, y1 - .06, .905), g01, g01, math.pi, frame, glass, ff, f"{lb} window", [lb.split()[0].lower(), "upper floor", "upstairs", "rear"], "Windows")
    wi("Window_U_6", (x0 - .19, y1 - T - 2.605, .905), g01, g01, -math.pi / 2, frame, glass, ff, "Landing side window", ["landing", "upper floor", "upstairs", "left"], "Windows")
    wi("Window_U_7", (x1 + .19, y0 + T - .3 + 2.605, .905), g01, g01, math.pi / 2, frame, glass, ff, "Bedroom side window", ["bedroom", "upper floor", "upstairs", "right"], "Windows")

    # ------------------------------------------------ furniture (merged per room)
    liv = [box("rug", (2.6, 1.9, .02), linen, (2.3, .5, .03), bevel=.005), box("s1", (2.3, .9, .22), fabric, (2.3, 1.7, .28), bevel=.05, seg=3, uv=.5), box("s2", (2.3, .24, .55), fabric, (2.3, 2.08, .55), bevel=.06, seg=3, uv=.5)]
    for s in (-1, 1):
        liv += [box("a", (.22, .9, .40), fabric, (2.3 + s * 1.1, 1.7, .38), bevel=.05, seg=3, uv=.5), box("c", (.92, .72, .16), fabric, (2.3 + s * .48, 1.62, .46), bevel=.05, seg=3, uv=.5)]
    liv += [box("t", (1.1, .6, .04), dark, (2.3, .55, .36), bevel=.012), *[box("l", (.04, .04, .33), dark, (2.3 + sx * .48, .55 + sy * .24, .18)) for sx in (-1, 1) for sy in (-1, 1)],
            box("mu", (.38, 1.7, .4), dark, (-.22, 1.0, .24), bevel=.01), cyl("pot", .16, .34, white, (4.2, 2.9, .2), seg=20, r2=.2, bevel=.01)]
    for k in range(9):
        a = k * .7
        liv.append(tube("lf", [(4.2, 2.9, .35), (4.2 + .12 * math.cos(a), 2.9 + .12 * math.sin(a), .9), (4.2 + .42 * math.cos(a), 2.9 + .42 * math.sin(a), 1.15 + .06 * (k % 3))], .018, leaf, seg=4, sub=3))
    liv = join(liv, "Living_Furniture", gf)
    comp(liv, "furniture", "Living room furniture", tags=["sofa", "living", "furniture"], group="Furniture")
    kit = [box("b", (.62, 2.4, .86), white, (x0 + .55, 2.0, .47), bevel=.01), box("wt", (.66, 2.44, .04), conc, (x0 + .55, 2.0, .92), bevel=.006), box("wu", (.36, 1.0, .7), white, (x0 + .42, 1.35, 1.85), bevel=.008),
           box("fr", (.68, .7, 1.95), steel, (x0 + .58, .95 - .08, 1.0), bevel=.02), box("is", (.8, 1.6, .86), dark, (-2.55, 2.2, .47), bevel=.01), box("it", (.9, 1.7, .04), conc, (-2.55, 2.2, .92), bevel=.006)]
    for y in (1.8, 2.6):
        kit += [cyl("st", .17, .05, dark, (-1.75, y, .66), seg=20, bevel=.01), cyl("sl", .02, .62, steel, (-1.75, y, .34), seg=8), cyl("sb", .16, .02, steel, (-1.75, y, .035), seg=20)]
    kit += [box("cs", (1.2, .36, .8), dark, (-3.2, .2, .44), bevel=.01)]
    comp(join(kit, "Kitchen_Units", gf), "furniture", "Kitchen units", tags=["kitchen", "furniture"], group="Furniture")
    bed = [box("bb", (1.7, 2.1, .28), dark, (2.9, 2.0, .30), bevel=.02), box("m", (1.6, 2.0, .22), linen, (2.9, 2.0, .54), bevel=.06, seg=3), box("d", (1.66, 1.35, .10), fabric, (2.9, 1.65, .64), bevel=.045, seg=3, uv=.5), box("hb", (1.8, .08, .9), dark, (2.9, 3.1, .6), bevel=.02),
           *[box("p", (.66, .42, .14), linen, (2.9 + s * .4, 2.72, .72), (.2, 0, 0), bevel=.06, seg=3) for s in (-1, 1)], *[box("n", (.45, .4, .45), dark, (2.9 + s * 1.15, 2.85, .37), bevel=.01) for s in (-1, 1)],
           box("w", (.6, 2.0, 2.1), white, (4.3 + .15, -2.2, 1.2), bevel=.01), box("rg", (2.6, 1.8, .02), linen, (2.7, -1.4, .15), bevel=.004)]
    comp(join(bed, "Bedroom_Furniture", ff), "furniture", "Bedroom furniture", tags=["bed", "bedroom", "furniture"], group="Furniture")
    st = [box("dk", (1.6, .7, .04), dark, (-3.2, 2.85, .88), bevel=.008), *[box("l", (.05, .6, .74), dark, (-3.2 + s * .74, 2.85, .5)) for s in (-1, 1)], box("mo", (.6, .03, .36), frame, (-3.2, 3.02, 1.16), bevel=.01),
          box("sc", (.46, .46, .08), fabric, (-3.2, 2.15, .62), bevel=.03, uv=.5), box("sbk", (.44, .07, .5), fabric, (-3.2, 1.93, .92), bevel=.03, uv=.5), cyl("sg", .03, .45, steel, (-3.2, 2.15, .36), seg=10),
          box("bk", (.32, 1.6, 1.9), dark, (x0 + .05, 2.2, 1.1), bevel=.01), box("bn", (1.5, .45, .42), fabric, (-3.0, -2.7, .36), bevel=.04, uv=.5)]
    comp(join(st, "Study_Furniture", ff), "furniture", "Study furniture", tags=["desk", "study", "furniture"], group="Furniture")
    t = box("Television", (.04, 1.35, .78), tv, (-.38, 1.0, 1.15), parent=gf, bevel=.008)
    light(t, "screen", "Television", "#7db4dc", 1.8, dict(type="point", intensity=.8, distance=3, offset=(.4, 0, 0)), ["tv", "television", "screen", "living"], "Lights")

    # ------------------------------------------------ lights, one real lamp per room
    def pendant(nm, label, par, p, tags, z=2.0):
        o = join([lathe("s", [(.02, .16), (.06, .15), (.20, .0), (.19, 0), (.05, .13), (.0, .14)], shade_m, seg=28), cyl("c", .006, H - z - .2, frame, (0, 0, .16 + (H - z - .2) / 2), seg=6), lathe("b", [(0, .02), (.045, .06), (.03, .11), (0, .12)], shade_m, seg=14)], nm)
        o.parent = par
        o.location = (*p, z)
        light(o, "lamp", label, "#ffd2a0", 5, dict(type="point", intensity=9, distance=6.5, offset=(0, 0, -.12)), ["light", "lamp", "room light", *tags], "Lights")
    pendant("Light_Living", "Living room light", gf, (2.3, .6), ["living", "ground floor", "downstairs"])
    pendant("Light_Kitchen", "Kitchen light", gf, (-2.55, 2.2), ["kitchen", "ground floor", "downstairs"], 1.85)
    pendant("Light_Hall", "Hall light", gf, (-2.2, -1.6), ["hall", "ground floor", "downstairs"], 2.1)
    pendant("Light_Bedroom", "Bedroom light", ff, (2.7, .2), ["bedroom", "upper floor", "upstairs"], 2.05)
    pendant("Light_Study", "Study light", ff, (-2.6, 2.0), ["study", "upper floor", "upstairs"], 2.05)
    pendant("Light_Landing", "Landing light", ff, (-2.4, -1.6), ["landing", "upper floor", "upstairs"], 2.05)
    pl = join([box("b", (.10, .10, .26), frame, (0, 0, 0), bevel=.01), box("g", (.105, .105, .12), shade_m, (0, 0, -.03), bevel=.008)], "Light_Porch")
    pl.parent = gf
    pl.location = (-.75, y0 - .06, 1.85)
    light(pl, "lamp", "Porch light", "#ffc98c", 8, dict(type="point", intensity=5, distance=5, offset=(0, -.18, 0)), ["light", "lamp", "porch", "outside", "entrance"], "Lights")

    ins = lambda p, t: {"position": axis_to_gltf(p), "target": axis_to_gltf(t), "inside": True}
    export("house", {"title": "Two-storey house", "category": "building", "front": [0, 0, 1],
                     "views": {"Living room": ins((.1, -3.0, 1.6), (2.6, 1.6, .9)), "Kitchen": ins((-.8, .8, 1.65), (-3.6, 2.4, 1.0)), "Hall": ins((-.85, -3.0, 1.6), (-3.4, .2, 1.2)),
                               "Bedroom": ins((.75, -2.9, H + 1.7), (3.2, 2.2, H + .8)), "Study": ins((-.1, .9, H + 1.65), (-3.6, 2.7, H + 1.0))}})


if __name__ == "__main__":
    build()
    if "--still" in sys.argv:
        preview("/tmp/house1.png", (-9.5, -15, 6.5), (0, 0, 2.3), 48)
        bpy.data.objects["First_Floor"].location.z += 3.4
        bpy.data.objects["Roof_Assembly"].location.z += 6.2
        preview("/tmp/house2.png", (-10, -17, 13), (0, 0, 4.2), 42)
