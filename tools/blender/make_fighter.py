"""Builds the shared fighter base mesh + rig headlessly and exports assets/fighter.glb.

Run:  npm run fighter   (python3 with the `bpy` module: pip install bpy==5.2.5; set BLENDER_PY to that python)

One low-poly stylised samurai body for every fighter. Colours are not baked: each vertex carries a
region id in UV.x (skin, robe, trim, hair, dark, under, straw, scarf) and the game tints regions per
character. Optional pieces (straw kasa, topknot, scarf) are separate objects the game shows or hides.
The rig matches the game's procedural driver skeleton (src/fx/characters.js), so animation stays
code-driven and frame-exact; no animation clips are exported.

All coordinates below are in the game's space (three.js: +Y up, +Z forward, -X = figure's right);
`B()` converts to Blender (+Z up, -Y forward).
"""
import math, os, sys
import bpy, bmesh
from mathutils import Vector, Matrix, Euler

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', 'fighter.raw.glb')  # quantized into src/assets by npm run fighter
REGION = dict(skin=0, robe=1, trim=2, hair=3, dark=4, under=5, straw=6, scarf=7)

def B(v):  # game -> blender
    return Vector((v[0], -v[2], v[1]))

# ---- skeleton (game space) -------------------------------------------------------------------
SHOULDER_Y, TORSO_Y, HIP_Y = 1.42, 0.92, 0.82
ARM_PITCH = 1.2          # rest arm direction: pitched down from forward (matches the game's bind pose)
UPPER, FORE, HANDL = 0.26, 0.22, 0.08
THIGH, SHIN = 0.38, 0.36

def arm_dir(side):
    # side -1 = right (-X). Slightly outward so the sleeves clear the body.
    e = Euler((ARM_PITCH, 0.0, 0.0), 'XYZ')
    d = Vector((0, 0, 1))
    # game pitch +X rotates +Z toward -Y
    d = Vector((0, -math.sin(ARM_PITCH), math.cos(ARM_PITCH)))
    return d.normalized()

def joints():
    J = {}
    J['root'] = (Vector((0, 0, 0)), Vector((0, 0.1, 0)), None)
    J['hips'] = (Vector((0, HIP_Y, 0)), Vector((0, TORSO_Y, 0)), 'root')
    J['spine'] = (Vector((0, TORSO_Y, 0)), Vector((0, SHOULDER_Y, 0)), 'hips')
    J['head'] = (Vector((0, 1.5, 0)), Vector((0, 1.78, 0)), 'spine')
    for side, n in ((-1, 'R'), (1, 'L')):
        s = Vector((0.27 * side, SHOULDER_Y, 0.05))
        d = arm_dir(side)
        e = s + d * UPPER
        w = s + d * (UPPER + FORE)
        J['upperarm.' + n] = (s, e, 'spine')
        J['forearm.' + n] = (e, w, 'upperarm.' + n)
        J['hand.' + n] = (w, w + d * HANDL, 'forearm.' + n)
        h = Vector((0.11 * side, HIP_Y, 0))
        k = h + Vector((0, -THIGH, 0.0))
        a = k + Vector((0, -SHIN, 0))
        J['thigh.' + n] = (h, k, 'hips')
        J['shin.' + n] = (k, a, 'thigh.' + n)
        J['foot.' + n] = (a, a + Vector((0, -0.02, 0.14)), 'shin.' + n)
    return J
J = joints()

# ---- geometry helpers ------------------------------------------------------------------------
class Part:
    def __init__(self, obj='Body'):
        self.obj = obj
        self.verts, self.faces, self.smooth, self.region, self.weights = [], [], [], [], []

parts = {}
FLIPPED = []
def part(obj):
    if obj not in parts: parts[obj] = Part(obj)
    return parts[obj]

