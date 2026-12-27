import bpy, math, os
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def mat(name,color,rough=.5,metal=.3):
    m=bpy.data.materials.new(name);m.use_nodes=True
    b=m.node_tree.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=(*color,1)
    b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal;return m
M={'gun':mat('gun',(.05,.055,.06),.35,.85),'accent':mat('accent',(.35,.18,.06),.6,.2),
'glove':mat('glove',(.08,.1,.11),.9,0),'sleeve':mat('sleeve',(.16,.2,.15),.95,0),
'red':mat('red',(.55,.08,.04),.5,.35),'blue':mat('blue',(.04,.2,.5),.5,.35),
'steel':mat('steel',(.55,.58,.6),.4,.8),'wall':mat('wall',(.9,.82,.66),.9,0),
'roof':mat('roof',(.35,.16,.1),.85,0),'glass':mat('glass',(.05,.12,.2),.08,.9),
'skin':mat('skin',(.65,.42,.3),.65,0),'uni':mat('uni',(.3,.12,.08),.85,0)}
def box(name,loc,scale,material,bevel=.01,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(location=loc,rotation=rot);o=bpy.context.object;o.name=name;o.dimensions=scale
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel>0:
        mod=o.modifiers.new('bev','BEVEL');mod.width=bevel;mod.segments=3
        sub=o.modifiers.new('sub','SUBSURF');sub.levels=1;sub.render_levels=2
    o.data.materials.append(material);return o
def cyl(name,loc,r,depth,material,rot=(math.pi/2,0,0),verts=32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts,radius=r,depth=depth,location=loc,rotation=rot)
    o=bpy.context.object;o.name=name;o.data.materials.append(material)
    sub=o.modifiers.new('sub','SUBSURF');sub.levels=1;return o
def sphere(name,loc,scale,material):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=20,location=loc);o=bpy.context.object;o.name=name;o.scale=scale
    bpy.ops.object.shade_smooth();o.data.materials.append(material);return o
# rifle with hands (length along Y)
def rifle(x,name,length,scope=False):
    box(name+'_receiver',(x,0,1),(.06,.55,.1),M['gun'],.012)
    cyl(name+'_barrel',(x,length*.42,1.02),.018,length*.45,M['gun'])
    cyl(name+'_muzzle',(x,length*.66,1.02),.028,.09,M['gun'])
    box(name+'_handguard',(x,length*.22,.97),(.055,length*.32,.075),M['accent'],.01)
    box(name+'_mag',(x,-.08,.82),(.05,.09,.22),M['gun'],.01,(.25,0,0))
    box(name+'_grip',(x,-.28,.86),(.045,.06,.16),M['gun'],.01,(.4,0,0))
    box(name+'_stock',(x,-.48,.98),(.05,.3,.09),M['gun'],.012)
    for i in range(7):box(name+f'_rail{i}',(x,-.2+i*.07,1.075),(.06,.02,.025),M['gun'],.003)
    if scope:
        cyl(name+'_scope',(x,-.02,1.16),.035,.26,M['gun']);cyl(name+'_lens',(x,.12,1.16),.032,.012,M['glass'])
    # gloved hands + fingers + sleeves
    for hx,hy in [(x+.01,-.28),(x-.01,length*.22)]:
        sphere(name+'_hand',(hx,hy,.88),(.05,.06,.045),M['glove'])
        for i in range(4):cyl(name+'_finger',(hx-.03+i*.02,hy+.02,.82),.012,.07,M['glove'],(1.1,0,0),12)
        cyl(name+'_sleeve',(hx+(.12 if hy<0 else -.12),hy-.22,.72),.05,.42,M['sleeve'],(1.15,0,.5 if hy<0 else -.5),20)
