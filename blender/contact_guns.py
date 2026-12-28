# Headless Blender: one tall contact sheet (one gun per row, side view, 0.5 m grid ticks) of Quaternius Ultimate Gun
# Pack candidates, used to pick weapons and read off the pistol-grip position.
#   blender -b --factory-startup -P blender/contact_guns.py -- OBJ_DIR OUT.png name1 name2 ...
import sys, bpy
src, out, *names = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 4; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[1].default_value = 2.0
ROW, W = 3.0, 8.0  # row height / sheet width (Blender units)
sc.render.resolution_x, sc.render.resolution_y = 1600, int(1600 * ROW * len(names) / W)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(W, ROW * len(names))
cam.rotation_euler = (1.5708, 0, 0)
cam.location = (0, -20, -(len(names) - 1) * ROW / 2)
for i, n in enumerate(names):
    bpy.ops.wm.obj_import(filepath=f'{src}/{n}.obj')
    o = bpy.context.selected_objects[0]
    o.location = (-2.5, 0, -i * ROW)
    # tick marks every 0.5 BU along x under the gun
    for k in range(0, 12):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(-2.5 + k * 0.5, 0, -i * ROW - 1.1))
        t = bpy.context.active_object; t.scale = (0.02, 0.02, 0.15 if k % 2 == 0 else 0.07)
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