def add_bm(bm, region, weight_fn, obj='Body', smooth=True, keep=None):
    """Append a bmesh (already in game space) to an output object."""
    P = part(obj)
    if keep:
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep(v.co)], context='VERTS')
    bm.verts.index_update()
    # Winding check: every piece must face outward (glTF front faces are counter-clockwise, and
    # three.js culls back faces, so an inward piece shows up as see-through). Face normals from the
    # vertex order are compared with the direction from the piece's centre; inward pieces are flipped.
    cen = sum((v.co for v in bm.verts), Vector()) / max(1, len(bm.verts))
    out_score = 0.0
    for fc in bm.faces:
        n = Vector()
        vs = [v.co for v in fc.verts]
        for i in range(len(vs)):  # Newell normal (area-weighted)
            a, b = vs[i], vs[(i + 1) % len(vs)]
            n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
        fcen = sum(vs, Vector()) / len(vs)
        out_score += n.dot(fcen - cen)
    if out_score < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        FLIPPED.append(f'{obj}/{region}@{sys._getframe(1).f_lineno}')
    base = len(P.verts)
    for v in bm.verts:
        P.verts.append(v.co.copy())
        P.weights.append(weight_fn(v.co))
    for f in bm.faces:
        P.faces.append([base + v.index for v in f.verts])
        P.smooth.append(smooth)
        P.region.append(REGION[region])
    bm.free()

def tube(p0, p1, r0, r1, segs=8, rings=1, scale=(1, 1), cap=True, rot=0.0):
    """Tapered tube from p0 to p1 (game space). scale squashes the cross-section (local x, local z)."""
    bm = bmesh.new()
    axis = (p1 - p0)
    L = axis.length
    ax = axis.normalized()
    ref = Vector((1, 0, 0)) if abs(ax.x) < 0.9 else Vector((0, 0, 1))
    u = ref.cross(ax).normalized(); w = ax.cross(u).normalized()
    if rot: u, w = (u * math.cos(rot) + w * math.sin(rot)), (w * math.cos(rot) - u * math.sin(rot))
    loops = []
    for i in range(rings + 1):
        t = i / rings
        r = r0 + (r1 - r0) * t
        c = p0 + axis * t
        ring = []
        for k in range(segs):
            a = 2 * math.pi * k / segs
            ring.append(bm.verts.new(c + w * (math.cos(a) * r * scale[0]) + u * (math.sin(a) * r * scale[1])))
        loops.append(ring)
    for i in range(rings):
        for k in range(segs):
            a, b = loops[i][k], loops[i][(k + 1) % segs]
            c, d = loops[i + 1][(k + 1) % segs], loops[i + 1][k]
            bm.faces.new((a, b, c, d))
    if cap:
        bm.faces.new(list(reversed(loops[0])))
        bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

def sphere(c, r, scale=(1, 1, 1), segs=12, rings=8):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    for v in bm.verts:
        v.co = Vector((v.co.x * scale[0], v.co.z * scale[1], v.co.y * scale[2])) + c
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

def boxm(c, size, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        p = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        if rot: p = rot @ p
        v.co = p + c
    return bm

def cone(c, r, h, segs=14):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=0.0, depth=h)
    for v in bm.verts:
        v.co = Vector((v.co.x, v.co.z, v.co.y)) + c
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

def W(**kw):
    return lambda co: kw

def smooth01(x):
    x = max(0.0, min(1.0, x)); return x * x * (3 - 2 * x)

# ---- body ----------------------------------------------------------------------------------------
# head + hair
add_bm(sphere(Vector((0, 1.64, 0.01)), 0.135, (0.95, 1.12, 1.0)), 'skin', W(head=1))
add_bm(sphere(Vector((0, 1.665, -0.012)), 0.142, (1.0, 1.08, 1.03)), 'hair', W(head=1),
       keep=lambda co: not (co.z > 0.07 and co.y < 1.72) and co.y > 1.58)
# ears/nose hint
add_bm(boxm(Vector((0, 1.625, 0.13)), (0.025, 0.04, 0.03)), 'skin', W(head=1), smooth=False)
# eyes + brows (hair region = near black)
for sx in (-1, 1):
    add_bm(boxm(Vector((0.045 * sx, 1.652, 0.122)), (0.035, 0.012, 0.02)), 'hair', W(head=1), smooth=False)
    add_bm(boxm(Vector((0.047 * sx, 1.685, 0.118)), (0.045, 0.012, 0.02), rot=Matrix.Rotation(0.18 * sx, 3, 'Z')), 'hair', W(head=1), smooth=False)
# neck
add_bm(tube(Vector((0, 1.40, 0)), Vector((0, 1.56, 0.0)), 0.06, 0.055, 8), 'skin', W(head=0.5, spine=0.5))

def torso_w(co):
    t = smooth01((co.y - 0.88) / 0.25)
    return {'spine': t, 'hips': 1 - t} if t < 1 else {'spine': 1}
