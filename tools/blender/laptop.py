"""14-inch laptop: hinged lid, live display, removable bottom cover, real internals behind it."""
import math
import sys
import numpy as np
import bpy
from lib import *


def rrect(w, h, r, n=8, cx=0, cy=0):
    return [(cx + sx * (w / 2 - r) + r * math.cos(a), cy + sy * (h / 2 - r) + r * math.sin(a))
            for sx, sy, a0 in ((1, 1, 0), (-1, 1, math.pi / 2), (-1, -1, math.pi), (1, -1, 3 * math.pi / 2)) for a in np.linspace(a0, a0 + math.pi / 2, n)]


def screen_tex():
    """A calm wallpaper, drawn at build time."""
    from PIL import Image, ImageDraw
    w, h = 1024, 640
    y, x = np.mgrid[0:h, 0:w] / np.array([h, w])[:, None, None]
    img = mix(hexf("#f3c9a0"), hexf("#c4573f"), np.clip(y * 1.15, 0, 1))
    img = img * (1 - .0 * x[..., None])
    sun = np.hypot((x - .66) * 1.6, y - .40)
    img = np.where((sun < .17)[..., None], hexf("#fbeed8"), img)
    for i, (c, b, a, f, p) in enumerate((("#a83f38", .60, .07, 2.1, .3), ("#74303a", .70, .06, 3.0, 1.7), ("#42222f", .81, .05, 4.2, .2), ("#231722", .92, .03, 6.0, 2.4))):
        ridge = b - a * np.sin(x * f * math.pi + p) - .02 * np.sin(x * f * 9 + p * 3)
        img = np.where((y > ridge)[..., None], hexf(c), img)
    im = Image.fromarray((img * 255).astype(np.uint8))
    d = ImageDraw.Draw(im, "RGBA")
    d.rounded_rectangle((372, 578, 652, 622), 14, fill=(255, 255, 255, 60))
    for k, c in enumerate(("#f4efe6", "#e2583e", "#2f5d62", "#e9b44c", "#7a8b8f", "#f4efe6")):
        d.rounded_rectangle((384 + k * 44, 584, 416 + k * 44, 616), 8, fill=c)
    os.makedirs(TEX, exist_ok=True)
    p = os.path.abspath(os.path.join(TEX, "wallpaper.png"))
    im.save(p)
    return p


