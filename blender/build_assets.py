import bpy, math, random, os
random.seed(7)
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","public","models")
DOCS=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","docs")
bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(name,color,metal=0.0,rough=0.6,emit=None,emit_str=0):
    m=bpy.data.materials.new(name);m.use_nodes=True
    b=m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value=(*color,1);b.inputs["Metallic"].default_value=metal;b.inputs["Roughness"].default_value=rough
    if emit:
        try:
            b.inputs["Emission Color"].default_value=(*emit,1);b.inputs["Emission Strength"].default_value=emit_str
        except Exception: pass
    return m
M={}
for n,c,me,r in [("rust",(0.45,0.16,0.07),.55,.62),("blue",(0.05,0.18,0.38),.5,.5),("green",(0.06,0.3,0.16),.5,.55),("orange",(0.75,0.3,0.05),.45,.5),("grey",(0.32,0.34,0.36),.7,.45),("dark",(0.05,0.055,0.06),.8,.38),("gun",(0.08,0.09,0.1),.85,.32),("gun2",(0.16,0.17,0.18),.8,.42),("tan",(0.45,0.36,0.24),.1,.8),("skin",(0.55,0.38,0.28),0,.7),("vest",(0.12,0.16,0.1),.05,.85),("concrete",(0.28,0.28,0.3),0,.9),("wood",(0.42,0.28,0.15),0,.85),("yellow",(0.85,0.62,0.06),.4,.5),("red",(0.6,0.06,0.05),.4,.5),("glass",(0.1,0.25,0.35),.9,.12),("white",(0.8,0.82,0.85),.2,.5)]:
    M[n]=mat(n,c,me,r)
M["lamp"]=mat("lamp",(1,0.8,0.5),0,.3,(1,0.75,0.4),8)
M["neon"]=mat("neon",(0,0.8,1),0,.3,(0,0.7,1),6)
M["redlight"]=mat("redlight",(1,0.1,0.05),0,.3,(1,0.05,0.02),6)
def box(name,loc,scale,material,rot=(0,0,0),bevel=0.02,seg=2):
    bpy.ops.mesh.primitive_cube_add(location=loc,rotation=rot)
    o=bpy.context.object;o.name=name;o.dimensions=scale
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel>0:
        mod=o.modifiers.new("bev","BEVEL");mod.width=min(bevel,min(scale)*0.45);mod.segments=seg
        bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=mod.name)
    o.data.materials.append(material);return o
def cyl(name,loc,r,depth,material,rot=(0,0,0),verts=48):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts,radius=r,depth=depth,location=loc,rotation=rot)
    o=bpy.context.object;o.name=name
    bpy.ops.object.shade_smooth();o.data.materials.append(material);return o
