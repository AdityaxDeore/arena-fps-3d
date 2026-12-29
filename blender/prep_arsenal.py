# Headless Blender: the 14 arsenal guns of STRIKE PROTOCOL v6 from Quaternius "Ultimate Gun Pack" (CC0, OpenGameArt) base meshes,
# each with signature modifications (furniture, mags, scopes, drums, suppressors, stocks) and PBR steel/polymer/wood/tan materials.
# Same conventions as prep_weapons.py: metres, muzzle +X, up +Y (glTF), FIRING-FIST CENTRE AT THE MODEL ORIGIN.
#   blender -b --factory-startup -P blender/prep_arsenal.py -- PACK_OBJ_DIR OUT_DIR [CONTACT.png] [only,names]
import sys, math, bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
src, out_dir = args[0], args[1]
contact = args[2] if len(args) > 2 and args[2] != '-' else None
only = set(args[3].split(',')) if len(args) > 3 else None

def clear(): bpy.ops.wm.read_factory_settings(use_empty=True)

def load(name):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.wm.obj_import(filepath=f'{src}/{name}.obj')
    objs = list(bpy.context.selected_objects)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(objs) > 1: bpy.ops.object.join()
    return bpy.context.view_layer.objects.active

def pbr(name, rgb, metal, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    return m
MAT = {
  'steel':  lambda: pbr('Gunmetal',  (0.055, 0.058, 0.062), 0.85, 0.38),
  'steelL': lambda: pbr('SteelBright', (0.42, 0.43, 0.44), 0.92, 0.28),   # Desert Eagle slide (hard-chrome-ish)
  'poly':   lambda: pbr('Polymer',   (0.03, 0.032, 0.034), 0.0, 0.62),
  'wood':   lambda: pbr('Walnut',    (0.2, 0.085, 0.035), 0.0, 0.5),
  'tan':    lambda: pbr('TanPoly',   (0.42, 0.32, 0.18), 0.0, 0.58),      # FDE polymer (SCAR)
  'olive':  lambda: pbr('Olive',     (0.1, 0.12, 0.06), 0.1, 0.55),
  'brass':  lambda: pbr('Brass',     (0.55, 0.38, 0.12), 0.9, 0.34),
  'rubber': lambda: pbr('Rubber',    (0.012, 0.012, 0.012), 0.0, 0.85),
  'glass':  lambda: pbr('Lens',      (0.01, 0.02, 0.03), 0.0, 0.05),
}
# pack material slot -> our PBR; per-gun overrides below
DEFAULT = {'Wood': 'wood', 'DarkWood': 'wood', 'Black': 'poly', 'DarkMetal': 'steel', 'Metal': 'steel', 'LightMetal': 'steel',
           'Grey': 'steel', 'Glass': 'glass', 'Green': 'olive', 'Main': 'poly', 'MainDark': 'steel', 'MainLight': 'poly'}

def restyle(o, over=None):
    m = dict(DEFAULT); m.update(over or {})
    for i, slot in enumerate(o.material_slots):
        o.material_slots[i].material = MAT[m.get(slot.material.name, 'poly')]()

def box(name, loc, dim, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; o.scale = dim
    bpy.ops.object.transform_apply(scale=True)
    bev = o.modifiers.new('b', 'BEVEL'); bev.width = min(dim) * 0.12; bev.segments = 2
    o.data.materials.append(MAT[mat]()); return o

def cyl(name, loc, r, depth, mat, axis='X', verts=24, r2=None):
    rot = {'X': (0, math.pi / 2, 0), 'Y': (math.pi / 2, 0, 0), 'Z': (0, 0, 0)}[axis]
    if r2 is None: bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    else: bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; bpy.ops.object.shade_smooth(); o.data.materials.append(MAT[mat]()); return o

def torus(name, loc, R, r, mat, axis='X'):
    rot = {'X': (0, math.pi / 2, 0), 'Y': (math.pi / 2, 0, 0), 'Z': (0, 0, 0)}[axis]
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=24, minor_segments=8, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; bpy.ops.object.shade_smooth(); o.data.materials.append(MAT[mat]()); return o

def scale_all(o, s):
    o.scale = (s, s, s); bpy.ops.object.transform_apply(scale=True)

def place(o, x, z, y=0, by='min'):
    """move accessory so its rear-bottom sits at x, z (pack units)"""
    bb = [Vector(c) for c in o.bound_box]
    ox = min(c.x for c in bb) if by == 'min' else (min(c.x for c in bb) + max(c.x for c in bb)) / 2
    o.location = (x - ox, y - (min(c.y for c in bb) + max(c.y for c in bb)) / 2, z - min(c.z for c in bb)); bpy.ops.object.transform_apply(location=True)

def delete_verts(o, cond):
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
    for v in o.data.vertices: v.select = cond(v.co)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.delete(type='VERT'); bpy.ops.object.mode_set(mode='OBJECT')

def top_z(o): return max(c[2] for c in o.bound_box)
def barrel_z(o):
    zs = sorted(v.co.z for v in o.data.vertices if v.co.x > o.dimensions.x * 0.55 + min(c[0] for c in o.bound_box))
    return zs[len(zs) // 2]

def wood_stock(o, xmax=-0.2):
    """repaint the stock (faces rear of xmax, below the barrel line, not glass) in walnut; call BEFORE scaling"""
    bz = barrel_z(o); o.data.materials.append(MAT['wood']()); wi = len(o.data.materials) - 1
    for p in o.data.polygons:
        if p.center.x < xmax and p.center.z < bz + 0.1 and o.material_slots[p.material_index].material.name != 'Lens': p.material_index = wi

def finish(objs, name, fist=(0, 0, 0)):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ys = [c[1] for c in o.bound_box]
    o.location = (-fist[0], -(min(ys) + max(ys)) / 2, -fist[2]); bpy.ops.object.transform_apply(location=True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.object.mode_set(mode='OBJECT')
    bb = [Vector(c) for c in o.bound_box]
    print('WEAPON', name, dict(len=round(max(c.x for c in bb) - min(c.x for c in bb), 3), h=round(max(c.z for c in bb) - min(c.z for c in bb), 3), tris=len(o.data.polygons)))
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f'{out_dir}/{name}.glb', export_format='GLB', use_selection=True, export_yup=True, export_apply=True)
    return o

def acc(name, S, over=None):
    a = load('Accessories/' + name); restyle(a, over); scale_all(a, S); return a

GUNS = {}
def gun(fn): GUNS[fn.__name__] = fn; return fn

# ---------------------------------------------------------------- assault rifles
@gun
def ak47():  # AssaultRifle_2: walnut stock + handguard, slab receiver, curved 30-rd mag -> 0.88 m
    o = load('AssaultRifle_2'); S = 0.88 / o.dimensions.x; restyle(o); scale_all(o, S)
    return finish([o], 'ak47', fist=(-0.1 * S, 0, 0))

@gun
def scar():  # AssaultRifle2_3 receiver in FDE tan + chunky top cover + boxy adjustable stock with rubber pad -> ~0.93 m
    o = load('AssaultRifle2_3'); S = 0.2
    restyle(o, {'Main': 'tan', 'MainLight': 'tan', 'MainDark': 'steel'}); scale_all(o, S)
    P = [o,
         box('Stock', (-0.73 * S, 0, 0.42 * S), (0.9 * S, 0.3 * S, 0.5 * S), 'tan'),
         box('StockTube', (-0.3 * S, 0, 0.62 * S), (0.4 * S, 0.12 * S, 0.1 * S), 'steel'),
         box('Pad', (-1.2 * S, 0, 0.42 * S), (0.06 * S, 0.32 * S, 0.6 * S), 'rubber')]
    return finish(P, 'scar', fist=(-0.1 * S + 0.0, 0, 0))

@gun
def aug():  # Bullpup_2 in olive-black polymer + the pack's Scope_1 as the integral optic -> 0.75 m
    o = load('Bullpup_2'); S = 0.2; restyle(o, {'Main': 'olive', 'MainLight': 'poly', 'MainDark': 'steel'}); scale_all(o, S)
    sc = acc('Scope_1', S * 0.75); place(sc, 0.2 * S, top_z(o) - 0.02 * S)
    return finish([o, sc], 'aug', fist=(-0.1 * S, 0, -0.05 * S))

@gun
def m416():  # AssaultRifle2_2 (rail, straight mag) + suppressor-ready short can on the muzzle -> 0.88 m
    o = load('AssaultRifle2_2'); S = 0.18; restyle(o); scale_all(o, S)
    mz = max(c[0] for c in o.bound_box)
    sil = acc('Silencer_Short', S * 1.2); place(sil, mz - 0.1 * S, barrel_z(o) - 0.16 * S + 0.0)
    return finish([o, sil], 'm416', fist=(-0.12 * S, 0, 0))

# ---------------------------------------------------------------- snipers
def strip_scope(o, S):
    bz = barrel_z(o)
    delete_verts(o, lambda c: c.z > bz + 0.1 and -0.6 < c.x < 2.0)

@gun
def kar98():  # SniperRifle_6: walnut bolt rifle, scope removed for iron sights -> 1.1 m
    o = load('SniperRifle_6'); S = 1.1 / o.dimensions.x; strip_scope(o, S); restyle(o, {'Black': 'steel'}); wood_stock(o, 0.4); scale_all(o, S)
    return finish([o], 'kar98', fist=(-0.02 * S, 0, -0.1 * S))

@gun
def dragunov():  # SniperRifle_4 (slim skeleton stock, long barrel, PSO-style scope) + walnut furniture -> 1.2 m
    o = load('SniperRifle_4'); S = 1.2 / o.dimensions.x; restyle(o, {'Black': 'poly'}); bz = barrel_z(o)
    o.data.materials.append(MAT['wood']()); wi = len(o.data.materials) - 1
    for p in o.data.polygons:
        if p.center.x < -0.2 and p.center.z < bz + 0.1 and o.material_slots[p.material_index].material.name != 'Lens': p.material_index = wi
    scale_all(o, S)
    hg = box('Handguard', (2.1 * S, 0, bz * S - 0.05 * S), (1.6 * S, 0.2 * S, 0.17 * S), 'wood')
    return finish([o, hg], 'dragunov', fist=(-0.02 * S, 0, -0.1 * S))

# ---------------------------------------------------------------- SMGs
@gun
def mp5():  # SubmachineGun_4: compact receiver, curved 30-rd mag; add a telescoping steel stock -> 0.68 m
    o = load('SubmachineGun_4'); S = 0.26; restyle(o); scale_all(o, S)
    z = top_z(o) * 0.55
    P = [o] + [cyl(f'Rod{s}', (-0.75 * S, s * 0.0, z + s * 0.12 * S), 0.04 * S, 1.0 * S, 'steel') for s in (-1, 1)]
    P.append(box('Butt', (-1.28 * S, 0, z), (0.12 * S, 0.14 * S, 0.5 * S), 'poly'))
    return finish(P, 'mp5', fist=(-0.05 * S, 0, 0))

@gun
def uzi():  # SubmachineGun_1: boxy compact, mag in the grip + wire folding stock -> 0.46 m (stock open)
    o = load('SubmachineGun_1'); S = 0.17; restyle(o); scale_all(o, S)
    z = top_z(o) * 0.55
    P = [o]
    for s in (-1, 1): P.append(cyl(f'Wire{s}', (-0.55 * S, 0, z + s * 0.16 * S), 0.03 * S, 1.2 * S, 'steel'))
    P.append(box('Butt', (-1.15 * S, 0, z), (0.05 * S, 0.14 * S, 0.45 * S), 'steel'))
    return finish(P, 'uzi', fist=(-0.05 * S, 0, 0))

@gun
def vector():  # SubmachineGun_3 (angular body, vertical foregrip, rod stock) + short can -> 0.55 m
    o = load('SubmachineGun_3'); S = 0.16; restyle(o, {'Grey': 'poly'}); scale_all(o, S)
    mz = max(c[0] for c in o.bound_box)
    sil = acc('Silencer_Short', S * 1.1); place(sil, mz - 0.05 * S, barrel_z(o) - 0.16 * S)
    return finish([o, sil], 'vector', fist=(-0.05 * S, 0, 0))

# ---------------------------------------------------------------- LMG
@gun
def mg3():  # AssaultRifle_5 receiver, mag removed; perforated 0.55 m barrel shroud, belt box + belt, bipod, carry handle -> 1.2 m
    o = load('AssaultRifle_5'); S = 0.17; restyle(o)
    delete_verts(o, lambda c: 0.25 < c.x < 1.4 and c.z < -0.1); scale_all(o, S)
    mz = max(c[0] for c in o.bound_box)
    P = [o]
    P.append(cyl('Shroud', (mz - 0.15, 0, 0.24 * S), 0.034, 0.5, 'steel'))
    for k in range(6): P.append(torus(f'Vent{k}', (mz - 0.34 + k * 0.07, 0, 0.24 * S), 0.035, 0.005, 'rubber'))
    P.append(cyl('Barrel', (mz + 0.2, 0, 0.24 * S), 0.012, 0.3, 'steel'))
    P.append(box('BeltBox', (0.6 * S, 0, -0.1 * S), (0.9 * S, 0.5 * S, 0.6 * S), 'olive'))
    for k in range(5): P.append(box(f'Link{k}', (0.65 * S - k * 0.09 * S, 0, -0.02 * S + k * 0.0), (0.07 * S, 0.1 * S, 0.1 * S), 'brass'))
    P.append(box('Handle', (0.3 * S, 0, 0.62 * S), (0.5 * S, 0.1 * S, 0.1 * S), 'steel'))
    bip = acc('Bipod', S); place(bip, mz - 0.3, 0.24 * S - 0.35 * S); P.append(bip)
    return finish(P, 'mg3', fist=(-0.1 * S, 0, 0))

# ---------------------------------------------------------------- shotguns
@gun
def s686():  # Shotgun_SawedOff (side-by-side barrels, hammers) + walnut full stock -> 1.0 m
    o = load('Shotgun_SawedOff'); S = 0.19; restyle(o); scale_all(o, S)
    st = box('Stock', (-0.35 * S, 0, 0.02 * S), (1.9 * S, 0.3 * S, 0.5 * S), 'wood', rot=(0, -0.16, 0))
    pad = box('Pad', (-1.3 * S, 0, 0.16 * S), (0.08 * S, 0.32 * S, 0.6 * S), 'rubber', rot=(0, -0.16, 0))
    return finish([o, st, pad], 's686', fist=(0.0, 0, -0.05 * S))

@gun
def aa12():  # Shotgun_1 (long receiver, shrouded barrel) + 32-rd drum magazine -> 0.99 m
    o = load('Shotgun_1'); S = 0.19; restyle(o, {'LightMetal': 'steel', 'Metal': 'poly'}); scale_all(o, S)
    dr = cyl('Drum', (0.5 * S, 0, -0.45 * S), 0.38 * S, 0.3 * S, 'steelL', axis='Y', verts=32); bpy.ops.object.shade_flat()
    P = [o, dr,
         torus('DrumRim', (0.5 * S, 0, -0.45 * S), 0.38 * S, 0.035 * S, 'rubber', axis='Y'),
         box('DrumStem', (0.5 * S, 0, -0.1 * S), (0.3 * S, 0.22 * S, 0.3 * S), 'poly')]
    return finish(P, 'aa12', fist=(-0.1 * S, 0, -0.05 * S))

# ---------------------------------------------------------------- pistol + launcher
@gun
def deagle():  # Pistol_4: big frame, in bright steel + polymer grip -> 0.27 m
    o = load('Pistol_4'); S = 0.27 / o.dimensions.x; restyle(o, {'Metal': 'steelL', 'LightMetal': 'steelL', 'Black': 'poly'}); scale_all(o, S)
    return finish([o], 'deagle', fist=(-0.02 * S, 0, 0))

@gun
def launcher():  # Shotgun_ShortStock stock+receiver, barrel/pump cut; fat 40 mm tube, 6-round revolving drum, brass muzzle ring -> ~0.9 m
    o = load('Shotgun_ShortStock'); S = 0.2; restyle(o)
    delete_verts(o, lambda c: c.x > 1.1); scale_all(o, S)
    P = [o, cyl('Tube', (2.3 * S, 0, 0.2 * S), 0.26 * S, 2.4 * S, 'olive'),
         torus('Muzzle', (3.5 * S, 0, 0.2 * S), 0.27 * S, 0.04 * S, 'brass'),
         cyl('Drum', (0.85 * S, 0, 0.2 * S), 0.42 * S, 0.5 * S, 'steelL', axis='X', verts=8),
         torus('DrumRim', (0.65 * S, 0, 0.2 * S), 0.5 * S, 0.04 * S, 'brass'),
         box('FrontSight', (3.2 * S, 0, 0.55 * S), (0.05 * S, 0.05 * S, 0.14 * S), 'steel'),
         box('Foregrip', (1.9 * S, 0, -0.12 * S), (0.18 * S, 0.14 * S, 0.5 * S), 'poly')]
    return finish(P, 'launcher', fist=(0.0, 0, -0.05 * S))

clear(); built = {}
for k, fn in GUNS.items():
    if only and k not in only: continue
    try:
        built[k] = fn()
    except Exception as e:
        print('FAIL', k, e)

if contact:
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 16; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[1].default_value = 1.4
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3.5; sun.rotation_euler = (0.8, 0.3, 0.6); sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
    n = len(built); cols = 3; rows = (n + cols - 1) // cols
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = cols * 1.5; cam.rotation_euler = (math.pi / 2, 0, 0)
    cam.location = (cols * 1.5 / 2 + 0.2, -10, -(rows - 1) * 0.55 / 2)
    sc.render.resolution_x = 1800; sc.render.resolution_y = int(1800 * (rows * 0.55 + 0.4) / (cols * 1.5 + 0.9))
    cam.data.ortho_scale = cols * 1.5 + 0.9
    for i, (k, ob) in enumerate(built.items()):
        ob.location = ((i % cols) * 1.5 + 0.7, 0, -(i // cols) * 0.55)
    sc.render.filepath = contact; bpy.ops.render.render(write_still=True)