def build():
    reset()
    alu = mat("Aluminium", "#b9bdc0", .34, 1, editable=True, label="Case")
    dark = mat("Bezel", "#0a0b0c", .22, 0, coat=.6)
    keym = mat("Keycaps", "#191b1d", .55, 0, editable=True, label="Keys")
    well = mat("Key well", "#0f1011", .7)
    rubber = mat("Rubber", "#17181a", .9)
    pcb = mat("Circuit board", "#17382e", .5, .1)
    chip = mat("Chip", "#141517", .35, .2)
    batt = mat("Battery", "#1d1e21", .5)
    lab = mat("Label", "#d8d8d2", .6)
    copper = mat("Heat pipe", "#c0764a", .28, 1)
    fanm = mat("Fan", "#26282b", .5)
    gold = mat("Contacts", "#c9a24e", .3, 1)
    tp = mat("Trackpad", "#aeb2b5", .28, 1, editable=True, label="Trackpad")
    scr = mat("Display panel", "#050506", .12, 0, emit="#ffffff", emit_strength=.0001)
    nt = scr.node_tree
    bs = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    im = nt.nodes.new("ShaderNodeTexImage")
    im.image = bpy.data.images.load(screen_tex())
    nt.links.new(im.outputs[0], bs.inputs["Emission Color"])
    kb = mat("Key backlight", "#101112", .6, 0, emit="#f4f0e6", emit_strength=.0001)
    led = mat("Status LED", "#2a3a30", .3, 0, emit="#8dffb0", emit_strength=.0001)
    # Built at 10x so web depth buffers stay comfortable: 1 unit = 10 cm
    root = empty("Laptop")
    W, D, hB = 3.12, 2.20, .11
    zt = .16
    # mid frame: rim + top deck with keyboard well
    deck = prism("deck", rrect(W, D, .11), .022, alu, "XY", (0, 0, zt - .011), bevel=.004, holes=[rrect(2.74, 1.02, .03, 4, 0, .33)[::-1]])
    rim = prism("rim", rrect(W, D, .11), hB - .02, alu, "XY", (0, 0, zt - .022 - (hB - .02) / 2), bevel=0, holes=[rrect(W - .07, D - .07, .08)[::-1]])
    p = [deck, rim, box("well", (2.76, 1.04, .008), kb, (0, .33, zt - .030)), box("tpb", (1.34, .82, .006), well, (0, -.655, zt + .0005)),]
    for s in (-1, 1):       # ports
        for k, (y, w) in enumerate(((.72, .10), (.52, .10), (.28, .16))):
            p.append(box("pt", (.012, w, .034), well, (s * (W / 2 - .002), y, zt - .06), bevel=.004))
    for k in range(34):     # speaker slots
        for s in (-1, 1):
            p.append(box("sp", (.018, .006, .001), well, (s * 1.462, -.12 + k * .0265, zt + .0004)))
    body = join(p, "Base", root)
    comp(body, "frame", "Base and keyboard deck", tags=["base", "body", "case", "deck"], group="Case")
    # keyboard: one key mesh instanced per width, joined to a single draw call
    rows = [([1] * 14, .115), ([1] * 13 + [1.5], .185), ([1.5] + [1] * 13, .185), ([1.8] + [1] * 11 + [1.75], .185), ([2.3] + [1] * 10 + [2.3], .185), ([1, 1, 1, 1.25, 5.1, 1.25, 1, 1, 1, 1], .185)]
    ks, y = [], .33 + .51 - .012
    for ws, kh in rows:
        gap = .024
        un = (2.70 - gap * (len(ws) - 1)) / sum(ws)
        x = -1.35
        for w in ws:
            ks.append(box("k", (w * un, kh - gap, .020), keym, (x + w * un / 2, y - kh / 2, zt - .006), bevel=.006, seg=1))
            x += w * un + gap
        y -= kh - .024 + .0145
    keys = join(ks, "Keyboard", root)
    comp(keys, "keyboard", "Keyboard", tags=["keys", "keyboard"], group="Case")
    bl = box("Keyboard_Backlight", (2.72, 1.0, .004), kb, (0, .33, zt - .023), parent=root)
    light(bl, "light", "Keyboard backlight", "#f6efe0", 1.6, None, ["backlight", "keyboard", "light"], "Display")
    t = prism("Trackpad", rrect(1.32, .80, .03, 5), .008, tp, "XY", (0, -.655, zt + .001), parent=root, bevel=.002)
    comp(t, "button", "Trackpad", tags=["trackpad", "touchpad"], group="Case")
    # ---- lid: origin on the hinge line, modelled closed-to-open around X
    lid = [prism("sh", rrect(W, D, .11), .045, alu, "XY", (0, -D / 2, .0225), bevel=.008), prism("bz", rrect(W - .03, D - .03, .10), .008, dark, "XY", (0, -D / 2, -.002), bevel=.002),
           cyl("cam", .012, .002, chip, (0, -D + .055, -.0068), seg=16), prism("lg", rrect(.30, .30, .09), .003, dark, "XY", (0, -D / 2, .0455))]
    lid = join(lid, "Lid", root)
    lid.location = (0, D / 2 - .02, zt + .012)
    comp(lid, "lid", "Lid", "hinge", (-1, 0, 0), 0, 125, tags=["lid", "screen lid", "laptop"], group="Case", rest=108)
    s = prism("Display", rrect(2.98, 1.90, .05, 5), .002, scr, "XY", (0, -D / 2 - .0, -.0068), parent=lid, smooth=False)
    me = s.data
    uv = me.uv_layers.new(name="UVMap")
    for lp in me.loops:
        c = me.vertices[lp.vertex_index].co
        uv.data[lp.index].uv = (c.x / 2.98 + .5, .5 - c.y / 1.90)
    light(s, "screen", "Display", "#ffffff", 1.35, dict(type="point", intensity=.22, distance=5, offset=(0, 0, -.8), color="#f2a27c"), ["screen", "display", "monitor"], "Display", on=True, useMap=True)
    hg = join([cyl("h", .035, .5, dark, (sx * .95, D / 2 - .02, zt - .004), axis="X", seg=20) for sx in (-1, 1)], "Hinges", root)
    comp(hg, "frame", "Hinges", tags=["hinge"], group="Case")
    # ---- internals
    zi = zt - .10
    m = [prism("mb", [(-1.30, .25), (1.30, .25), (1.30, 1.0), (.55, 1.0), (.45, .82), (-.45, .82), (-.55, 1.0), (-1.30, 1.0)], .010, pcb, "XY", (0, 0, zi + .03))]
    rng = np.random.default_rng(2)
    zb = zi + .024
    m += [box("soc", (.30, .30, .016), chip, (0, .53, zb - .008), bevel=.004), box("m1", (.18, .12, .014), chip, (.34, .60, zb - .007), bevel=.003), box("m2", (.18, .12, .014), chip, (.34, .44, zb - .007), bevel=.003), box("ssd", (.52, .15, .014), chip, (-.38, .34, zb - .008), bevel=.003), box("sl", (.34, .10, .001), lab, (-.38, .34, zb - .0155)), box("wf", (.16, .20, .012), lab, (.42, .30, zb - .006), bevel=.003)]
    for k in range(70):
        x, y = rng.uniform(-.62, .62), rng.uniform(.28, .80)
        if abs(x) < .2 and .35 < y < .72:
            continue
        m.append(box("cp", (rng.uniform(.012, .035), rng.uniform(.010, .022), .010), gold if k % 5 == 0 else chip, (x, y, zb - .004)))
    m += [tube("hp", [(-.95, .86, zb - .020), (-.40, .72, zb - .022), (0, .56, zb - .022), (.40, .72, zb - .022), (.95, .86, zb - .020)], .018, copper, seg=8), box("hs", (.24, .24, .010), copper, (0, .53, zb - .020), bevel=.003)]
    for sx in (-1, 1):
        m += [box("fin", (.004, .10, .05), copper, (sx * (.74 + k * .019), 1.01, zi + .005)) for k in range(23)]
        m.append(lathe("fh", [(.262, -.022), (.27, -.02), (.27, .022), (.262, .022)], fanm, (sx * .95, .66, zi), seg=40))
        m.append(cyl("fp", .27, .004, fanm, (sx * .95, .66, zi + .024), seg=40))
    comp(join(m, "Mainboard", root), "board", "Mainboard and heat pipe", tags=["mainboard", "motherboard", "cpu", "chip", "internal"], group="Internals", internal=True)
    for sx, sd in ((-1, "right"), (1, "left")):       # seen from the front of the machine
        f = [cyl("h", .075, .036, fanm, seg=28, bevel=.004)]
        for k in range(27):
            a = k * 2 * math.pi / 27
            f.append(box("bl", (.165, .005, .034), fanm, (.155 * math.cos(a), .155 * math.sin(a), 0), (0, 0, a + .5)))
        f.append(cyl("l", .055, .001, lab, (0, 0, -.0185), seg=24))
        o = join(f, f"Fan_{'Left' if sx < 0 else 'Right'}", root)
        o.location = (sx * .95, .66, zi)
        sdn = "left" if sx < 0 else "right"
        comp(o, "fan", f"{sdn.title()} fan", "spin", (0, 0, 1), tags=["fan", "cooling", "internal", sdn], group="Internals", rpm=420, internal=True)
    b = []
    for x, w in ((-.92, .82), (0, .92), (.92, .82)):
        b += [box("c", (w, .92, .058), batt, (x, -.40, zi + .004), bevel=.014, seg=3), box("l", (w * .55, .28, .001), lab, (x, -.36, zi - .0255))]
    b.append(tube("cb", [(.1, .07, zi), (.12, .18, zi - .01), (.16, .27, zi + .01)], .012, mat("Cable", "#b8402e", .5), seg=6, sub=3))
    comp(join(b, "Battery_Pack", root), "battery", "Battery", tags=["battery", "internal"], group="Internals", internal=True)
    # ---- bottom cover: drops away along its screw axis
    bt = [prism("bc", rrect(W - .012, D - .012, .105), .016, alu, "XY", (0, 0, 0), bevel=.004)]
    for x in (-1.3, 1.3):
        for y in (-.88, .88):
            bt.append(cyl("ft", .10, .022, rubber, (x, y, -.017), seg=28, bevel=.006))
    for x in (-1.42, 0, 1.42):
        for y in (-1.0, 1.0):
            bt.append(cyl("sc", .020, .004, chip, (x, y, -.009), seg=12))
    for k in range(30):
        bt.append(box("vn", (.012, .22, .001), well, (-.52 + k * .036, .66, -.0084)))
    o = join(bt, "Bottom_Cover", root)
    o.location = (0, 0, zt - .112)
    comp(o, "cover", "Bottom cover", "slide", (0, 0, -1), 0, .95, tags=["bottom", "cover", "panel", "back panel", "access panel"], group="Case", access=True, lift=True)
    d = box("Status_LED", (.05, .006, .010), led, (1.30, -D / 2 - .001, zt - .055), parent=root)
    light(d, "light", "Status light", "#8dffb0", 6, None, ["led", "status", "light"], "Display")
    export("laptop", {"title": "14-inch laptop", "category": "electronics", "front": [0, 0, 1], "unit": .1, "views": {"Underside": {"position": [2.4, -3.2, 3.0], "target": [0, 0, 0]}}})


if __name__ == "__main__":
    build()
    if "--still" in sys.argv:
        o = bpy.data.objects
        o["Lid"].rotation_euler[0] = -math.radians(108)
        preview("/tmp/lap1.png", (2.4, -5.2, 2.9), (0, .1, .55), 52)
        o["Bottom_Cover"].location.z -= 5
        o["Lid"].rotation_euler[0] = 0
        preview("/tmp/lap2.png", (1.4, -2.6, -4.4), (0, 0, 0), 52)
