"""Drift-Simulator – Rally-Auto für Blender, vollständig aus diesem Skript gebaut.

Aufruf (Blender im Hintergrund, aus dem Projektordner):
  /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python blender/rally.py -- [render]

Schreibt models/rally.glb (fürs Spiel) und blender/rally.blend (zum Anschauen und Ändern in Blender).
Mit «render» zusätzlich Ansichten als PNG nach blender/render/, mit «schoen» drei grosse Bilder mit Himmelslicht.

Achsen wie im Spiel: Blender +x = vorn, +z = oben, −y = rechts. Ursprung: Mitte zwischen den Achsen, auf dem Boden.
Radstand 2.6 m, Spur 1.72 m (Radmitte ±0.86 m), Radmitte 0.34 m hoch: Das Spiel setzt die Räder selbst dorthin.
Aufbau, den das Spiel erwartet (js/cars.js):
  «Karosserie»  alles, was federt (Kinder dieses Objekts)
  «Rad»         ein Rad im Ursprung, Achse entlang y, Aussenseite nach −y; dreht sich im Spiel
  «Nabe»        Bremssattel im Ursprung, dreht nicht mit, lenkt mit
  Material «Ruecklicht» wird im Spiel durch das Bremslicht ersetzt.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
TAU = 2 * math.pi

bpy.ops.wm.read_factory_settings(use_empty=True)
COL = bpy.context.collection


# ---------------------------------------------------------------- Materialien
MATS = {}
def mat(name, rgb, rough=0.5, metal=0.0, coat=0.0, emit=None, alpha=1.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.05
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = 1.0
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        try:
            m.surface_render_method = 'BLENDED'
        except AttributeError:
            m.blend_method = 'BLEND'
    MATS[name] = m
    return m

def srgb(h):
    """Farbe als #rrggbb, umgerechnet in lineare Werte wie Blender sie will."""
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


# ---------------------------------------------------------------- Netze
def obj(name, bm, material, parent=None, smooth=35, recalc=True):
    me = bpy.data.meshes.new(name)
    if recalc:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth is not None
    if smooth is not None:
        try:
            me.set_sharpness_by_angle(angle=math.radians(smooth))
        except AttributeError:
            pass
    me.materials.append(material)
    o = bpy.data.objects.new(name, me)
    COL.objects.link(o)
    if parent:
        o.parent = parent
    return o

def empty(name, parent=None):
    o = bpy.data.objects.new(name, None)
    COL.objects.link(o)
    if parent:
        o.parent = parent
    return o

def revolve(prof, segs=48, angle=TAU, start=0.0, closed=False):
    """Profil aus Punkten (Radius, y) um die Achse y drehen. Rundum, wenn angle = 2π. closed: Profil ist ein Ring,
    dann werden bei einem Teilbogen auch die beiden Enden geschlossen."""
    bm = bmesh.new()
    vs = [bm.verts.new((r * math.cos(start), y, r * math.sin(start))) for r, y in prof]
    es = [bm.edges.new((vs[i], vs[i + 1])) for i in range(len(vs) - 1)]
    if closed:
        es.append(bm.edges.new((vs[-1], vs[0])))
    full = abs(angle - TAU) < 1e-6
    bmesh.ops.spin(bm, geom=vs + es, cent=(0, 0, 0), axis=(0, 1, 0), angle=-angle, steps=segs, use_merge=full)
    if full:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    elif closed:
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    return bm

def boxmesh(bm, corners):
    """Quader aus acht Ecken: unten vier (gegen den Uhrzeigersinn), dann oben vier."""
    v = [bm.verts.new(c) for c in corners]
    for f in ((0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)):
        bm.faces.new([v[i] for i in f])
    return bm

def cylinder(r, y0, y1, segs=24, x=0.0, z=0.0, r1=None):
    """Zylinder entlang y, Mitte bei (x, z)."""
    bm = revolve([(0.0, y0), (r, y0), (r1 if r1 is not None else r, y1), (0.0, y1)], segs)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(x, 0, z))
    return bm


# ---------------------------------------------------------------- Rad und Nabe
R_TIRE = 0.34

def build_wheel():
    rubber = mat('Reifen', srgb('#141416'), 0.92)
    rim = mat('Felge', srgb('#f2f2ee'), 0.32, 0.0, 0.6)
    nut = mat('Mutter', srgb('#c8ccd2'), 0.25, 1.0)
    disc = mat('Bremsscheibe', srgb('#8d9096'), 0.38, 1.0)
    dark = mat('Dunkel', srgb('#1b1c1f'), 0.6)

    rad = empty('Rad')
    # Reifen: Flanke, Schulter, Lauffläche mit zwei Längsrillen
    w, R, rb = 0.125, R_TIRE - 0.010, 0.236
    prof = [(rb, -w + 0.012), (rb + 0.012, -w), (0.300, -w - 0.004), (R - 0.012, -w + 0.006), (R - 0.002, -w + 0.022),
            (R, -0.050), (R - 0.010, -0.046), (R - 0.010, -0.030), (R, -0.026),
            (R, 0.026), (R - 0.010, 0.030), (R - 0.010, 0.046), (R, 0.050),
            (R - 0.002, w - 0.022), (R - 0.012, w - 0.006), (0.300, w + 0.004), (rb + 0.012, w), (rb, w - 0.012)]
    obj('Reifen', revolve(prof, 64), rubber, rad, 50)
    # Profilblöcke: drei Reihen, versetzt
    bm = bmesh.new()
    n = 44
    for row, (y0, y1, shift) in enumerate(((-0.106, -0.054, 0.0), (-0.022, 0.022, 0.5), (0.054, 0.106, 0.0))):
        for k in range(n):
            a0 = (k + shift) / n * TAU + 0.012
            a1 = a0 + TAU / n * 0.72
            corners = []
            for rr in (R - 0.002, R + 0.010):
                for a, y in ((a0, y0), (a1, y0), (a1, y1), (a0, y1)):
                    corners.append((rr * math.cos(a), y, rr * math.sin(a)))
            boxmesh(bm, corners)
    obj('Profil', bm, rubber, rad, 30)

    # Felge: Bett, Horn aussen, Speichenstern mit Schüssel, Nabe, fünf Muttern
    prof = [(0.214, 0.112), (0.226, 0.118), (0.232, 0.104), (0.218, 0.080), (0.218, -0.060),
            (0.234, -0.092), (0.242, -0.112), (0.248, -0.120), (0.236, -0.124), (0.224, -0.108), (0.206, -0.090)]
    obj('Felgenbett', revolve(prof, 64), rim, rad, 40)
    bm = bmesh.new()
    spokes = 10
    for k in range(spokes):
        a = k / spokes * TAU
        for side in (-1, 1):                      # jede Speiche geteilt in zwei schmale Arme
            off = side * 0.011
            pts = []
            for rr, half, y in ((0.062, 0.010, -0.058), (0.214, 0.007, -0.092)):
                ca, sa = math.cos(a), math.sin(a)
                c = Vector((rr * ca, 0, rr * sa))
                t = Vector((-sa, 0, ca))
                pts.append((c + t * (off - half), y))
                pts.append((c + t * (off + half), y))
            corners = []
            for dy in (0.0, 0.016):
                for p, y in (pts[0], pts[2], pts[3], pts[1]):
                    corners.append((p.x, y + dy, p.z))
            boxmesh(bm, corners)
    obj('Speichen', bm, rim, rad, 30)
    obj('Felgennabe', revolve([(0.0, -0.074), (0.036, -0.074), (0.050, -0.066), (0.068, -0.060), (0.068, -0.030),
                               (0.0, -0.030)], 32), rim, rad, 40)
    for k in range(5):
        a = k / 5 * TAU + 0.3
        obj('Mutter%d' % k, cylinder(0.0095, -0.088, -0.070, 6, 0.046 * math.cos(a), 0.046 * math.sin(a)), nut, rad, 20)
    obj('Nabendeckel', cylinder(0.018, -0.082, -0.072, 16), dark, rad, 30)

    # Bremsscheibe mit Topf, hinter den Speichen
    obj('Bremsscheibe', revolve([(0.092, 0.010), (0.170, 0.010), (0.170, 0.038), (0.092, 0.038)], 48), disc, rad, 30)
    obj('Scheibentopf', revolve([(0.0, -0.032), (0.090, -0.032), (0.094, 0.010), (0.094, 0.020), (0.0, 0.020)], 32),
        dark, rad, 40)
    return rad