rifle(-1.6,'VK7',.85);rifle(0,'KITE',.62);rifle(1.7,'LONGSHOT',1.12,True)
# container corrugated
box('container_body',(-1.25,3.2,1.3),(6.06,2.44,2.59),M['red'],.02)
for i in range(28):box(f'corr{i}',(-4.5+i*.24,1.94,1.3),(.13,.08,2.59),M['red'],.015)
box('container_top',(-1.25,3.2,2.62),(6.06,2.44,.08),M['red'],.01)
box('container_side',(-1.25,4.42,1.3),(6.06,.06,2.59),M['red'],.01)
# tank
bpy.ops.mesh.primitive_cylinder_add(vertices=64,radius=1.7,depth=4.4,location=(4.6,3.4,2.2));_t=bpy.context.object;_t.name='tank';_t.data.materials.append(M['steel']);bpy.ops.object.shade_smooth()
for i in range(4):cyl(f'tankring{i}',(4.6,3.4,.8+i*1.1),1.74,.09,M['steel'],(0,0,0),64)
# house
box('house',(0,7.5,1.6),(6,.3,3.2),M['wall'],.02);box('house2',(0,10.5,1.6),(6,.3,3.2),M['wall'],.02)
for s in[-1,1]:box('house_side',(s*3,9,1.6),(.3,3.3,3.2),M['wall'],.02)
for s in[-1,1]:box('roof',(0,9+s*1.05,3.9),(6.8,2.6,.18),M['roof'],.02,(s*.62,0,0))
for wx in[-1.8,1.8]:box('window',(wx,7.3,1.9),(1,.1,1.1),M['glass'],.01)
box('door',(0,7.3,.9),(.9,.1,1.8),M['accent'],.01)
# soldier
sphere('head',(6.8,0,1.66),(.145,.145,.16),M['skin'])
sphere('helmet',(6.8,0,1.74),(.17,.17,.13),M['gun'])
box('torso',(6.8,0,1.18),(.44,.3,.62),M['uni'],.06);box('vest',(6.8,.18,1.2),(.42,.14,.5),M['glove'],.03)
for s in[-1,1]:
    cyl('arm',(6.8+s*.3,.12,1.2),.075,.55,M['uni'],(1.0,0,s*.25),20)
    cyl('leg',(6.8+s*.13,0,.48),.095,.85,M['glove'],(0,0,0),20)
# ground, sun, camera
box('ground',(0,3,-.05),(18,16,.1),mat('ground',(.55,.54,.5),1,0),0)
bpy.ops.object.light_add(type='SUN',location=(6,-6,10));sun=bpy.context.object;sun.data.energy=4;sun.rotation_euler=(math.radians(50),0,math.radians(35))
bpy.ops.object.camera_add(location=(7.5,-8.5,4.2));cam=bpy.context.object
direction=Vector((0,2.5,1))-cam.location;cam.rotation_euler=direction.to_track_quat('-Z','Y').to_euler();bpy.context.scene.camera=cam
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=64;sc.cycles.device='CPU';sc.cycles.use_denoising=False
sc.render.resolution_x=1280;sc.render.resolution_y=720
sc.world=bpy.data.worlds.new('W');sc.world.use_nodes=True
sc.world.node_tree.nodes['Background'].inputs[0].default_value=(.55,.72,.9,1);sc.world.node_tree.nodes['Background'].inputs[1].default_value=.7
os.makedirs(os.path.join(ROOT,'docs'),exist_ok=True);os.makedirs(os.path.join(ROOT,'public','models'),exist_ok=True)
sc.render.filepath=os.path.join(ROOT,'docs','blender-v2-objects.png');bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT,'blender','arena_fps_v2.blend'))
# export weapons+objects GLB (apply modifiers)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT,'public','models','v2_objects.glb'),export_apply=True,export_yup=True)
tris=0
for o in bpy.data.objects:
    if o.type=='MESH':
        dg=bpy.context.evaluated_depsgraph_get();ev=o.evaluated_get(dg);me=ev.to_mesh();me.calc_loop_triangles();tris+=len(me.loop_triangles)
print('V2_OBJECTS_TRIS',tris)
