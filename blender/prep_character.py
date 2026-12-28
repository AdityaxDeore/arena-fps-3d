# Headless Blender prep for the CC0 Quaternius SWAT character (Poly Pizza mirror, see CREDITS.md).
# The source GLB has degenerate UVs (every vertex at a UV corner) because it was authored with flat material
# colours. This script joins the body parts into one skinned mesh (one draw per material instead of four meshes),
# smart-projects new UVs and rescales them to metres so tiling PBR fabric/leather textures read at real size,
# then re-exports a GLB with the armature and every animation clip.
#   blender -b --factory-startup -P blender/prep_character.py -- /tmp/v3c45/raw/swat.glb /tmp/v3c45/out/swat_uv.glb
import sys, math
import bpy, bmesh

src, dst = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()
body = bpy.context.view_layer.objects.active
body.name = 'Soldier'

# world-space area per face (the importer keeps the FBX centimetre scale on the node, so measure in world space)
mw = body.matrix_world
bm = bmesh.new()
bm.from_mesh(body.data)
world_area = sum(f.calc_area() for f in bm.faces)  # local
sx, sy, sz = mw.to_scale()
world_area *= (abs(sx * sy * sz)) ** (2 / 3)
bm.free()

bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(55), island_margin=0.004, area_weight=0.0, scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')

# rescale UVs: 1 UV unit = 1 metre on the body
me = body.data
uv = me.uv_layers.active.data
uv_area = 0.0
for p in me.polygons:
    pts = [uv[i].uv for i in p.loop_indices]
    a = 0.0
    for k in range(1, len(pts) - 1):
        a += abs((pts[k].x - pts[0].x) * (pts[k + 1].y - pts[0].y) - (pts[k + 1].x - pts[0].x) * (pts[k].y - pts[0].y)) / 2
    uv_area += a
s = math.sqrt(world_area / max(uv_area, 1e-12))
for l in uv:
    l.uv = l.uv * s
print(f'[prep] faces={len(me.polygons)} world_area={world_area:.3f} m2 uv_scale={s:.3f} actions={len(bpy.data.actions)}')

bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_animations=True, export_skins=True,
                          export_animation_mode='ACTIONS', export_texcoords=True, export_normals=True,
                          export_apply=False, export_yup=True)