def build_hub():
    caliper = mat('Bremssattel', srgb('#d62a1e'), 0.35, 0.0, 0.5)
    nabe = empty('Nabe')
    # Bremssattel hinten oben über dem Scheibenrand: Profil um die Achse gezogen, 62 Grad lang
    prof = [(0.140, -0.006), (0.192, -0.006), (0.196, 0.024), (0.192, 0.058), (0.140, 0.058), (0.140, 0.046),
            (0.178, 0.046), (0.178, 0.004), (0.140, 0.004)]
    bm = revolve(prof, 12, math.radians(62), math.radians(122), closed=True)
    obj('Bremssattel', bm, caliper, nabe, 40)
    return nabe


# ---------------------------------------------------------------- Karosserie
# Vorbild: Bild des Benutzers (moderner Rally-Hatch). Ohne Marken: kein Logo, keine Sponsoren, Startnummer 18.
NUMMER = '18'

def pchip(xs, ys):
    """Glatte Kurve durch Punkte, ohne Überschwingen (monotone kubische Interpolation)."""
    n = len(xs)
    h = [xs[i + 1] - xs[i] for i in range(n - 1)]
    d = [(ys[i + 1] - ys[i]) / h[i] for i in range(n - 1)]
    m = [0.0] * n
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, n - 1):
        if d[i - 1] * d[i] <= 0:
            m[i] = 0.0
        else:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    def f(x):
        i = max(0, min(n - 2, next((k for k in range(n - 1) if x <= xs[k + 1]), n - 2)))
        t = (x - xs[i]) / h[i]
        t2, t3 = t * t, t * t * t
        return ((2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i]
                + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1])
    return f

def catmull(pts, per=6):
    """Centripetale Catmull-Rom-Kurve durch die Punkte (offen)."""
    P = [Vector(p) for p in pts]
    P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        t0 = 0.0
        t1 = t0 + max((p1 - p0).length, 1e-4) ** 0.5
        t2 = t1 + max((p2 - p1).length, 1e-4) ** 0.5
        t3 = t2 + max((p3 - p2).length, 1e-4) ** 0.5
        for k in range(per):
            t = t1 + (t2 - t1) * k / per
            a1 = p0 * ((t1 - t) / (t1 - t0)) + p1 * ((t - t0) / (t1 - t0))
            a2 = p1 * ((t2 - t) / (t2 - t1)) + p2 * ((t - t1) / (t2 - t1))
            a3 = p2 * ((t3 - t) / (t3 - t2)) + p3 * ((t - t2) / (t3 - t2))
            b1 = a1 * ((t2 - t) / (t2 - t0)) + a2 * ((t - t0) / (t2 - t0))
            b2 = a2 * ((t3 - t) / (t3 - t1)) + a3 * ((t - t1) / (t3 - t1))
            out.append(b1 * ((t2 - t) / (t2 - t1)) + b2 * ((t - t1) / (t2 - t1)))
    out.append(P[-2])
    return out

# Querschnitte (halbe Breite y, Höhe z) von unten Mitte bis oben Mitte, an Stellen entlang x (vorn = +x):
# Boden Mitte, Boden aussen, Flanke unten, breiteste Stelle, Schulter, Gürtellinie, Dachkante unten, Dachkante oben, Dach Mitte
STATIONS = [
    (-2.10, [(0, .32), (.55, .32), (.66, .38), (.70, .58), (.67, .84), (.60, .88), (.45, .90), (.30, .91), (0, .91)]),
    (-2.04, [(0, .27), (.70, .27), (.80, .35), (.83, .58), (.80, .88), (.72, .93), (.55, .96), (.40, .975), (0, .98)]),
    (-1.90, [(0, .24), (.76, .24), (.86, .33), (.88, .57), (.85, .91), (.77, .97), (.60, 1.07), (.48, 1.11), (0, 1.12)]),
    (-1.65, [(0, .22), (.79, .22), (.88, .31), (.90, .56), (.88, .92), (.79, .98), (.63, 1.20), (.52, 1.27), (0, 1.29)]),
    (-1.30, [(0, .21), (.80, .21), (.89, .30), (.91, .55), (.89, .91), (.80, .97), (.65, 1.28), (.54, 1.355), (0, 1.38)]),
    (-0.60, [(0, .21), (.80, .21), (.89, .30), (.91, .55), (.89, .90), (.80, .96), (.66, 1.30), (.55, 1.37), (0, 1.395)]),
    (0.00, [(0, .21), (.80, .21), (.89, .30), (.91, .55), (.89, .89), (.80, .95), (.67, 1.27), (.55, 1.345), (0, 1.37)]),
    (0.40, [(0, .21), (.80, .21), (.89, .30), (.91, .55), (.89, .88), (.80, .94), (.69, 1.12), (.50, 1.165), (0, 1.175)]),
    (0.72, [(0, .21), (.80, .21), (.89, .30), (.91, .55), (.89, .86), (.81, .915), (.70, .94), (.42, .955), (0, .96)]),
    (1.10, [(0, .21), (.80, .21), (.89, .30), (.91, .54), (.89, .82), (.82, .865), (.64, .88), (.38, .89), (0, .895)]),
    (1.60, [(0, .21), (.79, .21), (.89, .30), (.91, .52), (.89, .77), (.82, .81), (.62, .825), (.36, .835), (0, .84)]),
    (1.95, [(0, .17), (.76, .17), (.86, .26), (.89, .50), (.87, .72), (.80, .76), (.60, .775), (.34, .785), (0, .79)]),
    (2.09, [(0, .17), (.66, .17), (.78, .24), (.82, .50), (.79, .68), (.72, .715), (.52, .73), (.28, .735), (0, .735)]),
    (2.15, [(0, .20), (.50, .20), (.62, .26), (.66, .50), (.62, .63), (.55, .665), (.38, .675), (.18, .68), (0, .68)]),
]
AXLE, R_ARCH = 1.3, 0.45

def build_shell(mats):
    xs = [s[0] for s in STATIONS]
    curves = [[(pchip(xs, [s[1][k][0] for s in STATIONS]), pchip(xs, [s[1][k][1] for s in STATIONS]))]
              for k in range(9)]
    bm = bmesh.new()
    rings = []
    n = int(round((xs[-1] - xs[0]) / 0.03))
    for i in range(n + 1):
        x = xs[0] + (xs[-1] - xs[0]) * i / n
        ctrl = [(curves[k][0][0](x), curves[k][0][1](x)) for k in range(9)]
        half = catmull(ctrl, 6)                                   # von unten Mitte bis oben Mitte, y >= 0
        right = [(x, -p.x, p.y) for p in half]
        left = [(x, p.x, p.y) for p in half[1:-1]][::-1]
        rings.append([bm.verts.new(v) for v in right + left])
    for a, b in zip(rings, rings[1:]):
        m = len(a)
        for j in range(m):
            bm.faces.new((a[j], a[(j + 1) % m], b[(j + 1) % m], b[j]))
    for ring in (rings[0], rings[-1]):
        c = bm.verts.new(sum((v.co for v in ring), Vector()) / len(ring))
        m = len(ring)
        for j in range(m):
            bm.faces.new((ring[j], ring[(j + 1) % m], c))
    shell = obj('Huelle', bm, mats['lack'], None, 32)
    shell.data.materials.append(mats['unten'])
    for p in shell.data.polygons:
        if p.normal.z < -0.6 or p.center.z < 0.235:
            p.material_index = 1
        if abs(p.normal.x) > 0.97 and abs(p.center.x) > 2.05:
            p.use_smooth = False                            # Deckel vorn und hinten: eben, ohne Verlauf
    # Radhäuser ausschneiden: je Seite ein Zylinder um die Achse, nur aussen (|y| > 0.58)
    cut = bmesh.new()
    for x in (AXLE, -AXLE):
        for y0, y1 in ((0.58, 1.4), (-1.4, -0.58)):
            c = cylinder(R_ARCH, y0, y1, 48, x, 0.34)
            me = bpy.data.meshes.new('tmp'); c.to_mesh(me); c.free()
            cut.from_mesh(me); bpy.data.meshes.remove(me)
    cutter = obj('Radhaus', cut, mats['unten'], None, None)
    mod = shell.modifiers.new('Radhaus', 'BOOLEAN')
    mod.operation, mod.object = 'DIFFERENCE', cutter
    try:
        mod.solver = 'EXACT'
    except TypeError:
        pass
    try:
        mod.material_mode = 'TRANSFER'
    except (AttributeError, TypeError):
        pass
    bake(shell)
    bpy.data.objects.remove(cutter)
    paint_regions(shell, mats)
    return shell

