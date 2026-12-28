# Headless Blender: pose the CC0 "fps arms (rigged only)" rig (OpenGameArt, para — see CREDITS.md) onto one weapon
# at its exact in-game viewmodel hold, dress it (fabric sleeves + leather gloves, inflated off the skin), bake the
# pose and export a static mesh in GAME CAMERA SPACE (glTF: camera at origin looking −Z, +Y up), so the game simply
# adds it to the viewmodel group next to the gun.
#   blender -b --factory-startup -P blender/prep_arms.py -- ARMS.blend GUN.glb OUT.glb PARAMS.json [RENDER.png]
# PARAMS: { gm: 16 floats (gun model matrix in camera space, column-major, from __qa.vm()),
#           grip: [x,y,z] firing-fist centre in gun model space, support: [x,y,z] | null (pistol: cup grip),
#           scale: rig units → metres, curlR / curlL: finger curls (rad), hdri: path }
import sys, json, math
import bpy, bmesh
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:]
src, gun_path, dst, params_path = argv[:4]
render_path = argv[4] if len(argv) > 4 else None
P = json.load(open(params_path))
S = P.get('scale', 0.105)

bpy.ops.wm.open_mainfile(filepath=src)
scene = bpy.context.scene
arm = next(o for o in scene.objects if o.type == 'ARMATURE')
body = next(o for o in scene.objects if o.type == 'MESH')
cam = scene.objects.get('Camera')
arm.animation_data_clear()  # the rig ships a keyed 'T-Pose' action that would override our pose on every re-evaluation
for o in [o for o in scene.objects if o.type == 'LIGHT']:
    bpy.data.objects.remove(o)

# ---- materials by dominant vertex group: hand/finger bones → glove, the rest → sleeve
names = {g.index: g.name for g in body.vertex_groups}
HAND = ('hand', 'palm_', 'f_', 'thumb')
me = body.data
def dominant(v):
    best, bw = None, -1
    for g in v.groups:
        if g.weight > bw: best, bw = names[g.group], g.weight
    return best or ''
is_hand = [dominant(v).startswith(HAND) for v in me.vertices]
me.materials.clear()
for n in ('Sleeve', 'Glove'):
    m = bpy.data.materials.get(n) or bpy.data.materials.new(n)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (0.11, 0.12, 0.14, 1) if n == 'Sleeve' else (0.035, 0.033, 0.03, 1)
        bsdf.inputs['Roughness'].default_value = 0.92 if n == 'Sleeve' else 0.6
    me.materials.append(m)
for p in me.polygons:
    h = sum(is_hand[i] for i in p.vertices)
    p.material_index = 1 if h * 2 > len(p.vertices) else 0

# ---- inflate: sleeve cloth ~6 mm off the skin, glove ~2 mm (rig units = metres / S)
bm = bmesh.new(); bm.from_mesh(me)
bm.normal_update()
for v in bm.verts:
    t = 0.0019 if is_hand[v.index] else 0.0062
    v.co += v.normal * (t / S)
bm.to_mesh(me); bm.free()

# ---- metre-scaled UVs for tiled fabric / leather
for o in scene.objects: o.select_set(False)
bpy.context.view_layer.objects.active = body; body.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.01)
bpy.ops.object.mode_set(mode='OBJECT')
uv = me.uv_layers.active.data
def tri_area2(a, b): return abs(a[0] * b[1] - a[1] * b[0]) / 2
uv_area = world_area = 0.0
for p in me.polygons:
    l = list(p.loop_indices)
    for i in range(1, len(l) - 1):
        a, b, c = uv[l[0]].uv, uv[l[i]].uv, uv[l[i + 1]].uv
        uv_area += tri_area2(b - a, c - a)
    world_area += p.area * S * S
k = math.sqrt(world_area / max(uv_area, 1e-9))
for d in uv: d.uv = d.uv * k

# ---- rig → game camera frame: author camera sits at (0,0,1.19) looking +Y (= glTF −Z after export), up +Z
root = bpy.data.objects.new('root', None); scene.collection.objects.link(root)
root.location = (0, 0, 1.19)
bpy.context.view_layer.update()
mw = arm.matrix_world.copy(); arm.parent = root; arm.matrix_world = mw
root.location = (0, 0, 0); root.scale = (S, S, S)
cam.parent = None; cam.matrix_world = Matrix.Rotation(math.pi / 2, 4, 'X')  # game camera: origin, looking +Y, up +Z
bpy.context.view_layer.update()
cam.data.sensor_fit = 'VERTICAL'; cam.data.angle_y = math.radians(74); cam.data.clip_start = 0.01

# ---- gun at its viewmodel hold: Blender world = C · gm · C⁻¹ (C: glTF Y-up → Blender Z-up)
C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
g = P['gm']; GM = Matrix([[g[c * 4 + r] for c in range(4)] for r in range(4)])
G = C @ GM @ C.inverted()
before = set(scene.objects)
bpy.ops.import_scene.gltf(filepath=gun_path)
gun_objs = [o for o in scene.objects if o not in before]
for o in gun_objs:
    if o.parent is None: o.matrix_world = G @ o.matrix_world
bpy.context.view_layer.update()
gp = lambda p: G @ (C @ Vector(p))  # gun-model point → Blender world
F = (G.to_3x3() @ (C.to_3x3() @ Vector((1, 0, 0)))).normalized()   # muzzle
U = (G.to_3x3() @ (C.to_3x3() @ Vector((0, 1, 0)))).normalized()   # gun up
R = F.cross(U).normalized()                                         # gun right

