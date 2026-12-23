"""Walnut sideboard: three drawers with contents, two cupboard doors, a tambour-style lamp and a dimmable lamp."""
import math
import sys
import numpy as np
import bpy
from lib import *


def build():
    reset()
    wt = tex_wood("walnut", "#93623d", "#5b3720", rings=7)
    walnut = mat("Walnut", "#7d5233", .42, tex=wt, editable=True, label="Carcass")
    front = mat("Fronts", "#8a5b38", .40, tex=wt, editable=True, label="Drawer and door fronts")
    birch = mat("Birch ply", "#dcc4a0", .6, tex=tex_wood("birch", "#e6d1b0", "#cfb48c", rings=5, seed=7), editable=True, label="Drawer boxes")
    brass = mat("Brass", "#c29a55", .24, 1, editable=True, label="Handles and feet")
    felt = mat("Felt", "#3f5a52", 1, tex=tex_weave("felt", "#4a685f", n=64), editable=True, label="Drawer lining")
    paper = mat("Paper", "#efe9dc", .9)
    b1, b2, b3 = mat("Book red", "#a8442f", .7), mat("Book blue", "#2e4a62", .7), mat("Book ochre", "#c89a3c", .7)
    cer = mat("Ceramic", "#e6ddd0", .35, coat=.5, editable=True, label="Vase")
    twig = mat("Dried stems", "#a98d5e", .9)
    shade_m = mat("Lamp shade", "#f2e3c9", .8, 0, emit="#ffcf94", emit_strength=.0001, double=True)
    steel = mat("Runner steel", "#a9adaf", .35, 1)
    root = empty("Sideboard")
    W, D, H, t, z0 = 1.60, .46, .62, .022, .17
    g = (.6, 0)
    wood = lambda n, s, p, gr=0, m=walnut, b=.0025: box(n, s, m, p, bevel=b, uv=(.6, gr))
    zc = z0 + H / 2
    parts = [wood("top", (W, D, t), (0, 0, z0 + H - t / 2)), wood("bot", (W, D, t), (0, 0, z0 + t / 2)), wood("l", (t, D, H - 2 * t), (-W / 2 + t / 2, 0, zc), 2), wood("r", (t, D, H - 2 * t), (W / 2 - t / 2, 0, zc), 2),
             wood("d1", (t, D - .03, H - 2 * t), (-.262, .012, zc), 2), wood("d2", (t, D - .03, H - 2 * t), (.262, .012, zc), 2), wood("bk", (W - 2 * t, .008, H - 2 * t), (0, D / 2 - .012, zc)),
             wood("s1", (.49, D - .06, .016), (-.523, .012, zc - .03)), wood("s2", (.49, D - .06, .016), (.523, .012, zc - .03))]
    for sx in (-1, 1):
        for sy in (-1, 1):
            lg = lathe("lg", [(0, 0), (.009, 0), (.011, .006), (.018, z0 - .012), (.022, z0 - .004), (0, z0)], walnut, (sx * (W / 2 - .12), sy * (D / 2 - .07), 0), (sy * .13, -sx * .13, 0), seg=20)
            parts += [lg, lathe("ft", [(0, -.001), (.0105, -.001), (.0145, .045), (.0, .045)], brass, (sx * (W / 2 - .12), sy * (D / 2 - .07), 0), (sy * .13, -sx * .13, 0), seg=20)]
    # contents of the cupboards
    def books(x, z, items, y=-.02):
        for w, h, m in items:
            parts.append(box("bk", (w, .16, h), m, (x + w / 2, y, z + h / 2), bevel=.002, seg=1))
            parts.append(box("pg", (w - .008, .152, h - .008), paper, (x + w / 2, y + .006, z + h / 2 + .001)))
            x += w + .002
    books(-.74, zc - .021, [(.03, .20, b1), (.022, .18, b2), (.036, .21, b3), (.026, .19, b2), (.03, .17, b1), (.02, .2, paper)])
    books(.34, z0 + t, [(.034, .21, b2), (.028, .19, b3), (.03, .2, b1), (.024, .18, b2)])
    for i, (r, h) in enumerate(((.085, .012), (.08, .012), (.075, .012), (.07, .012))):
        parts.append(lathe("pl", [(0, 0), (r * .6, 0), (r, h * 1.6), (r - .004, h * 1.6), (r * .58, .005), (0, .005)], cer, (-.60, 0, z0 + t + i * .012), seg=32))
    parts.append(lathe("bw", [(0, 0), (.035, 0), (.075, .06), (.071, .06), (.033, .006), (0, .006)], cer, (.56, 0, zc - .02), seg=36))
    comp(join(parts, "Carcass", root), "frame", "Carcass", tags=["body", "frame", "cabinet"], group="Structure")

    # drawers. closed fronts sit proud of the carcass by 1 mm gaps
    dh = (H - 2 * t - .004 * 4) / 3
    dw = .524 - t - .008
    names = ["Top", "Middle", "Bottom"]
    for i in range(3):
        z = z0 + H - t - .004 - dh / 2 - i * (dh + .004)
        fy = -D / 2 + .010
        p = [box("f", (dw, .020, dh), front, (0, 0, 0), bevel=.002, uv=(.6, 0)), box("s", (.012, .36, dh - .05), birch, (-dw / 2 + .018, .19, -.008), uv=(.5, 1)), box("s", (.012, .36, dh - .05), birch, (dw / 2 - .018, .19, -.008), uv=(.5, 1)),
             box("b", (dw - .036, .012, dh - .05), birch, (0, .364, -.008), uv=(.5, 0)), box("fl", (dw - .04, .35, .006), felt, (0, .19, -dh / 2 + .022), uv=.4),
             box("ru", (.008, .34, .012), steel, (-dw / 2 + .007, .19, -.02)), box("ru", (.008, .34, .012), steel, (dw / 2 - .007, .19, -.02)),
             cyl("h", .0055, .16, brass, (0, -.034, .012), axis="X", seg=16, bevel=.0015), cyl("h1", .004, .026, brass, (-.06, -.022, .012), axis="Y", seg=12), cyl("h2", .004, .026, brass, (.06, -.022, .012), axis="Y", seg=12)]
        zf = -dh / 2 + .026
        if i == 0:
            p += [box("nb", (.13, .18, .014), b2, (-.12, .17, zf + .007), (0, 0, .15), bevel=.003), box("nb", (.11, .15, .012), b3, (-.11, .17, zf + .021), (0, 0, -.1), bevel=.003), cyl("pn", .0045, .15, brass, (.06, .16, zf + .005), (0, 0, .5), axis="Y", seg=10), cyl("pn", .0045, .14, b1, (.10, .17, zf + .005), (0, 0, .3), axis="Y", seg=10)]
        elif i == 1:
            p += [box("cl", (.17, .22, .025), m, (-.11 + k * .20, .18, zf + .013 + j * .026), bevel=.010, seg=3) for k in range(2) for j, m in enumerate((paper, b1 if k else b2, paper))]
        else:
            p += [box("bx", (.18, .24, .09), b3, (-.12, .19, zf + .045), bevel=.004), box("bx", (.184, .244, .02), paper, (-.12, .19, zf + .092), bevel=.004), cyl("jr", .045, .08, cer, (.10, .15, zf + .04), seg=28, bevel=.006), cyl("jr", .035, .06, brass, (.15, .26, zf + .03), seg=28, bevel=.004)]
        o = join(p, f"Drawer_{i + 1}", root)
        o.location = (0, fy, z)
        comp(o, "drawer", f"{names[i]} drawer", "slide", (0, -1, 0), 0, .31, tags=["drawer", names[i].lower(), ["first", "second", "third"][i]], group="Drawers", index=i + 1)
    for s, sd in ((-1, "left"), (1, "right")):
        w = W / 2 - .262 - t / 2 - t - .006
        h = H - 2 * t - .008
        p = [box("d", (w, .020, h), front, (-s * w / 2, 0, 0), bevel=.002, uv=(.6, 2))]
        for k in range(int(w / .022)):       # reeded front
            p.append(cyl("re", .0085, h - .012, front, (-s * (.013 + k * .022), -.010, 0), seg=8))
            box_uv(p[-1], (.6, 2))
        p += [cyl("kb", .013, .02, brass, (-s * (w - .035), -.026, .02), axis="Y", seg=24, bevel=.004), box("hg", (.03, .02, .05), steel, (-s * .02, .02, .18)), box("hg", (.03, .02, .05), steel, (-s * .02, .02, -.18))]
        o = join(p, f"Cupboard_Door_{sd.title()}", root)
        o.location = (s * (W / 2 - t - .003), -D / 2 + .010, zc)
        comp(o, "door", f"{sd.title()} cupboard door", "hinge", (0, 0, s), 0, 108, tags=["door", "cupboard", sd], group="Doors")
    # vase
    v = [lathe("v", [(0, 0), (.045, 0), (.075, .05), (.082, .11), (.06, .18), (.026, .225), (.024, .25), (.034, .268), (.030, .268), (.020, .25), (.022, .225), (0, .20)], cer, seg=48)]
    rng = np.random.default_rng(3)
    for k in range(11):
        a, l = rng.random() * 6.28, .30 + rng.random() * .22
        e = (.13 * math.cos(a) * l / .4, .10 * math.sin(a) * l / .4, .24 + l)
        v.append(tube("st", [(0, 0, .2), (e[0] * .3, e[1] * .3, .24 + l * .5), e], .0016, twig, seg=4, sub=3))
        v.append(lathe("hd", [(0, -.035), (.007, -.02), (.0085, .0), (.005, .03), (0, .045)], twig, e, (rng.random() - .5, rng.random() - .5, 0), seg=7))
    v = join(v, "Vase", root)
    v.location = (-.50, .02, z0 + H)
    comp(v, "decor", "Vase", "spin", (0, 0, 1), tags=["vase", "flowers"], group="Accessories", rpm=8)
    # lamp: body turns nothing, shade tilts, bulb switches
    lb = join([lathe("b", [(0, 0), (.075, 0), (.078, .006), (.075, .014), (.012, .02), (.0085, .03), (.0085, .30), (0, .30)], brass, seg=48)], "Lamp_Base", root)
    lb.location = (.50, .02, z0 + H)
    comp(lb, "decor", "Lamp stand", tags=["lamp", "stand"], group="Accessories")
    sh = join([lathe("s", [(.012, .115), (.055, .108), (.095, .07), (.118, 0), (.115, 0), (.092, .068), (.053, .104), (.012, .111)], brass, seg=56), lathe("bl", [(0, .015), (.022, .024), (.03, .045), (.018, .08), (0, .09)], shade_m, seg=24)], "Lamp_Shade", lb)
    sh.location = (0, 0, .285)
    light(sh, "lamp", "Table lamp", "#ffc98a", 9, dict(type="spot", intensity=5, distance=3, angle=62, penumbra=.8, dir=(0, 0, -1), offset=(0, 0, .03)), ["lamp", "light", "table lamp"], "Lights", joint={"type": "hinge", "axis": axis_to_gltf((1, 0, 0)), "min": -35, "max": 35})
    export("cabinet", {"title": "Walnut sideboard", "category": "furniture", "front": [0, 0, 1], "views": {}})


if __name__ == "__main__":
    build()
    if "--still" in sys.argv:
        for n, d in (("Drawer_1", .10), ("Drawer_2", .24)):
            bpy.data.objects[n].location.y -= d
        bpy.data.objects["Cupboard_Door_Left"].rotation_euler[2] = -1.5
        preview("/tmp/cab.png", (-1.3, -3.0, 1.45), (0, 0, .5), 50)