def side_line(x1, z1, x2, z2):
    """Gerade in der Seitenansicht, quer durchs Auto gezogen: Ebene (Punkt, Normale) und Höhe z an der Stelle x."""
    n = Vector((-(z2 - z1), 0, x2 - x1)).normalized()
    return (Vector((x1, 0, z1)), n), (lambda x: z1 + (x - x1) * (z2 - z1) / (x2 - x1)), \
           (lambda z: x1 + (z - z1) * (x2 - x1) / (z2 - z1))

# Lackierung als Flächen der Karosserie, mit sauber geschnittenen Kanten (Seitenansicht, gilt auf beiden Seiten)
YF_PL, _, YF_X = side_line(0.50, 0.15, 1.02, 0.92)          # Vorderkante Gelb = Hinterkante Silber
YR_PL, _, YR_X = side_line(0.40, 0.15, 0.92, 0.92)          # Hinterkante Gelb
HT_PL, HT_Z, _ = side_line(1.02, 0.92, 2.15, 0.69)          # Oberkante Silber vorn (unter der Haube)
RT_PL, RT_Z, _ = side_line(0.58, 0.40, -0.86, 0.50)         # Oberkante Rot an der Seite
RH_PL, RH_Z, _ = side_line(-1.72, 0.62, -2.30, 0.70)        # Oberkante Rot am Heck

def paint_regions(shell, mats):
    me = shell.data
    for k in ('silber', 'gelb', 'rot'):
        me.materials.append(mats[k])
    SIL, GELB, ROT = len(me.materials) - 3, len(me.materials) - 2, len(me.materials) - 1
    bm = bmesh.new(); bm.from_mesh(me)
    planes = [YF_PL, YR_PL, HT_PL, RT_PL, RH_PL,
              (Vector((0, 0, 0.92)), Vector((0, 0, 1))), (Vector((-0.86, 0, 0)), Vector((1, 0, 0))),
              (Vector((-1.70, 0, 0)), Vector((1, 0, 0))), (Vector((0, 0.55, 0)), Vector((0, 1, 0))),
              (Vector((0, -0.55, 0)), Vector((0, 1, 0)))]
    for co, no in planes:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=co, plane_no=no)
    for f in bm.faces:
        if f.material_index != 0:
            continue                                        # Unterboden und Radhaus bleiben
        c = f.calc_center_median()
        x, z = c.x, c.z
        if abs(c.y) > 0.57 and min((x - AXLE) ** 2, (x + AXLE) ** 2) + (z - 0.34) ** 2 < (R_ARCH + 0.02) ** 2:
            f.material_index = 1                            # Splitter am Radlauf: dunkel wie das Radhaus
        elif x > YF_X(z) and z < HT_Z(x):
            f.material_index = SIL
        elif YR_X(z) < x <= YF_X(z) and z < 0.92:
            f.material_index = GELB
        elif x <= YR_X(z) and x > -0.86 and z < RT_Z(x):
            f.material_index = ROT
    bm.to_mesh(me); bm.free()

def bake(o):
    """Modifikatoren fest anwenden, ohne Operatoren (geht auch im Hintergrund)."""
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    old = o.data
    o.modifiers.clear()
    o.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)
    return o

def frame(origin, zdir, yhint):
    Z = Vector(zdir).normalized()
    Y = Vector(yhint)
    Y = (Y - Z * Y.dot(Z)).normalized()
    X = Y.cross(Z)
    M = Matrix((X, Y, Z)).transposed().to_4x4()
    M.translation = Vector(origin)
    return M

def convex_grid(poly, res, clips=()):
    """Feines Gitter über dem Vieleck, aussen weggeschnitten. poly und clips: konvex, Punkte (x, y)."""
    if sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1]
           for i in range(len(poly))) < 0:
        poly = poly[::-1]
    x0, x1, y0, y1 = -1e9, 1e9, -1e9, 1e9
    for pl in [poly] + list(clips):
        x0, x1 = max(x0, min(p[0] for p in pl)), min(x1, max(p[0] for p in pl))
        y0, y1 = max(y0, min(p[1] for p in pl)), min(y1, max(p[1] for p in pl))
    if x1 <= x0 or y1 <= y0:
        return bmesh.new()
    nx, ny = max(1, int(math.ceil((x1 - x0) / res))), max(1, int(math.ceil((y1 - y0) / res)))
    bm = bmesh.new()
    vs = [[bm.verts.new((x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, 0)) for j in range(ny + 1)] for i in range(nx + 1)]
    for i in range(nx):
        for j in range(ny):
            bm.faces.new((vs[i][j], vs[i + 1][j], vs[i + 1][j + 1], vs[i][j + 1]))
    for pl in [poly] + [c if sum(c[i][0] * c[(i + 1) % len(c)][1] - c[(i + 1) % len(c)][0] * c[i][1]
                                for i in range(len(c))) > 0 else c[::-1] for c in clips]:
        for i in range(len(pl)):
            a, b = Vector((*pl[i], 0)), Vector((*pl[(i + 1) % len(pl)], 0))
            nrm = Vector((b.y - a.y, a.x - b.x, 0))
            if nrm.length < 1e-9:
                continue
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6,
                                   plane_co=a, plane_no=nrm.normalized(), clear_outer=True)
    return bm

def merge(bms):
    out = bmesh.new()
    for b in bms:
        me = bpy.data.meshes.new('tmp'); b.to_mesh(me); b.free()
        out.from_mesh(me); bpy.data.meshes.remove(me)
    return out

def decal(name, bm, M, material, target, offset=0.004, limit=0.5, parent=None, thick=0.0):
    """Flaches Netz (lokal in der xy-Ebene) entlang −z auf die Karosserie projizieren. Was nicht trifft, fällt weg.
    thick > 0: danach nach aussen aufdicken, mit Rand (Leuchten, Träger, Wischer)."""
    o = obj(name, bm, material, parent, 60, recalc=False)
    o.matrix_world = M
    w = o.modifiers.new('Projektion', 'SHRINKWRAP')
    w.target, w.wrap_method, w.wrap_mode = target, 'PROJECT', 'ON_SURFACE'
    w.use_project_z, w.use_negative_direction, w.use_positive_direction = True, True, False
    w.project_limit, w.offset = limit, offset
    bake(o)
    b = bmesh.new(); b.from_mesh(o.data)
    dead = [v for v in b.verts if v.co.z > -1e-5]
    bmesh.ops.delete(b, geom=dead, context='VERTS')
    b.to_mesh(o.data); b.free()
    if thick > 0:
        d = o.modifiers.new('Dicke', 'SOLIDIFY')
        d.thickness, d.offset, d.use_even_offset = thick, 1.0, True
        bake(o)
        for pl in o.data.polygons:
            pl.use_smooth = True
        try:
            o.data.set_sharpness_by_angle(angle=math.radians(35))
        except AttributeError:
            pass
    return o