# kimono torso: wide at the shoulders, narrowing to the waist
add_bm(tube(Vector((0, 0.86, 0)), Vector((0, 1.47, 0)), 0.2, 0.25, 10, rings=3, scale=(1.0, 0.72)), 'robe', torso_w)
# shoulder slope
add_bm(tube(Vector((0, 1.47, 0)), Vector((0, 1.53, 0)), 0.25, 0.08, 10, scale=(1.0, 0.72), cap=False), 'robe', W(spine=1))
# under-kimono collar: a V on the chest
for side in (-1, 1):
    p0 = Vector((0.085 * side, 1.52, 0.07)); p1 = Vector((0.0, 1.27, 0.155))
    add_bm(tube(p0, p1, 0.028, 0.022, 4, scale=(1.4, 0.5)), 'under', W(spine=1), smooth=False)
# obi (belt)
add_bm(tube(Vector((0, 0.86, 0)), Vector((0, 0.99, 0)), 0.215, 0.212, 12, scale=(1.0, 0.74)), 'trim', torso_w, smooth=False)
add_bm(boxm(Vector((0.12, 0.92, -0.15)), (0.1, 0.09, 0.05)), 'trim', W(hips=1), smooth=False)  # knot at the back

# hakama: pleated flared skirt from the waist to the ankles, split weights to the thighs/shins
def hakama_w(co):
    t = smooth01((0.84 - co.y) / 0.55)
    side = smooth01(0.5 + co.x / 0.22)
    lo = smooth01((0.45 - co.y) / 0.35) * 0.55
    wl, wr = t * side, t * (1 - side)
    out = {'hips': 1 - t}
    if wl > 1e-3: out['thigh.L'] = wl * (1 - lo); out['shin.L'] = wl * lo
    if wr > 1e-3: out['thigh.R'] = wr * (1 - lo); out['shin.R'] = wr * lo
    return out
hk = tube(Vector((0, 0.9, 0)), Vector((0, 0.07, 0)), 0.21, 0.37, 16, rings=6, scale=(1.0, 0.8), cap=False)
for v in hk.verts:  # pleats
    a = math.atan2(v.co.z, v.co.x)
    v.co.x += math.cos(a) * 0.012 * math.cos(a * 8) * (0.9 - v.co.y)
    v.co.z += math.sin(a) * 0.012 * math.cos(a * 8) * (0.9 - v.co.y)
add_bm(hk, 'robe', hakama_w)

# legs (only shins/feet really show under the hakama)
for side, n in ((-1, 'R'), (1, 'L')):
    h, k, a = J['thigh.' + n][0], J['shin.' + n][0], J['foot.' + n][0]
    add_bm(tube(h, k + Vector((0, 0.02, 0)), 0.085, 0.07, 8, rings=2), 'robe', lambda co, n=n: {'thigh.' + n: 1})
    def shin_w(co, n=n, ky=k.y):
        t = smooth01((ky - co.y + 0.06) / 0.12)
        return {'shin.' + n: t, 'thigh.' + n: 1 - t}
    add_bm(tube(k + Vector((0, 0.04, 0)), a + Vector((0, 0.02, 0)), 0.065, 0.05, 8, rings=2), 'dark', shin_w)
    add_bm(boxm(a + Vector((0, -0.035, 0.05)), (0.1, 0.07, 0.24)), 'dark', lambda co, n=n: {'foot.' + n: 1}, smooth=False)

# arms: wide kimono sleeve over the upper arm, bare forearm with a dark wrist wrap, hand
for side, n in ((-1, 'R'), (1, 'L')):
    s, e = J['upperarm.' + n][0], J['forearm.' + n][0]
    w = J['hand.' + n][0]
    d = (e - s).normalized()
    def sleeve_w(co, n=n, s=s, d=d):
        t = smooth01(((co - s).dot(d) - UPPER + 0.03) / 0.06)
        return {'upperarm.' + n: 1 - t, 'forearm.' + n: t} if t > 0 else {'upperarm.' + n: 1}
    add_bm(tube(s - d * 0.04, e + d * 0.05, 0.085, 0.12, 8, rings=2, scale=(1.0, 0.75)), 'robe', sleeve_w)
    add_bm(tube(e, w, 0.045, 0.04, 7, rings=2), 'skin', lambda co, n=n: {'forearm.' + n: 1})
    add_bm(tube(w - d * 0.06, w, 0.05, 0.048, 7), 'dark', lambda co, n=n: {'forearm.' + n: 1}, smooth=False)
    add_bm(boxm(w + d * 0.05, (0.06, 0.09, 0.08), rot=Matrix.Rotation(-ARM_PITCH, 3, 'X')), 'skin',
           lambda co, n=n: {'hand.' + n: 1}, smooth=False)

