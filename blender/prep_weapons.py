# Headless Blender: Quaternius "Ultimate Gun Pack" (CC0, OpenGameArt) OBJs → game-ready viewmodel GLBs, plus the
# flamethrower, which is original Blender work (no pack model exists).
# Every export has: metres, muzzle +X, up +Y (glTF), and the FIRING-FIST CENTRE AT THE MODEL ORIGIN. The first-person arms
# were baked once for the bolt rifle's grip, so the game re-seats them by (gun fist − rifle fist) in gear.ts.
#   blender -b --factory-startup -P blender/prep_weapons.py -- PACK_OBJ_DIR OUT_DIR [CONTACT.png]
import sys, math, bpy, bmesh
from mathutils import Vector

src, out_dir, *rest = sys.argv[sys.argv.index('--') + 1:]
contact = rest[0] if rest else None

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def load(name):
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
STEEL = lambda: pbr('Gunmetal', (0.055, 0.058, 0.062), 0.85, 0.38)
POLY = lambda: pbr('Polymer', (0.03, 0.032, 0.034), 0.0, 0.62)
OLIVE = lambda: pbr('Olive', (0.13, 0.15, 0.07), 0.15, 0.55)
BRASS = lambda: pbr('Brass', (0.55, 0.38, 0.12), 0.9, 0.34)
RUBBER = lambda: pbr('Rubber', (0.012, 0.012, 0.012), 0.0, 0.85)

def restyle(o):
    """pack colours are flat: map them to metal / polymer PBR (dark = steel, the 'Light' slot = polymer furniture)"""
    for i, slot in enumerate(o.material_slots):
        n = slot.material.name.lower()
        o.material_slots[i].material = POLY() if 'light' in n else STEEL() if 'dark' in n else POLY()

def box(name, loc, dim, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; o.scale = dim
    bpy.ops.object.transform_apply(scale=True)
    bev = o.modifiers.new('b', 'BEVEL'); bev.width = min(dim) * 0.12; bev.segments = 2
    o.data.materials.append(mat); return o

def cyl(name, loc, r, depth, mat, axis='X', verts=24, r2=None):
    rot = {'X': (0, math.pi / 2, 0), 'Y': (math.pi / 2, 0, 0), 'Z': (0, 0, 0)}[axis]
    if r2 is None: bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    else: bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; bpy.ops.object.shade_smooth(); o.data.materials.append(mat); return o

def torus(name, loc, R, r, mat, axis='X'):
    rot = {'X': (0, math.pi / 2, 0), 'Y': (math.pi / 2, 0, 0), 'Z': (0, 0, 0)}[axis]
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=24, minor_segments=8, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; bpy.ops.object.shade_smooth(); o.data.materials.append(mat); return o

def scale_all(o, s):
    o.scale = (s, s, s); bpy.ops.object.transform_apply(scale=True)

def finish(objs, name, fist=(0, 0, 0)):
    """join, seat the fist (x, _, z in current metres) at the origin, centre laterally on y, triangulate, export"""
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
    info = dict(min=[round(min(c.x for c in bb), 3), round(min(c.z for c in bb), 3), round(-max(c.y for c in bb), 3)],
                max=[round(max(c.x for c in bb), 3), round(max(c.z for c in bb), 3), round(-min(c.y for c in bb), 3)], tris=len(o.data.polygons))
    print('WEAPON', name, info)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f'{out_dir}/{name}.glb', export_format='GLB', use_selection=True, export_yup=True, export_apply=True)
    return o

def render(path):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[1].default_value = 1.2
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3; sun.rotation_euler = (0.8, 0.3, 0.6); sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = 4.4; cam.rotation_euler = (math.pi / 2, 0, 0); cam.location = (0.5, -10, -0.4 * 1.3)
    sc.render.resolution_x, sc.render.resolution_y = 1760, 1760 // 4 * 4
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)