def text_mesh(text, size, res=0.03):
    cu = bpy.data.curves.new('Schrift', 'FONT')
    cu.body = text
    cu.size = size
    cu.align_x, cu.align_y = 'CENTER', 'CENTER'
    for ch in cu.body_format:
        ch.use_bold = True
    t = bpy.data.objects.new('Schrift', cu)
    COL.objects.link(t)
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    me = bpy.data.meshes.new_from_object(t.evaluated_get(dg))
    bpy.data.objects.remove(t); bpy.data.curves.remove(cu)
    bm = bmesh.new(); bm.from_mesh(me); bpy.data.meshes.remove(me)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for _ in range(3):
        long = [e for e in bm.edges if e.calc_length() > res]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=bm.faces)
    return bm

def solid(name, pts, depth, axis, material, parent, smooth=30):
    """Vieleck (2D) zu einem Körper ausziehen. axis 'y': Punkte (x, z), Dicke entlang y ab depth[0] bis depth[1]."""
    bm = bmesh.new()
    a, b = depth
    def v3(p, d):
        return (p[0], d, p[1]) if axis == 'y' else ((d, p[0], p[1]) if axis == 'x' else (p[0], p[1], d))
    lo = [bm.verts.new(v3(p, a)) for p in pts]
    hi = [bm.verts.new(v3(p, b)) for p in pts]
    bm.faces.new(lo); bm.faces.new(hi[::-1])
    n = len(pts)
    for i in range(n):
        bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    return obj(name, bm, material, parent, smooth)