# ---- optional pieces -------------------------------------------------------------------------
add_bm(tube(Vector((0, 1.76, -0.03)), Vector((0, 1.83, -0.12)), 0.035, 0.03, 6), 'hair', W(head=1), obj='Topknot')
# long tied-back hair and a hachimaki headband (the spear fighter)
add_bm(tube(Vector((0, 1.75, -0.125)), Vector((0, 1.58, -0.2)), 0.05, 0.04, 7, rings=2), 'hair', W(head=1), obj='Ponytail')
add_bm(tube(Vector((0, 1.58, -0.2)), Vector((0, 1.28, -0.2)), 0.04, 0.012, 7, rings=3), 'hair', W(head=1), obj='Ponytail')
add_bm(tube(Vector((0, 1.69, -0.006)), Vector((0, 1.725, -0.006)), 0.153, 0.151, 16, cap=False), 'trim', W(head=1), obj='Hachimaki', smooth=False)
for sx in (-1, 1):
    add_bm(tube(Vector((0.02 * sx, 1.70, -0.15)), Vector((0.07 * sx, 1.52, -0.21)), 0.022, 0.018, 5, scale=(1.6, 0.35)), 'trim',
           W(head=1), obj='Hachimaki', smooth=False)
kasa = cone(Vector((0, 1.86, 0.0)), 0.44, 0.24, 16)
add_bm(kasa, 'straw', W(head=1), obj='Kasa', smooth=False)
add_bm(tube(Vector((0, 1.44, 0)), Vector((0, 1.53, 0)), 0.17, 0.12, 12, scale=(1.0, 0.85)), 'scarf', W(spine=1), obj='Scarf')
add_bm(tube(Vector((0.05, 1.47, -0.15)), Vector((0.1, 1.16, -0.3)), 0.06, 0.05, 6, scale=(1.8, 0.3)), 'scarf',
       lambda co: {'spine': 1}, obj='Scarf', smooth=False)

# ---- build the Blender scene -------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
arm_data = bpy.data.armatures.new('Rig')
rig = bpy.data.objects.new('Rig', arm_data)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for name, (h, t, parent) in J.items():
    eb = arm_data.edit_bones.new(name)
    eb.head = B(h); eb.tail = B(t)
for name, (h, t, parent) in J.items():
    if parent: arm_data.edit_bones[name].parent = arm_data.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')

mat = bpy.data.materials.new('Fighter')
for P in parts.values():
    me = bpy.data.meshes.new(P.obj)
    me.from_pydata([B(v) for v in P.verts], [], P.faces)
    me.update()
    for poly, sm in zip(me.polygons, P.smooth): poly.use_smooth = sm
    uv = me.uv_layers.new(name='UVMap')
    for poly, rid in zip(me.polygons, P.region):
        for li in poly.loop_indices: uv.data[li].uv = ((rid + 0.5) / 16.0, 0.5)
    me.materials.append(mat)
    ob = bpy.data.objects.new(P.obj, me)
    bpy.context.scene.collection.objects.link(ob)
    for name in J: ob.vertex_groups.new(name=name)
    for i, wts in enumerate(P.weights):
        tot = sum(wts.values()) or 1.0
        for bname, wv in wts.items():
            if wv > 1e-4: ob.vertex_groups[bname].add([i], wv / tot, 'REPLACE')
    ob.parent = rig
    mod = ob.modifiers.new('Armature', 'ARMATURE'); mod.object = rig

tris = sum(len(p.faces) for p in parts.values())
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=False, export_skins=True,
                          export_yup=True, export_normals=True, export_texcoords=True, export_materials='PLACEHOLDER',
                          export_vertex_color='NONE', export_def_bones=False)
print('flipped to face outward:', FLIPPED or 'none')
print('wrote', os.path.abspath(OUT), 'faces', tris, 'bytes', os.path.getsize(OUT))