def sphere(name,loc,r,material,scale=(1,1,1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=32,radius=r,location=loc)
    o=bpy.context.object;o.name=name;o.scale=scale
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    bpy.ops.object.shade_smooth();o.data.materials.append(material);return o
def torus(name,loc,maj,minr,material,rot=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_segments=64,minor_segments=24,major_radius=maj,minor_radius=minr,location=loc,rotation=rot)
    o=bpy.context.object;o.name=name;bpy.ops.object.shade_smooth();o.data.materials.append(material);return o

# ---------- ARENA ----------
def container(x,y,z,ry,material):
    g=[]
    # shell + corrugation ribs both long sides + roof ribs + doors + corner posts
    g.append(box("cont",(x,y,z),(6.1,2.44,2.6),material,(0,0,ry),0.03,2))
    c,s=math.cos(ry),math.sin(ry)
    def L(dx,dy,dz): return (x+dx*c-dy*s,y+dx*s+dy*c,z+dz)
    for i in range(-14,15):
        dx=i*0.21
        for side in (-1.24,1.24):
            g.append(box("rib",L(dx,side,0),(0.09,0.06,2.45),material,(0,0,ry),0.01,1))
    for i in range(-14,15):
        g.append(box("roofrib",L(i*0.21,0,1.33),(0.09,2.4,0.06),material,(0,0,ry),0.01,1))
    for sx in (-3.02,3.02):
        for sy in (-1.18,1.18):
            g.append(box("post",L(sx,sy,0),(0.16,0.16,2.62),M["dark"],(0,0,ry),0.02,2))
    # door end bars
    for i in range(4):
        g.append(cyl("lockbar",L(3.08,-0.9+i*0.6,0),0.035,2.4,M["grey"],(0,0,0),20))
    return g
layout=[(-14,-10,1.3,0,"rust"),(-14,-10,3.95,0,"blue"),(-14,2,1.3,0,"green"),(-6,-16,1.3,math.pi/2,"orange"),(8,-14,1.3,0,"blue"),(8,-14,3.95,0,"rust"),(16,-4,1.3,math.pi/2,"green"),(14,10,1.3,0,"orange"),(2,14,1.3,0,"rust"),(2,14,3.95,0.12,"blue"),(-12,13,1.3,math.pi/2,"blue"),(0,0,1.3,0.5,"green"),(-4,7,1.3,-0.4,"orange"),(11,4,1.3,0.9,"rust")]
for x,y,z,ry,m in layout: container(x,y,z,ry,M[m])
# crates with frame edges
for i in range(26):
    x,y=random.uniform(-19,19),random.uniform(-19,19)
    if abs(x)<3 and abs(y)<3: continue
    s=random.uniform(0.8,1.5);z=s/2
    box("crate",(x,y,z),(s,s,s),M["wood"],(0,0,random.uniform(0,3)),0.03,2)
    for dz in (-s/2+0.06,s/2-0.06):
        box("crateframe",(x,y,z+dz),(s+0.04,s+0.04,0.1),M["tan"],(0,0,0),0.01,1)
# barrels high-seg with rings
for i in range(30):
    x,y=random.uniform(-20,20),random.uniform(-20,20)
    m=random.choice([M["blue"],M["rust"],M["grey"],M["yellow"]])
    cyl("barrel",(x,y,0.45),0.3,0.9,m,(0,0,0),48)
    for dz in (0.15,0.45,0.75): torus("barrelring",(x,y,dz),0.305,0.02,m)
# floodlight towers
for x,y in [(-20,-20),(20,-20),(-20,20),(20,20)]:
    cyl("pole",(x,y,5),0.14,10,M["grey"],(0,0,0),32)
    box("head",(x,y,10.2),(1.6,0.25,0.7),M["dark"],(0,0,math.atan2(-y,-x)),0.03,2)
    for i in range(4):
        box("lamp",(x-0.55+i*0.37,y,10.15),(0.3,0.1,0.45),M["lamp"],(0.5,0,math.atan2(-y,-x)),0.02,2)
# crane
for dx in (-1.2,1.2):
    box("craneleg",(24+dx,-18,7),(0.35,0.35,14),M["yellow"],(0,0,0),0.03,2)
    for i in range(10): box("cranebrace",(24+dx,-18,1+i*1.35),(0.12,1.4,0.12),M["yellow"],(0.7,0,0),0.01,1)
box("craneboom",(16,-18,14.2),(18,0.5,0.6),M["yellow"],(0,0,0),0.04,2)
box("cranecab",(22.5,-18,13.2),(1.6,1.6,1.6),M["glass"],(0,0,0),0.05,3)
cyl("cable",(10,-18,10),0.03,8,M["dark"],(0,0,0),16)
box("hookcont",(10,-18,4.6),(6.1,2.44,2.6),M["red"],(0,0,0.15),0.03,2)
# skyline buildings with emissive windows (instanced-ish boxes)
for i in range(34):
    a=i/34*math.tau;r=random.uniform(58,92);x,y=math.cos(a)*r,math.sin(a)*r
    h=random.uniform(14,44);w=random.uniform(8,16)
    box("building",(x,y,h/2),(w,w,h),M["dark"],(0,0,a),0.05,1)
    for j in range(int(h*0.9)):
        if random.random()<0.55:
            wx=x-math.cos(a)*(w/2+0.06)+random.uniform(-w/3,w/3)*(-math.sin(a))
            wy=y-math.sin(a)*(w/2+0.06)+random.uniform(-w/3,w/3)*(math.cos(a))
            box("window",(wx,wy,random.uniform(2,h-1)),(0.7,0.7,0.9),M["lamp"] if random.random()<0.8 else M["neon"],(0,0,a),0.01,1)
# perimeter walls + neon strips
for x,y,sx,sy in [(0,-23,47,0.6),(0,23,47,0.6),(-23,0,0.6,47),(23,0,0.6,47)]:
    box("wall",(x,y,1.6),(sx,sy,3.2),M["concrete"],(0,0,0),0.03,2)
    box("neonstrip",(x,y,3.25),(sx if sx>1 else 0.7,sy if sy>1 else 0.7,0.1),M["neon"],(0,0,0),0.01,1)
# watch tower center-back
for dx,dy in [(-1,-1),(1,-1),(-1,1),(1,1)]: cyl("towerleg",(-18+dx,18+dy,3),0.09,6,M["grey"],(0,0,0),24)
box("towercab",(-18,18,6.8),(3,3,1.8),M["glass"],(0,0,0),0.05,3)
box("towerroof",(-18,18,7.9),(3.6,3.6,0.25),M["dark"],(0,0,0),0.03,2)
sphere("beacon",(-18,18,8.3),0.16,M["redlight"])
arena_objs=list(bpy.context.scene.objects)
def tris(objs):
    t=0
    for o in objs:
        if o.type=='MESH':
            o.data.calc_loop_triangles();t+=len(o.data.loop_triangles)
    return t
print("ARENA_TRIS",tris(arena_objs),"objs",len(arena_objs))
bpy.ops.object.select_all(action='DESELECT')
for o in arena_objs:o.select_set(True)
os.makedirs(OUT,exist_ok=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,"arena.glb"),export_format='GLB',use_selection=True,export_apply=True)