def build_body():
    M_ = {
        'lack': mat('Lack', srgb('#1b2740'), 0.32, 0.0, 1.0),
        'silber': mat('Silber', srgb('#c3c8d0'), 0.28, 0.55, 1.0),
        'rot': mat('Rot', srgb('#d21f26'), 0.3, 0.0, 1.0),
        'gelb': mat('Gelb', srgb('#f4b400'), 0.3, 0.0, 1.0),
        'weiss': mat('Weiss', srgb('#f1f1ee'), 0.3, 0.0, 1.0),
        'dunkel': mat('Kunststoff', srgb('#17181b'), 0.55),
        'unten': mat('Unterboden', srgb('#0f1012'), 0.9),
        'glas': mat('Glas', srgb('#0a0d12'), 0.04, 0.0),
        'licht': mat('Scheinwerfer', srgb('#eef4ff'), 0.1, 0.0, 0.0, srgb('#cfe0ff')),
        'chrom': mat('Chrom', srgb('#dfe3e8'), 0.12, 1.0),
        'grill': mat('Grill', srgb('#2a2d33'), 0.5, 0.3),
        'rueck': mat('Ruecklicht', srgb('#8a1010'), 0.3),
        'rotglas': mat('Rotglas', srgb('#5c0d10'), 0.12, 0.0, 0.8),
        'lichtgeh': mat('Lichtgehaeuse', srgb('#101113'), 0.15, 0.0, 0.8),
        'blinker': mat('Blinker', srgb('#d98a00'), 0.15, 0.0, 0.6),
        'weisslicht': mat('Rueckfahrlicht', srgb('#e6e6e2'), 0.1, 0.0, 0.6),
    }
    body = empty('Karosserie')
    shell = build_shell(M_)
    shell.parent = body
    T = shell

    def side(name, poly, material, off=0.004, limit=0.42, res=0.025, clips=(), thick=0.0):
        """Auf beide Flanken. poly in (x, z) der rechten Seite."""
        for s, tag in ((-1, 'R'), (1, 'L')):
            p = [(x * (-s), z) for x, z in poly] if s > 0 else list(poly)
            c = [[(x * (-s), z) for x, z in cl] if s > 0 else list(cl) for cl in clips]
            decal(name + '_' + tag, convex_grid(p, res, c), frame((0, s * 1.15, 0), (0, s, 0), (0, 0, 1)),
                  material, T, off, limit, body, thick)

    def top(name, poly, material, off=0.004, limit=0.9, res=0.025, mirror=True, thick=0.0):
        """Von oben. poly in (y nach rechts als −y …) – hier einfach (x, y) in Weltkoordinaten."""
        polys = [poly] + ([[(x, -y) for x, y in poly]] if mirror else [])
        for k, p in enumerate(polys):
            loc = [(-y, x) for x, y in p]                     # lokal: X = rechts (−y), Y = vorn (x)
            decal(name + str(k), convex_grid(loc, res), frame((0, 0, 2.2), (0, 0, 1), (1, 0, 0)), material, T,
                  off, limit, body, thick)

    def front(name, poly, material, off=0.004, limit=0.6, res=0.02, clips=(), mirror=False):
        """Von vorn. poly in (y, z), y nach links positiv."""
        polys = [poly] + ([[(-y, z) for y, z in poly]] if mirror else [])
        for k, p in enumerate(polys):
            cl = [[(-y, z) for y, z in c] if (mirror and k) else c for c in clips]
            decal(name + str(k), convex_grid(p, res, cl), frame((2.6, 0, 0), (1, 0, 0), (0, 0, 1)), material, T,
                  off, limit, body)

    def back(name, poly, material, off=0.004, limit=0.6, res=0.02, mirror=True, thick=0.0):
        """Von hinten. poly in (y, z) mit y nach rechts positiv (lokal X = −y)."""
        polys = [poly] + ([[(-y, z) for y, z in poly]] if mirror else [])
        for k, p in enumerate(polys):
            decal(name + str(k), convex_grid(p, res), frame((-2.6, 0, 0), (-1, 0, 0), (0, 0, 1)), material, T,
                  off, limit, body, thick)

    # --- Scheiben
    side('Scheibe_vorn', [(0.66, 0.975), (0.08, 1.265), (-0.50, 1.29), (-0.50, 0.985)], M_['glas'], 0.003, 0.65)
    side('Scheibe_hinten', [(-0.58, 0.985), (-0.58, 1.29), (-1.40, 1.275), (-1.66, 1.10), (-1.62, 1.00)], M_['glas'], 0.003, 0.65)
    top('Frontscheibe', [(0.70, 0.64), (0.70, -0.64), (0.03, -0.53), (0.03, 0.53)], M_['glas'], 0.003, 1.4, 0.02, False)
    top('Heckscheibe', [(-1.64, 0.50), (-1.64, -0.50), (-1.95, -0.44), (-1.95, 0.44)], M_['glas'], 0.003, 1.5, 0.02, False)
    # Sonnenblendstreifen mit Schrift
    top('Blende', [(0.16, 0.56), (0.16, -0.56), (0.03, -0.53), (0.03, 0.53)], M_['dunkel'], 0.005, 1.4, 0.015, False)
    bm = text_mesh('DRIFT  RALLYE', 0.075, 0.02)
    bmesh.ops.transform(bm, matrix=Matrix.Rotation(math.pi, 4, 'Z'), verts=bm.verts)   # von vorn lesbar
    bmesh.ops.translate(bm, vec=(0, 0.095, 0), verts=bm.verts)
    decal('Blende_Schrift', bm, frame((0, 0, 2.2), (0, 0, 1), (1, 0, 0)), M_['weiss'], T, 0.007, 1.4, body)

    # --- Lackierung: grosse Flächen in paint_regions(), hier nur die feine silberne Linie
    side('Silber_Linie', [(0.62, 0.43), (0.64, 0.455), (-0.86, 0.535), (-0.86, 0.51)], M_['silber'], 0.006)
    # Türfugen, Griffe, Tankdeckel
    for x0, z0, z1 in ((0.62, 0.32, 0.93), (-0.54, 0.32, 0.95), (-1.50, 0.80, 0.96)):
        side('Fuge', [(x0 + 0.004, z0), (x0 + 0.004, z1), (x0 - 0.004, z1), (x0 - 0.004, z0)], M_['dunkel'], 0.007, res=0.01)
    for x0 in (-0.30, -1.30):
        side('Griff', [(x0, 0.86), (x0, 0.885), (x0 - 0.16, 0.885), (x0 - 0.16, 0.86)], M_['dunkel'], 0.008, res=0.01)
    decal('Tankdeckel', convex_grid([(math.cos(a) * 0.06 - 1.80, math.sin(a) * 0.06 + 0.82)
                                     for a in [k / 16 * TAU for k in range(16)]], 0.01),
          frame((0, -1.15, 0), (0, -1, 0), (0, 0, 1)), M_['chrom'], T, 0.008, 0.42, body)
    # Startnummer an der Tür und auf dem Dach
    for s, tag in ((-1, 'R'), (1, 'L')):
        cx = 0.02 if s < 0 else -0.02
        board = [(cx + 0.24 * math.cos(a) + 0.04 * math.copysign(1, math.cos(a)),
                  0.665 + 0.13 * math.sin(a) + 0.03 * math.copysign(1, math.sin(a)))
                 for a in [(k + 0.5) / 16 * TAU for k in range(16)]]
        decal('Nummernfeld_' + tag, convex_grid(board, 0.015), frame((0, s * 1.15, 0), (0, s, 0), (0, 0, 1)),
              M_['weiss'], T, 0.007, 0.42, body)
        bm = text_mesh(NUMMER, 0.27, 0.025)
        bmesh.ops.translate(bm, vec=(cx, 0.66, 0), verts=bm.verts)
        decal('Nummer_' + tag, bm, frame((0, s * 1.15, 0), (0, s, 0), (0, 0, 1)), M_['lack'], T, 0.010, 0.42, body)
    top('Dachfeld', [(-0.55, 0.30), (-0.55, -0.30), (-1.05, -0.30), (-1.05, 0.30)], M_['weiss'], 0.005, 1.0, 0.02, False)
    bm = text_mesh(NUMMER, 0.42, 0.03)
    bmesh.ops.translate(bm, vec=(0, -0.80, 0), verts=bm.verts)
    decal('Dachnummer', bm, frame((0, 0, 2.2), (0, 0, 1), (1, 0, 0)), M_['lack'], T, 0.008, 1.0, body)
    # Rote Streifen über Haube und Dach
    for y0 in (0.40, -0.40):
        sgn = 1 if y0 > 0 else -1
        top('Streifen', [(2.0, y0 + 0.035 * sgn), (2.0, y0), (0.72, y0), (0.72, y0 + 0.035 * sgn)], M_['rot'], 0.005,
            1.6, 0.02, False)
        top('Streifen_Dach', [(0.03, y0 + 0.035 * sgn), (0.03, y0), (-1.62, y0), (-1.62, y0 + 0.035 * sgn)], M_['rot'],
            0.005, 1.0, 0.02, False)

    # --- Front: Grill mit Gitter und Nummer, Scheinwerfer, Lufteinlässe
    grille = [(0.44, 0.26), (-0.44, 0.26), (-0.50, 0.62), (0.50, 0.62)]
    front('Grill', grille, M_['dunkel'], 0.006)
    clip = [(y * 0.97, 0.44 + (z - 0.44) * 0.94) for y, z in grille]
    for k in range(-14, 15):
        o = k * 0.065
        for d in (1, -1):
            p = [(o + d * (z - 0.44) + w, z) for z, w in ((0.2, -0.006), (0.2, 0.006), (0.7, 0.006), (0.7, -0.006))]
            bmg = convex_grid(p, 0.02, [clip])
            if len(bmg.faces):
                decal('Gitter', bmg, frame((2.6, 0, 0), (1, 0, 0), (0, 0, 1)), M_['grill'], T, 0.009, 0.6, body)
            else:
                bmg.free()
    bm = text_mesh(NUMMER, 0.20, 0.02)
    bmesh.ops.translate(bm, vec=(0, 0.43, 0), verts=bm.verts)
    decal('Nummer_vorn', bm, frame((2.6, 0, 0), (1, 0, 0), (0, 0, 1)), M_['weiss'], T, 0.014, 0.6, body)
    for s in (-1, 1):                                     # Scheinwerfer: schmale Klinge, innen höher
        n = Vector((0.80, 0.60 * s, 0.0))
        M = frame(Vector((2.00, 0.60 * s, 0.665)) + n * 0.4, n, (0, 0, 1))
        house = [(-0.27, -0.045), (0.20, 0.010), (0.21, 0.065), (-0.27, 0.025)]
        decal('Scheinwerfergehaeuse', convex_grid(house, 0.012), M, M_['dunkel'], T, 0.005, 0.8, body)
        for p in ([(-0.24, -0.020), (0.18, 0.022), (0.18, 0.036), (-0.24, -0.006)],
                  [(-0.20, 0.004), (0.17, 0.045), (0.17, 0.054), (-0.20, 0.013)]):
            decal('Scheinwerfer', convex_grid(p, 0.008), M, M_['licht'], T, 0.008, 0.8, body)
        M2 = frame(Vector((2.06, 0.66 * s, 0.36)) + n * 0.4, n, (0, 0, 1))
        decal('Tagfahrlicht', convex_grid([(-0.10, 0.0), (-0.08, 0.0), (0.02, 0.13), (0.0, 0.13)], 0.006), M2,
              M_['licht'], T, 0.008, 0.8, body)
        decal('Einlass_Ecke', convex_grid([(-0.10, -0.04), (0.06, -0.04), (0.12, 0.07), (-0.02, 0.07)], 0.012),
              frame(Vector((2.08, 0.62 * s, 0.32)) + n * 0.4, n, (0, 0, 1)), M_['dunkel'], T, 0.005, 0.8, body)
    # Haube: zwei Auslässe mit Lamellen, Kotflügel-Auslässe hinter den Rädern
    for s in (-1, 1):
        hv = [(1.48, 0.24 * s), (1.48, 0.52 * s), (1.10, 0.56 * s), (1.10, 0.20 * s)]
        top('Haubenauslass', hv, M_['dunkel'], 0.005, 1.6, 0.015, False)
        for k in range(6):
            x0 = 1.14 + k * 0.058
            top('Lamelle', [(x0, 0.23 * s), (x0, 0.53 * s), (x0 + 0.014, 0.53 * s), (x0 + 0.014, 0.23 * s)],
                M_['grill'], 0.008, 1.6, 0.01, False)
        top('Kotfluegelauslass', [(1.12, 0.66 * s), (1.12, 0.86 * s), (0.80, 0.88 * s), (0.80, 0.68 * s)],
            M_['dunkel'], 0.005, 1.6, 0.015, False)

    # --- Heck: Rückleuchten aus Gehäuse, rotem Glas und LED-Bändern (Material «Ruecklicht» leuchtet im Spiel beim
    #     Bremsen), Blinker, Rückfahrlicht, Leuchtband quer über die Heckklappe, Fugen der Klappe
    back('RL_Gehaeuse', [(0.34, 0.752), (0.70, 0.726), (0.77, 0.768), (0.77, 0.856), (0.38, 0.880)], M_['lichtgeh'],
         0.002, res=0.012, thick=0.022)
    back('RL_Glas', [(0.37, 0.768), (0.69, 0.744), (0.75, 0.780), (0.75, 0.842), (0.40, 0.864)], M_['rotglas'],
         0.002, res=0.01, thick=0.028)
    for k, poly in enumerate(([(0.40, 0.824), (0.715, 0.813), (0.72, 0.828), (0.40, 0.839)],
                              [(0.42, 0.779), (0.69, 0.762), (0.695, 0.776), (0.42, 0.793)],
                              [(0.722, 0.780), (0.736, 0.785), (0.736, 0.830), (0.722, 0.828)])):
        back('RL_LED%d_' % k, poly, M_['rueck'], 0.002, res=0.006, thick=0.033)
    back('Blinker', [(0.56, 0.796), (0.66, 0.790), (0.66, 0.804), (0.56, 0.810)], M_['blinker'], 0.002, res=0.006, thick=0.032)
    back('Rueckfahr', [(0.43, 0.799), (0.52, 0.795), (0.52, 0.809), (0.43, 0.813)], M_['weisslicht'], 0.002, res=0.006, thick=0.032)
    side('RL_Seite', [(-1.97, 0.777), (-2.09, 0.762), (-2.09, 0.858), (-2.00, 0.873)], M_['lichtgeh'], 0.002, 0.5, 0.012, thick=0.02)
    side('RL_Seite_LED', [(-1.99, 0.816), (-2.085, 0.808), (-2.085, 0.822), (-1.99, 0.830)], M_['rueck'], 0.002, 0.5, 0.006, thick=0.027)
    back('Lichtband_Traeger', [(0.36, 0.816), (-0.36, 0.816), (-0.36, 0.856), (0.36, 0.856)], M_['lichtgeh'], 0.002,
         res=0.01, mirror=False, thick=0.014)
    back('Lichtband', [(0.35, 0.830), (-0.35, 0.830), (-0.35, 0.842), (0.35, 0.842)], M_['rueck'], 0.002, res=0.006,
         mirror=False, thick=0.020)
    back('Klappenfuge', [(0.332, 0.60), (0.338, 0.60), (0.338, 0.97), (0.332, 0.97)], M_['dunkel'], 0.005, res=0.006)
    back('Klappenfuge_unten', [(0.338, 0.597), (-0.338, 0.597), (-0.338, 0.603), (0.338, 0.603)], M_['dunkel'], 0.005,
         res=0.006, mirror=False)
    back('Griffmulde', [(0.09, 0.66), (-0.09, 0.66), (-0.09, 0.685), (0.09, 0.685)], M_['dunkel'], 0.003, res=0.008,
         mirror=False, thick=0.006)
    # Dachspoiler über der Heckscheibe mit drittem Bremslicht, Heckwischer
    solid('Dachspoiler', [(-1.56, 1.300), (-1.60, 1.334), (-1.78, 1.306), (-1.782, 1.284), (-1.66, 1.276)],
          (-0.62, 0.62), 'y', M_['lack'], body, 35)
    solid('Bremslicht_oben', [(-1.777, 1.288), (-1.787, 1.288), (-1.787, 1.302), (-1.777, 1.302)], (-0.16, 0.16), 'y',
          M_['rueck'], body)
    top('Heckwischer', [(-1.93, 0.03), (-1.93, 0.01), (-1.72, 0.27), (-1.72, 0.29)], M_['dunkel'], 0.004, 1.5, 0.008,
        False, thick=0.012)
    top('Wischerarm', [(-1.95, 0.04), (-1.95, -0.02), (-1.90, -0.02), (-1.90, 0.04)], M_['dunkel'], 0.004, 1.5, 0.008,
        False, thick=0.025)

    # Stossfänger hinten: eigener Körper um die Ecken, oben eine Stufe; auf der ebenen Rückseite Gitter, Leuchten,
    # Kennzeichen. Unten Diffusor mit Finnen.
    half = [(-1.78, 0.93), (-1.95, 0.915), (-2.06, 0.86), (-2.13, 0.76), (-2.158, 0.62), (-2.165, 0.40), (-2.165, 0.0)]
    pl = half + [(x, -y) for x, y in half[::-1]][1:]
    bm = bmesh.new()
    lo = [bm.verts.new((x, y, 0.24)) for x, y in pl]
    hi = [bm.verts.new((x, y, 0.58)) for x, y in pl]
    bm.faces.new(lo); bm.faces.new(hi[::-1])
    n = len(pl)
    for i in range(n):
        bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    rim = [e for e in bm.edges if all(abs(v.co.z - e.verts[0].co.z) < 1e-6 for v in e.verts)
           and not all(abs(v.co.x + 1.78) < 1e-6 for v in e.verts)]
    bmesh.ops.bevel(bm, geom=rim, offset=0.022, segments=3, profile=0.5, affect='EDGES', clamp_overlap=True)
    obj('Stossfaenger', bm, M_['lack'], body, 35)
    XB = -2.165
    def plate(name, y0, y1, z0, z1, out, material):
        """Flaches Teil auf der Rückseite des Stossfängers, out Meter nach hinten vorstehend."""
        solid(name, [(y0, z0), (y1, z0), (y1, z1), (y0, z1)], (XB + 0.004, XB - out), 'x', material, body, 30)
    plate('Stossf_Rot', -0.56, 0.56, 0.548, 0.562, 0.004, M_['rot'])
    for s_ in (-1, 1):
        y0, y1 = sorted((0.31 * s_, 0.53 * s_))
        plate('Gitter_hinten', y0, y1, 0.285, 0.495, 0.004, M_['unten'])
        for k in range(6):
            z = 0.30 + k * 0.036
            plate('Lamelle_hinten', y0, y1, z, z + 0.011, 0.022, M_['grill'])
        for yy in (0.385 * s_, 0.455 * s_):
            plate('Steg_hinten', yy - 0.005, yy + 0.005, 0.285, 0.495, 0.022, M_['grill'])
        plate('Gitterrahmen', y0 - 0.012, y1 + 0.012, 0.495, 0.507, 0.012, M_['dunkel'])
        plate('Gitterrahmen', y0 - 0.012, y1 + 0.012, 0.273, 0.285, 0.012, M_['dunkel'])
    plate('Kennzeichenrahmen', -0.275, 0.275, 0.385, 0.525, 0.008, M_['dunkel'])
    plate('Kennzeichen', -0.26, 0.26, 0.395, 0.515, 0.012, M_['weiss'])
    bm = text_mesh('DS ' + NUMMER, 0.085, 0.05)
    t = obj('Kennzeichen_Schrift', bm, M_['dunkel'], body, None, recalc=False)
    t.matrix_world = frame((XB - 0.0125, 0, 0.455), (-1, 0, 0), (0, 0, 1))
    # Vier dicke Endrohre unter dem Kennzeichen, in einer schwarzen Aussparung
    plate('Auspuffblende', -0.285, 0.285, 0.244, 0.378, 0.003, M_['unten'])
    plate('Auspuffblende_Rand', -0.297, 0.297, 0.372, 0.384, 0.010, M_['dunkel'])
    russ = mat('Russ', srgb('#0b0b0c'), 0.9)
    for y in (-0.205, -0.068, 0.068, 0.205):
        tube_ = revolve([(0.049, 0.0), (0.058, 0.0), (0.058, 0.205), (0.0615, 0.21), (0.0615, 0.222), (0.057, 0.228),
                         (0.051, 0.224), (0.049, 0.214)], 32, closed=True)
        e = obj('Endrohr', tube_, M_['chrom'], body, 40)
        e.rotation_euler = (0, 0, math.radians(90)); e.location = (-2.01, y, 0.306)
        e = obj('Endrohr_innen', cylinder(0.050, 0.150, 0.160, 24), russ, body, 30)
        e.rotation_euler = (0, 0, math.radians(90)); e.location = (-2.01, y, 0.306)
    solid('Diffusor', [(-1.90, 0.72), (-2.15, 0.72), (-2.15, -0.72), (-1.90, -0.72)], (0.12, 0.245), 'z', M_['unten'], body)
    for y in (-0.56, -0.34, -0.12, 0.12, 0.34, 0.56):
        solid('Finne', [(-1.94, 0.125), (-2.19, 0.125), (-2.19, 0.235), (-1.94, 0.24)], (y - 0.005, y + 0.005), 'y',
              M_['dunkel'], body)

    # --- Anbauteile
    for x in (AXLE, -AXLE):                                # Kotflügelverbreiterung, vorn silbern
        fm = M_['silber'] if x > 0 else M_['lack']
        for s in (-1, 1):
            prof = [(R_ARCH - 0.005, 0.78), (R_ARCH + 0.005, 0.985), (R_ARCH + 0.04, 1.0), (R_ARCH + 0.09, 0.985),
                    (R_ARCH + 0.13, 0.94), (R_ARCH + 0.15, 0.87), (R_ARCH + 0.12, 0.80)]
            prof = [(r, y * s) for r, y in prof]
            bm = revolve(prof, 40, math.radians(196), math.radians(-8), closed=True)
            f = obj('Verbreiterung', bm, fm, body, 40)
            f.location = (x, 0, 0.34)
            # Kante am Radlauf
            bm = revolve([(R_ARCH - 0.006, 0.975 * s), (R_ARCH + 0.012, 1.006 * s), (R_ARCH + 0.004, 1.010 * s),
                          (R_ARCH - 0.012, 0.980 * s)], 40, math.radians(196), math.radians(-8), closed=True)
            obj('Radlaufkante', bm, M_['dunkel'], body, 40).location = (x, 0, 0.34)
    for s in (-1, 1):                                      # Schweller mit roter Kante
        solid('Schweller', [(0.84, 0.15), (0.84, 0.31), (-0.84, 0.31), (-0.84, 0.15)],
              (0.84 * s, 0.975 * s), 'y', M_['dunkel'], body)
        solid('Schweller_Rot', [(0.80, 0.29), (0.80, 0.305), (-0.80, 0.305), (-0.80, 0.29)],
              (0.97 * s, 0.982 * s), 'y', M_['rot'], body)
    half = [(1.70, 0.93), (2.10, 0.96), (2.24, 0.90), (2.28, 0.62), (2.29, 0.0)]
    pts = half + [(x, -y) for x, y in half[::-1]][1:]
    solid('Splitter', pts, (0.12, 0.15), 'z', M_['dunkel'], body)
    solid('Splitter_Rot', [(2.265, 0.62), (2.285, 0.62), (2.285, -0.62), (2.265, -0.62)], (0.15, 0.158), 'z', M_['rot'], body)
    solid('Diffusor', [(-1.92, 0.72), (-2.13, 0.72), (-2.13, -0.72), (-1.92, -0.72)], (0.12, 0.27), 'z', M_['unten'], body)
    for y in (-0.45, -0.15, 0.15, 0.45):
        solid('Finne', [(-1.94, 0.13), (-2.14, 0.13), (-2.14, 0.30), (-1.94, 0.24)], (y - 0.006, y + 0.006), 'y', M_['dunkel'], body)
    solid('Abschlepphaken_v', [(2.18, 0.20), (2.30, 0.20), (2.30, 0.26), (2.18, 0.26)], (-0.56, -0.52), 'y', M_['rot'], body)
    for x0 in (AXLE - 0.52, -AXLE - 0.40):                 # Schmutzfänger hinter den Rädern
        for s in (-1, 1):
            solid('Schmutzfaenger', [(x0, 0.03), (x0, 0.34), (x0 - 0.012, 0.34), (x0 - 0.012, 0.03)],
                  (0.74 * s, 0.99 * s), 'y', M_['rot'] if x0 < 0 else M_['weiss'], body)
    for s in (-1, 1):                                      # Spiegel auf Stiel
        solid('Spiegelstiel', [(0.58, 0.95), (0.66, 0.95), (0.64, 0.99), (0.58, 0.99)], (0.84 * s, 0.93 * s), 'y', M_['dunkel'], body)
        bm = bmesh.new()
        boxmesh(bm, [(0.50, 0.93 * s, 0.95), (0.66, 0.93 * s, 0.96), (0.66, 1.07 * s, 0.97), (0.52, 1.07 * s, 0.965),
                     (0.52, 0.93 * s, 1.07), (0.64, 0.93 * s, 1.07), (0.64, 1.06 * s, 1.065), (0.53, 1.06 * s, 1.06)])
        obj('Spiegel', bm, M_['lack'], body, 50)
        solid('Spiegelglas', [(0.505, 0.955), (0.505, 1.055), (0.495, 1.05), (0.495, 0.96)], (0.94 * s, 1.055 * s), 'y', M_['chrom'], body)
    # Dachhutze
    bm = bmesh.new()
    boxmesh(bm, [(-0.04, 0.17, 1.355), (-0.04, -0.17, 1.355), (-0.46, -0.19, 1.37), (-0.46, 0.19, 1.37),
                 (-0.07, 0.16, 1.43), (-0.07, -0.16, 1.43), (-0.46, -0.18, 1.465), (-0.46, 0.18, 1.465)])
    obj('Dachhutze', bm, M_['lack'], body, 40)
    solid('Hutzengitter', [(0.145, 1.365), (-0.145, 1.365), (-0.14, 1.42), (0.14, 1.42)], (-0.05, -0.035), 'x', M_['grill'], body)
    a = obj('Antenne', revolve([(0.0, 0.0), (0.006, 0.0), (0.003, 0.55), (0.0, 0.55)], 8), M_['dunkel'], body, 30)
    a.rotation_euler = (math.radians(75), 0, math.radians(90)); a.location = (-1.25, 0.25, 1.37)
    # Scheibenwischer
    solid('Wischer', [(0.69, 0.40), (0.69, -0.35), (0.675, -0.35), (0.675, 0.40)], (0.97, 0.985), 'z', M_['dunkel'], body)
    # Heckflügel: Profil, Endplatten, zwei Halter, rote Abrisskante
    foil = [(0.0, 0.0), (0.02, -0.022), (0.08, -0.034), (0.18, -0.036), (0.28, -0.026), (0.37, -0.006),
            (0.37, 0.004), (0.26, 0.002), (0.12, 0.004), (0.04, 0.006)]
    rot = Matrix.Rotation(math.radians(12), 2)
    fx = [(-1.80 - (rot @ Vector(p)).x, 1.47 + (rot @ Vector(p)).y) for p in foil]
    solid('Fluegel', fx, (-0.86, 0.86), 'y', M_['lack'], body, 25)
    te = fx[5]
    solid('Abrisskante', [(te[0] + 0.004, te[1] - 0.004), (te[0] - 0.006, te[1] - 0.004), (te[0] - 0.006, te[1] + 0.03),
                          (te[0] + 0.004, te[1] + 0.03)], (-0.86, 0.86), 'y', M_['rot'], body)
    fx2 = [(-1.86 - (rot @ Vector(p)).x * 0.7, 1.40 + (rot @ Vector(p)).y * 0.8) for p in foil]
    solid('Fluegel_unten', fx2, (-0.80, 0.80), 'y', M_['dunkel'], body, 25)
    for s in (-1, 1):
        solid('Endplatte', [(-1.74, 1.30), (-2.19, 1.33), (-2.20, 1.58), (-1.82, 1.55)], (0.86 * s, 0.875 * s), 'y', M_['dunkel'], body)
        solid('Halter', [(-1.78, 1.18), (-1.92, 1.09), (-1.96, 1.45), (-1.86, 1.47)], (0.30 * s, 0.315 * s), 'y', M_['dunkel'], body)
    return body