pb = arm.pose.bones
def place_hand(side, hole, along, palm, a=0.083, b=0.028):
    """hand.<side> so its fist hole lands on `hole`: bone +Y along the hand, bone +Z = palm (fingers curl to +Z)"""
    y = along.normalized(); z = (palm - y * palm.dot(y)).normalized(); x = y.cross(z)
    hand, ctl = pb['hand.' + side], pb['hand.%s.control' % side]
    Hc = arm.matrix_world @ hand.matrix; Cc = arm.matrix_world @ ctl.matrix
    sw = Hc.to_scale()
    wrist = hole - y * a - z * b
    Hd = Matrix.Translation(wrist) @ Matrix((x, y, z)).transposed().to_4x4() @ Matrix.Diagonal((sw.x, sw.y, sw.z, 1))
    Cd = Hd @ (Cc.inverted() @ Hc).inverted()
    ctl.matrix = arm.matrix_world.inverted() @ Cd
    bpy.context.view_layer.update()
    return wrist

def curl(side, c):
    for f, v in c.items():
        bone = pb.get('%s.%s' % (f, side))
        if bone is None: continue
        bone.rotation_mode = 'XYZ'
        bone.rotation_euler = Vector(v) if isinstance(v, list) else Vector((v, 0, 0))

hole_r = gp(P['grip'])
dR = P.get('dirR', [1, -0.42, -0.2]); nR = P.get('palmR', [0, -0.15, -1])
wr = place_hand('R', hole_r, F * dR[0] + U * dR[1] + R * dR[2], F * nR[0] + U * nR[1] + R * nR[2])
if P.get('support'):
    hole_l = gp(P['support']); dL = P.get('dirL', [0.75, 0, 0.65]); nL = P.get('palmL', [0, 1, 0.1])
else:  # pistol: support hand wraps the firing hand from the left, palm toward the gun
    o = P.get('cup', [0.005, -0.03, -0.036]); hole_l = hole_r + F * o[0] + U * o[1] + R * o[2]
    dL = P.get('dirL', [1, -0.6, 0.25]); nL = P.get('palmL', [0, 0.35, 1])
wl = place_hand('L', hole_l, F * dL[0] + U * dL[1] + R * dL[2], F * nL[0] + U * nL[1] + R * nL[2])
curl('R', P.get('curlR', {}))
curl('L', P.get('curlL', {}))
bpy.context.view_layer.update()
for s, w in (('R', wr), ('L', wl)):
    got = arm.matrix_world @ pb['hand.' + s].head
    print('[arms] wrist gap %s %.4f m' % (s, (got - arm.matrix_world @ pb['forearm.' + s].tail).length), 'hand', tuple(round(c, 3) for c in got), 'forearm', tuple(round(c, 3) for c in arm.matrix_world @ pb['forearm.' + s].head), 'upper', tuple(round(c, 3) for c in arm.matrix_world @ pb['upper_arm.' + s].head))
print('[arms] hole_r', tuple(round(c, 3) for c in hole_r), 'cam', tuple(round(c, 3) for c in cam.matrix_world.translation), 'hide_render', body.hide_render, body.hide_get())

_dg = bpy.context.evaluated_depsgraph_get(); _ev = body.evaluated_get(_dg); _m = _ev.to_mesh()
_ps = [body.matrix_world @ v.co for v in _m.vertices]
print('[arms] body bounds', [round(min(p[i] for p in _ps), 3) for i in range(3)], [round(max(p[i] for p in _ps), 3) for i in range(3)], 'mats', [m.name for m in body.data.materials])
_ev.to_mesh_clear()
if render_path:
    scene.render.engine = 'CYCLES'; scene.cycles.samples = int(P.get('samples', 24)); scene.cycles.device = 'CPU'; scene.cycles.sample_clamp_direct = 1.5; scene.cycles.sample_clamp_indirect = 0.8
    scene.render.resolution_x, scene.render.resolution_y = 960, 540; scene.render.resolution_percentage = 100
    scene.camera = cam
    w = scene.world or bpy.data.worlds.new('w'); scene.world = w; w.use_nodes = True
    nt = w.node_tree; env = nt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(P['hdri'])
    nt.links.new(env.outputs['Color'], nt.nodes['Background'].inputs['Color'])
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scene.collection.objects.link(sun)
    sun.data.energy = 3; sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    scene.render.filepath = render_path
    bpy.ops.render.render(write_still=True)

# ---- bake the pose into a static mesh in world (= game camera) space, export alone
dg = bpy.context.evaluated_depsgraph_get()
ev = body.evaluated_get(dg)
baked = bpy.data.meshes.new_from_object(ev, depsgraph=dg)
baked.transform(body.matrix_world)
out = bpy.data.objects.new('FPArms', baked); scene.collection.objects.link(out)
for poly in baked.polygons: poly.use_smooth = True
for o in list(scene.objects):
    if o is not out: o.select_set(False)
out.select_set(True); bpy.context.view_layer.objects.active = out
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', use_selection=True, export_yup=True,
                          export_apply=False, export_texcoords=True, export_normals=True, export_materials='EXPORT')
print('[arms] tris', sum(len(p.vertices) - 2 for p in baked.polygons))