# pack-space fist centres (Blender units: x forward, z up) were read off the blender/contact_guns.py sheets
clear(); built = {}
# ---- M4 carbine (AssaultRifle2_1: round handguard, carry handle) -> 0.84 m
o = load('AssaultRifle2_1'); restyle(o); S = 0.84 / o.dimensions.x; scale_all(o, S)
built['m4'] = finish([o], 'm4', fist=(-0.12 * S, 0, 0))
# ---- P90-class bullpup SMG (Bullpup_1) -> 0.52 m
o = load('Bullpup_1'); restyle(o); S = 0.52 / o.dimensions.x; scale_all(o, S)
built['p90'] = finish([o], 'p90', fist=(-0.125 * S, 0, -0.075 * S))
# ---- M249-class LMG: AssaultRifle2_2 minus its curved mag, plus ammo box, belt, shroud and the pack's bipod -> ~1 m
o = load('AssaultRifle2_2'); restyle(o); S = 0.2
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
for v in o.data.vertices:
    if 0.5 < v.co.x < 1.45 and v.co.z < 0.2: v.select = True
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.delete(type='VERT'); bpy.ops.object.mode_set(mode='OBJECT')
scale_all(o, S)
parts = [o]
parts.append(box('AmmoBox', (0.14, 0, 0.0), (0.17, 0.085, 0.12), OLIVE()))
parts.append(box('BoxLid', (0.14, 0, 0.062), (0.175, 0.09, 0.012), STEEL()))
for k in range(5):  # belt links climbing from the box to the feed tray
    t = k / 4; parts.append(box(f'Link{k}', (0.18 - t * 0.06, 0, 0.07 + t * 0.03), (0.022, 0.016, 0.014), BRASS(), rot=(0, -0.5 * t, 0)))
parts.append(cyl('Shroud', (0.47, 0, 0.135), 0.021, 0.24, STEEL()))
bip = load('Accessories/Bipod'); restyle(bip); scale_all(bip, S)
bip.scale = (1, 0.3, 1); bpy.ops.object.transform_apply(scale=True)
bb = [Vector(c) for c in bip.bound_box]
bip.location = (0.43 - (min(c.x for c in bb) + max(c.x for c in bb)) / 2, -(min(c.y for c in bb) + max(c.y for c in bb)) / 2, 0.105 - max(c.z for c in bb))
bpy.ops.object.transform_apply(location=True)
parts.append(bip)
built['m249'] = finish(parts, 'm249', fist=(-0.12 * S, 0, 0))
# ---- flamethrower: original Blender model. Wand + nozzle + pilot, hand-carried fuel canister with valve and hose, pistol grip
steel, poly, olive, brass, rubber = STEEL(), POLY(), OLIVE(), BRASS(), RUBBER()
bpy.ops.mesh.primitive_cube_add(); bpy.context.active_object.name = '_seed'; bpy.data.objects.remove(bpy.context.active_object)
P = []
P.append(box('Receiver', (0.07, 0, 0.065), (0.3, 0.07, 0.085), steel))
P.append(box('Grip', (-0.005, 0, -0.005), (0.04, 0.05, 0.12), poly, rot=(0, 0.28, 0)))
P.append(box('TriggerGuard', (0.065, 0, 0.0), (0.075, 0.012, 0.012), steel))
P.append(box('ShoulderPad', (-0.2, 0, 0.055), (0.03, 0.075, 0.12), rubber))
P.append(cyl('Buffer', (-0.09, 0, 0.065), 0.022, 0.2, steel))
P.append(cyl('Wand', (0.52, 0, 0.075), 0.02, 0.76, steel))
for x in (0.28, 0.5, 0.72): P.append(torus(f'Clamp{x}', (x, 0, 0.075), 0.022, 0.006, brass))
P.append(cyl('Nozzle', (0.93, 0, 0.075), 0.02, 0.07, steel, r2=0.034))
P.append(torus('NozzleRing', (0.965, 0, 0.075), 0.034, 0.005, brass))
P.append(cyl('PilotTube', (0.9, 0, 0.034), 0.005, 0.13, brass))
P.append(box('RearPeep', (-0.02, 0, 0.125), (0.025, 0.02, 0.03), steel))
P.append(box('FrontPost', (0.86, 0, 0.1), (0.012, 0.012, 0.045), steel))
P.append(cyl('Foregrip', (0.2, 0, 0.0), 0.018, 0.1, rubber, axis='Z'))
P.append(cyl('Canister', (0.4, 0, -0.04), 0.062, 0.3, olive))
for x in (0.3, 0.5): P.append(torus(f'Strap{x}', (x, 0, -0.04), 0.063, 0.007, rubber))
P.append(cyl('CanisterCapA', (0.25, 0, -0.04), 0.062, 0.012, steel, r2=0.04))
P.append(cyl('Valve', (0.4, 0, 0.03), 0.012, 0.04, brass, axis='Z'))
P.append(cyl('ValveWheel', (0.4, 0, 0.056), 0.022, 0.006, brass, axis='Z'))
P.append(cyl('HoseA', (0.32, 0, 0.055), 0.008, 0.18, rubber, axis='X'))
built['flame'] = finish(P, 'flame', fist=(0, 0, 0))
if contact:
    for i, (k, ob) in enumerate(built.items()):
        ob.location = (0, 0, -i * 0.5); 
    render(contact)