def join_children(root, name):
    """Alle Teile unter root zu einem Netz zusammenfügen (weniger Zeichenaufrufe im Spiel)."""
    bpy.context.view_layer.update()
    parts = [o for o in root.children_recursive if o.type == 'MESH']
    mats, bms = [], bmesh.new()
    for o in parts:
        me = o.data
        loc = root.matrix_world.inverted() @ o.matrix_world
        tmp = bpy.data.meshes.new('tmp')
        b = bmesh.new(); b.from_mesh(me)
        bmesh.ops.transform(b, matrix=loc, verts=b.verts)
        if loc.determinant() < 0:
            bmesh.ops.reverse_faces(b, faces=b.faces)
        idx = []
        for m in me.materials:
            if m not in mats:
                mats.append(m)
            idx.append(mats.index(m))
        for f in b.faces:
            f.material_index = idx[f.material_index] if idx else 0
        b.to_mesh(tmp); b.free()
        bms.from_mesh(tmp); bpy.data.meshes.remove(tmp)
    me = bpy.data.meshes.new(name)
    bms.to_mesh(me); bms.free()
    for m in mats:
        me.materials.append(m)
    for o in parts:
        bpy.data.objects.remove(o)
    out = bpy.data.objects.new(name, me)
    COL.objects.link(out)
    out.matrix_world = root.matrix_world
    bpy.data.objects.remove(root)
    out.name = name
    return out