# ---------- RIFLE (viewmodel, +Y forward? build along -Z? use X length) ----------
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()
# receiver, handguard with rail slots, barrel, muzzle brake, stock, grip, mag, optic, details
box("receiver",(0,0,0),(0.62,0.07,0.11),M["gun"],(0,0,0),0.015,3)
box("handguard",(0.48,0,0.005),(0.42,0.065,0.085),M["gun2"],(0,0,0),0.015,3)
for i in range(12):
    box("railslot",(0.3+i*0.035,0,0.055),(0.018,0.055,0.02),M["dark"],(0,0,0),0.004,1)
    for sy in (-0.038,0.038): box("mlok",(0.3+i*0.035,sy,0),(0.02,0.01,0.03),M["dark"],(0,0,0),0.003,1)
cyl("barrel",(0.82,0,0.01),0.016,0.34,M["gun"],(0,math.pi/2,0),32)
cyl("muzzle",(1.02,0,0.01),0.028,0.1,M["dark"],(0,math.pi/2,0),32)
for i in range(6): torus("muzslot",(0.99+i*0.015,0,0.01),0.03,0.006,M["grey"],(0,math.pi/2,0))
box("stock",(-0.48,0,-0.01),(0.36,0.055,0.13),M["gun2"],(0,0.06,0),0.02,3)
box("buttpad",(-0.68,0,-0.02),(0.05,0.06,0.17),M["dark"],(0,0.06,0),0.015,3)
box("grip",(-0.18,0,-0.13),(0.07,0.055,0.2),M["dark"],(0,0.35,0),0.02,3)
for i in range(5): box("griprib",(-0.2+i*0.012,0,-0.07-i*0.03),(0.075,0.06,0.012),M["gun2"],(0,0.35,0),0.004,1)
box("mag",(0.08,0,-0.17),(0.09,0.05,0.26),M["gun2"],(0,0.18,0),0.015,3)
for i in range(6): box("magrib",(0.05+i*0.012,0,-0.08-i*0.035),(0.1,0.055,0.014),M["dark"],(0,0.18,0),0.004,1)
box("triggerguard",(-0.06,0,-0.09),(0.14,0.02,0.07),M["dark"],(0,0,0),0.01,2)
# optic: tube, lenses, turrets, mount
cyl("optic",(0.02,0,0.13),0.035,0.24,M["dark"],(0,math.pi/2,0),48)
cyl("lensf",(0.145,0,0.13),0.03,0.012,M["glass"],(0,math.pi/2,0),48)
cyl("lensr",(-0.105,0,0.13),0.028,0.012,M["neon"],(0,math.pi/2,0),48)
cyl("turret",(0.02,0,0.185),0.028,0.045,M["gun2"],(0,0,0),32)
for i in range(16):
    a=i/16*math.tau;box("turretknurl",(0.02+math.cos(a)*0.03,math.sin(a)*0.03,0.185),(0.008,0.008,0.04),M["dark"],(0,0,a),0.002,1)
box("mount",(0.02,0,0.075),(0.12,0.04,0.05),M["dark"],(0,0,0),0.01,2)
box("charging",(-0.34,0,0.04),(0.08,0.09,0.03),M["dark"],(0,0,0),0.01,2)
box("eject",(0.12,0.04,0.02),(0.12,0.012,0.05),M["dark"],(0,0,0),0.005,1)
cyl("safetyswitch",(-0.14,0.045,-0.01),0.018,0.02,M["red"],(math.pi/2,0,0),24)
for i in range(8): cyl("pin",(-0.25+i*0.09,0.04,random.uniform(-0.03,0.03)),0.008,0.015,M["grey"],(math.pi/2,0,0),20)
# foregrip + flashlight
box("foregrip",(0.45,0,-0.1),(0.06,0.05,0.14),M["dark"],(0,0.2,0),0.015,3)
cyl("torch",(0.55,0.055,-0.02),0.022,0.11,M["dark"],(0,math.pi/2,0),32)
cyl("torchlens",(0.61,0.055,-0.02),0.019,0.01,M["lamp"],(0,math.pi/2,0),32)
rifle=list(bpy.context.scene.objects);print("RIFLE_TRIS",tris(rifle))
bpy.ops.object.select_all(action='DESELECT')
for o in rifle:o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,"rifle.glb"),export_format='GLB',use_selection=True,export_apply=True)

# ---------- CHARACTER ----------
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()
# legs boots torso vest arms head helmet backpack rifle held
for sx in (-0.11,0.11):
    cyl("thigh",(sx,0,0.72),0.085,0.5,M["vest"],(0,0,0),32)
    cyl("shin",(sx,0,0.32),0.07,0.42,M["dark"],(0,0,0),32)
    box("boot",(sx,0.07,0.06),(0.13,0.3,0.12),M["dark"],(0,0,0),0.03,3)
    box("kneepad",(sx,0.09,0.5),(0.14,0.05,0.16),M["gun2"],(0,0,0),0.02,2)
box("pelvis",(0,0,1.02),(0.36,0.22,0.22),M["vest"],(0,0,0),0.05,3)
box("torso",(0,0,1.38),(0.44,0.27,0.55),M["vest"],(0,0,0),0.07,4)
box("plate",(0,0.16,1.4),(0.38,0.07,0.42),M["dark"],(0,0,0),0.03,3)
for i in range(4):
    for j in range(3): box("pouch",(-0.13+i*0.09,0.21,1.22+j*0.14),(0.075,0.06,0.11),M["tan"],(0,0,0),0.015,2)