# ---------------------------------------------------------------- Ansichten
def render(body, rad, nabe):
    out = os.path.join(HERE, 'render')
    os.makedirs(out, exist_ok=True)
    sc = bpy.context.scene
    for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT', 'BLENDER_WORKBENCH'):
        try:
            sc.render.engine = eng
            break
        except TypeError:
            continue
    sc.render.resolution_x, sc.render.resolution_y = 1400, 900
    world = bpy.data.worlds.new('Welt'); sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.62, 0.70, 0.80, 1)
    bg.inputs['Strength'].default_value = 1.0
    sun = bpy.data.objects.new('Sonne', bpy.data.lights.new('Sonne', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(45), math.radians(15), math.radians(-35))
    COL.objects.link(sun)
    floor = bmesh.new()
    bmesh.ops.create_grid(floor, x_segments=1, y_segments=1, size=40)
    obj('Boden', floor, mat('Boden', srgb('#5d6064'), 0.85), None, None)
    wc = bpy.data.collections.new('Radsatz')
    for o in (rad, nabe):
        wc.objects.link(o)
        COL.objects.unlink(o)
    for x in (AXLE, -AXLE):
        for side in (1, -1):
            inst = bpy.data.objects.new('Radbild', None)
            inst.instance_type = 'COLLECTION'
            inst.instance_collection = wc
            inst.location = (x, -side * 0.86, R_TIRE)
            if side < 0:
                inst.scale = (1, -1, 1)
            COL.objects.link(inst)
    cam = bpy.data.objects.new('Kamera', bpy.data.cameras.new('Kamera'))
    COL.objects.link(cam)
    sc.camera = cam
    views = {'vorn_rechts': ((5.2, -5.4, 1.9), (0, 0, 0.6), 30), 'hinten_links': ((-5.6, 5.2, 2.4), (0, 0, 0.7), 30),
             'seite': ((0.0, -9.5, 0.9), (0, 0, 0.7), 30), 'oben': ((0.01, 0, 11), (0, 0, 0), 30),
             'front': ((8.0, 0, 0.9), (0, 0, 0.6), 30), 'rad': ((2.7, -2.2, 0.6), (1.3, -0.86, 0.34), 35)}
    only = [a for a in ARGS if a in views]
    for name, (loc, t, lens) in views.items():
        if only and name not in only:
            continue
        cam.data.lens = lens
        cam.location = loc
        cam.rotation_euler = (Vector(t) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(out, name + '.png')
        bpy.ops.render.render(write_still=True)


def render_nice(body, rad, nabe):
    """Drei Bilder zum Anschauen: Himmel als Licht, Sonne mit weichem Schatten, Asphalt, Kamera auf Augenhöhe."""
    out = os.path.join(HERE, 'render')
    os.makedirs(out, exist_ok=True)
    sc = bpy.context.scene
    for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        try:
            sc.render.engine = eng
            break
        except TypeError:
            continue
    for attr, val in (('use_raytracing', True), ('taa_render_samples', 128), ('use_shadows', True),
                      ('shadow_ray_count', 2), ('shadow_step_count', 12)):
        try:
            setattr(sc.eevee, attr, val)
        except (AttributeError, TypeError):
            pass
    try:
        sc.view_settings.view_transform = 'AgX'
        sc.view_settings.look = 'AgX - Medium High Contrast'
    except TypeError:
        pass
    sc.render.resolution_x, sc.render.resolution_y = 1920, 1200
    world = bpy.data.worlds.new('Himmel'); sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes['Background']
    try:
        sky = nt.nodes.new('ShaderNodeTexSky')
        for t in ('NISHITA', 'MULTIPLE_SCATTERING', 'SINGLE_SCATTERING'):
            try:
                sky.sky_type = t
                break
            except TypeError:
                continue
        try:
            sky.sun_elevation, sky.sun_rotation = math.radians(28), math.radians(215)
        except AttributeError:
            pass
        nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
        bg.inputs['Strength'].default_value = 0.22
    except RuntimeError:
        bg.inputs['Color'].default_value = (0.5, 0.62, 0.8, 1)
    sun = bpy.data.objects.new('Sonne', bpy.data.lights.new('Sonne', 'SUN'))
    sun.data.energy = 3.4
    sun.data.angle = math.radians(3)
    sun.rotation_euler = (math.radians(62), 0, math.radians(215 - 90))
    COL.objects.link(sun)
    floor = bmesh.new()
    bmesh.ops.create_grid(floor, x_segments=1, y_segments=1, size=60)
    obj('Asphalt', floor, mat('Asphalt', srgb('#3a3c3f'), 0.55), None, None)
    wc = bpy.data.collections.new('Radsatz')
    for o in (rad, nabe):
        wc.objects.link(o)
        COL.objects.unlink(o)
    for x in (AXLE, -AXLE):
        for side in (1, -1):
            inst = bpy.data.objects.new('Radbild', None)
            inst.instance_type = 'COLLECTION'
            inst.instance_collection = wc
            inst.location = (x, -side * 0.86, R_TIRE)
            inst.rotation_euler = (0, 0, math.radians(-14) if x > 0 else 0)   # Vorderräder leicht eingeschlagen
            if side < 0:
                inst.scale = (1, -1, 1)
            COL.objects.link(inst)
    cam = bpy.data.objects.new('Kamera', bpy.data.cameras.new('Kamera'))
    COL.objects.link(cam)
    sc.camera = cam
    views = {'schoen_vorn': ((6.2, -4.6, 1.15), (0.1, 0, 0.62), 50),
             'schoen_seite': ((0.4, -10.5, 1.0), (0.0, 0, 0.68), 50),
             'schoen_hinten': ((-6.0, 4.4, 1.9), (-0.2, 0, 0.72), 50),
             'schoen_heck': ((-5.2, 2.2, 1.35), (-2.0, 0, 0.66), 55)}
    only = [a for a in ARGS if a in views]
    for name, (loc, t, lens) in views.items():
        if only and name not in only:
            continue
        cam.data.lens = lens
        cam.location = loc
        cam.rotation_euler = (Vector(t) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(out, name + '.png')
        bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------- Ablauf
body = join_children(build_body(), 'Karosserie')
rad = build_wheel()
rad = join_children(rad, 'Rad')
nabe = join_children(build_hub(), 'Nabe')

for o in bpy.data.objects:
    o.select_set(o.name in ('Karosserie', 'Rad', 'Nabe'))
os.makedirs(os.path.join(ROOT, 'models'), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'models', 'rally.glb'), export_format='GLB', use_selection=True,
                          export_yup=True, export_apply=True, export_animations=False, export_extras=False,
                          export_draco_mesh_compression_enable=False)
print('DREIECKE', sum(len(o.data.polygons) for o in (body, rad, nabe)), 'MATERIALIEN', len(body.data.materials))
if 'render' in ARGS:
    render(body, rad, nabe)
elif 'schoen' in ARGS:
    render_nice(body, rad, nabe)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'rally.blend'))