box("backpack",(0,-0.24,1.42),(0.38,0.18,0.5),M["tan"],(0,0,0),0.06,4)
cyl("antenna",(0.16,-0.3,1.95),0.008,0.6,M["dark"],(0.15,0,0),12)
sphere("head",(0,0,1.83),0.14,M["skin"],(0.92,0.98,1.08))
sphere("helmet",(0,-0.01,1.9),0.16,M["vest"],(1,1,0.82))
box("visor",(0,0.13,1.86),(0.24,0.05,0.09),M["glass"],(0,0,0),0.02,3)
box("nvg",(0,0.16,1.98),(0.2,0.1,0.07),M["dark"],(0,0,0),0.02,3)
for sx in (-0.06,0.06): cyl("nvgtube",(sx,0.22,1.98),0.028,0.09,M["dark"],(math.pi/2,0,0),32)
for sx,rz in [(-0.3,0.5),(0.3,-0.9)]:
    cyl("upperarm",(sx,0.08,1.48),0.075,0.42,M["vest"],(0.9,0,rz),32)
    cyl("forearm",(sx*0.75,0.34,1.32),0.065,0.4,M["skin"],(1.25,0,rz*0.4),32)
    sphere("glove",(sx*0.6,0.52,1.3),0.075,M["dark"])
    box("shoulderpad",(sx,0,1.62),(0.17,0.2,0.14),M["dark"],(0,0,rz*0.3),0.04,3)
# held rifle simplified detailed
box("heldrifle",(0.05,0.55,1.32),(0.07,0.95,0.11),M["gun"],(0,0,0),0.015,3)
cyl("heldbarrel",(0.05,1.12,1.34),0.018,0.3,M["dark"],(math.pi/2,0,0),24)
box("heldmag",(0.05,0.55,1.14),(0.05,0.09,0.24),M["gun2"],(0.2,0,0),0.015,2)
cyl("heldoptic",(0.05,0.5,1.46),0.035,0.22,M["dark"],(math.pi/2,0,0),32)
char=list(bpy.context.scene.objects);print("CHAR_TRIS",tris(char))
bpy.ops.object.select_all(action='DESELECT')
for o in char:o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,"character.glb"),export_format='GLB',use_selection=True,export_apply=True)

# ---------- Cycles render: re-import arena+char, dusk ----------
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()
for f in ("arena.glb","character.glb"):
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT,f))
# ground
bpy.ops.mesh.primitive_plane_add(size=120,location=(0,0,0));g=bpy.context.object;g.data.materials.append(M["concrete"])
bpy.ops.object.light_add(type='SUN',location=(30,-20,40));sun=bpy.context.object;sun.data.energy=3.2;sun.data.color=(1,0.55,0.3);sun.rotation_euler=(math.radians(55),0,math.radians(35))
for x,y in [(-20,-20),(20,-20),(-20,20),(20,20)]:
    bpy.ops.object.light_add(type='POINT',location=(x,y,10));l=bpy.context.object;l.data.energy=900;l.data.color=(1,0.8,0.55)
world=bpy.data.worlds.new("W");bpy.context.scene.world=world;world.use_nodes=True
world.node_tree.nodes["Background"].inputs[0].default_value=(0.12,0.08,0.14,1);world.node_tree.nodes["Background"].inputs[1].default_value=0.7
bpy.ops.object.camera_add(location=(26,-30,15));cam=bpy.context.object
cam.rotation_euler=(math.radians(68),0,math.radians(42));bpy.context.scene.camera=cam
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=48;sc.cycles.use_denoising=False;sc.cycles.device='CPU'
sc.render.resolution_x=1280;sc.render.resolution_y=720;sc.view_settings.view_transform='Filmic'
os.makedirs(DOCS,exist_ok=True);sc.render.filepath=os.path.join(DOCS,"blender-render.png")
bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)),"arena_fps.blend"))
print("DONE")
