import * as THREE from 'three';
import Peer, { DataConnection } from 'peerjs';
import { Gfx } from './core/renderer';
import { CollisionWorld } from './physics/collision';
import { Batcher } from './world/batch';
import { makeMats } from './world/materials';
import { loadTextures, setAnisotropy, hdriUrl } from './world/assets';
import { loadSky } from './world/env';
import * as P from './world/props';
import { mulberry32 } from './core/rng';
import { roomPeerId, validMsg, relayTargets, damageFor, Msg } from './net';
const $=(id:string)=>document.getElementById(id)!;
const params=new URLSearchParams(location.search);
const MAP=params.get('map')==='suburb'?'suburb':'industrial';
const scene=new THREE.Scene(); scene.fog=new THREE.Fog(0xcfe4f2,70,240);
const camera=new THREE.PerspectiveCamera(74,1,0.03,500);
const gfx=new Gfx(scene,camera); const renderer=gfx.renderer;
// CC0 HDRI sky (background + PMREM IBL) and PBR texture sets load together; procedural dome only if the HDRI fails
const [tex,skyInfo]=await Promise.all([
  loadTextures(f=>{$('load').textContent='loading '+Math.round(f*100)+'%';}),
  loadSky(renderer,scene,hdriUrl('sky')).catch(()=>null)]);
const sunOff=new THREE.Vector3(55,62,35);
if(skyInfo){
  // sun follows the HDRI's sun; haze takes the HDRI's horizon colour so distant geometry melts into the sky
  sunOff.copy(skyInfo.sunDir).multiplyScalar(90);
  scene.environmentIntensity=0.8; scene.backgroundIntensity=1;
  (scene.fog as THREE.Fog).color.copy(skyInfo.horizon);
}else{
  const sky=new THREE.Mesh(new THREE.SphereGeometry(380,48,24),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,
  vertexShader:'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`varying vec3 v;void main(){vec3 d=normalize(v);float h=max(d.y,0.);
  vec3 c=mix(vec3(.86,.92,.97),vec3(.18,.42,.78),pow(h,.55));gl_FragColor=vec4(c,1.);}`}));
  scene.add(sky);
  const pmrem=new THREE.PMREMGenerator(renderer); scene.environment=pmrem.fromScene(new THREE.Scene().add(sky.clone()) as any,0.04).texture;
}
const sun=new THREE.DirectionalLight(0xfff1de,3.0); sun.position.copy(sunOff); sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048); Object.assign(sun.shadow.camera,{left:-55,right:55,top:55,bottom:-55,far:220});
sun.shadow.bias=-0.0004; sun.shadow.normalBias=0.03; scene.add(sun,sun.target);
// pure-sky HDRIs have a dark lower hemisphere and there is no GI: a warm hemisphere fill stands in for sunlit-concrete bounce
scene.add(new THREE.HemisphereLight(0xc4d8ec,0xa89c8a,skyInfo?0.55:0.75));
const maxAniso=renderer.capabilities.getMaxAnisotropy();
gfx.onTier(t=>{sun.shadow.mapSize.setScalar([1024,2048,4096][t]); if(sun.shadow.map){sun.shadow.map.dispose();(sun.shadow as any).map=null;}
  setAnisotropy(Math.min(maxAniso,[4,8,16][t]));});
// world build
const col=new CollisionWorld(); col.bounds={minX:-46,maxX:46,minZ:-34,maxZ:34};
const mats=makeMats(tex); const batch=new Batcher();
const kit:P.Kit={b:batch,m:mats,col,rng:mulberry32(1337)};
const minimapShapes:{x:number;z:number;sx:number;sz:number;c:string}[]=[];
/** PlaneGeometry with UVs in metres (textures repeat at their real-world size) */
function metrePlane(w:number,h:number){const g=new THREE.PlaneGeometry(w,h),uv=g.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*w,uv.getY(i)*h);return g;}
function groundMat(){return MAP==='suburb'?new THREE.MeshStandardMaterial({color:0x6f9a4a,roughness:1}):mats.ground;}
const ground=new THREE.Mesh(metrePlane(220,180),groundMat());
ground.rotation.x=-Math.PI/2; ground.receiveShadow=true; scene.add(ground);
const B=(sx:number,sy:number,sz:number,x:number,y:number,z:number,mat:THREE.Material,c?:number,ry=0)=>batch.add(P.box(sx,sy,sz),mat,P.M(x,y,z,ry),c);
function warehouse(x:number,z:number){
  const w=34,d=16,h=7.5;
  // walls with two door openings (front z+)
  B(w,h,0.3,x,h/2,z-d/2,mats.cladding,0xc4c8cc); col.addBox(x,0,z-d/2,w,h,0.3,'wall');
  for(const s of[-1,1]){B(0.3,h,d,x+s*w/2,h/2,z,mats.cladding,0xb8bec4);col.addBox(x+s*w/2,0,z,0.3,h,d,'wall');}
  // front segments leaving 2 doors 5m wide
  const segs:[number,number][]=[[-17,-10],[-5,5],[10,17]];
  for(const[a,b]of segs){B(b-a,h,0.3,x+(a+b)/2,h/2,z+d/2,mats.cladding,0xccd0d4);col.addBox(x+(a+b)/2,0,z+d/2,b-a,h,0.3,'wall');}
  for(const dx of[-7.5,7.5]) B(5,h-4.2,0.3,x+dx,4.2+(h-4.2)/2,z+d/2,mats.cladding,0xa8b0b6);
  // pitched roof + skylights
  for(const s of[-1,1])batch.add(P.box(w+1,0.18,9.4),mats.cladding,P.M(x,h+1.35,z+s*4.1,0,s*0.32),0x9ea6ac);
  for(let i=-2;i<=2;i++)B(3.4,0.1,2.2,x+i*6,h+2.15,z,mats.skylight);
  // interior racking + crates
  for(let i=0;i<5;i++){const rx=x-12+i*6;for(const s of[-1,1])B(0.15,4.4,0.15,rx+s*2.2,2.2,z-3,mats.paint,0xd06a1e);
    for(const y of[0.6,2.0,3.4])B(4.6,0.12,1.1,rx,y,z-3,mats.metal,0x777777);}
  minimapShapes.push({x,z,sx:w,sz:d,c:'#9aa4ae'});
}
function crane(x:number,z:number){
  for(const s of[-1,1])for(const t of[-1,1]){B(0.7,15,0.7,x+s*11,7.5,z+t*2.2,mats.paint,0xe8b400);col.addBox(x+s*11,0,z+t*2.2,0.7,15,0.7,'crane');}
  B(24,1.4,1.1,x,15.4,z-2.2,mats.paint,0xe8b400);B(24,1.4,1.1,x,15.4,z+2.2,mats.paint,0xd9a800);
  B(1.2,1,5.6,x-3,14.4,z,mats.paint,0x333333);
  batch.add(P.cyl(0.03,0.03,7,6),mats.metal,P.M(x-3,10.5,z),0x222222);
  B(6.2,0.5,2.5,x-3,6.8,z,mats.plate,0x8a8f94);
  B(2.2,2.4,2.2,x+9,13.6,z,mats.glass);
}
function house(x:number,z:number,ry:number,wall:number,roofC:number){
  const w=11,d=9,h=4.6,P0=P.M(x,0,z,ry);
  const add=(g:THREE.BufferGeometry,l:THREE.Matrix4,mat:THREE.Material,c?:number)=>batch.add(g,mat,P.mul(P0,l),c);
  add(P.box(w,h,0.3),P.M(0,h/2,-d/2),mats.concrete,wall);
  add(P.box(w,h,0.3),P.M(0,h/2,d/2),mats.concrete,wall);
  for(const s of[-1,1])add(P.box(0.3,h,d),P.M(s*w/2,h/2,0),mats.concrete,wall);
  // roof prism via rotated boxes + gables
  for(const s of[-1,1])add(P.box(w+1.2,0.22,6),P.M(0,h+1.55,s*2.55,0,s*0.62),mats.paint,roofC);
  // windows/door
  for(const wx of[-3.4,3.4]){add(P.box(1.7,1.5,0.1),P.M(wx,2.5,d/2+0.12),mats.glass);add(P.box(1.9,0.12,0.16),P.M(wx,3.32,d/2+0.14),mats.paint,0xffffff);}
  add(P.box(1.1,2.3,0.12),P.M(0,1.15,d/2+0.12),mats.paint,0x5a3a22);
  add(P.box(0.8,1.8,0.8),P.M(3.6,h+2.2,-1.5),mats.concrete,0x9a5a4a);
  P.footprint(kit,x,z,w,d,0,h,ry,'house'); minimapShapes.push({x,z,sx:w,sz:d,c:'#c9b18c'});
}
function tree(x:number,z:number,s=1){
  batch.add(P.cyl(0.16*s,0.26*s,2.6*s,10),mats.wood,P.M(x,1.3*s,z),0x6a4a2e);
  const greens=[0x3f7a2e,0x4c8a34,0x5a9a3a];
  for(let i=0;i<5;i++){const a=i*1.26;batch.add(new THREE.IcosahedronGeometry((1.5-i*0.16)*s,2),mats.foliage,P.M(x+Math.cos(a)*0.7*s,(3.4+i*0.55)*s,z+Math.sin(a)*0.7*s),greens[i%3]);}
  col.addCyl(x,z,0.3*s,0,3,'tree');
}
const destructibles:{mesh:THREE.Mesh;hp:number;pos:THREE.Vector3;barrel?:boolean;box?:any}[]=[];
function dynCrate(x:number,z:number,barrel=false){
  const mat=(barrel?mats.paint:mats.wood).clone();mat.vertexColors=false;mat.color.set(barrel?0xc23a22:0xd8b88a).multiplyScalar(1.6);
  const m=new THREE.Mesh((barrel?P.cyl(0.34,0.34,0.92,24):P.box(1.15,1.15,1.15)).clone(),mat);
  m.position.set(x,barrel?0.46:0.58,z);m.castShadow=m.receiveShadow=true;scene.add(m);
  const bx=col.addBox(x,0,z,barrel?0.7:1.15,barrel?0.92:1.15,barrel?0.7:1.15,'destructible');
  destructibles.push({mesh:m,hp:barrel?25:45,pos:m.position.clone(),barrel,box:bx});
}
if(MAP==='industrial'){
  // asphalt lane + markings
  const lane=new THREE.Mesh(metrePlane(96,11),mats.asphalt);lane.rotation.x=-Math.PI/2;lane.position.y=0.02;lane.receiveShadow=true;scene.add(lane);
  for(let x=-44;x<=44;x+=4)B(2.2,0.02,0.22,x,0.04,0,mats.marking,0xf2d13c);
  warehouse(-8,-22);
  P.tank(kit,30,-20,3.4,6.5,0xd8dde2,'T-101',2.4); P.tank(kit,39,-19,2.7,5.5,0xc8d2da,'T-102',2.8);
  crane(18,16);
  const cols=[0x1f6fb2,0xc23a22,0x2e8a4a,0xe07a1e,0x7a3a8a,0x2a8a9a];
  P.containerStack(kit,-30,8,0,40,2,[cols[0],cols[1]],0);
  P.containerStack(kit,-28,-6,Math.PI/2,20,2,[cols[2],cols[3]],1);
  P.containerStack(kit,4,20,0,40,1,[cols[4]],2);
  P.containerStack(kit,32,4,Math.PI/2,20,2,[cols[5],cols[0]],3);
  P.containerStack(kit,-2,-2,0,20,1,[cols[3]],1);
  P.containerStack(kit,14,-8,0,20,1,[cols[1]],2);
  for(const[x,z]of[[-18,14],[-6,10],[10,8],[24,-2],[-36,-14],[36,22]]as const)P.crate(kit,x,z,1.6,1.6,1.6,0.3);
  for(const[x,z,r]of[[-14,2,0],[8,14,1.57],[22,10,0],[-24,-16,1.57],[0,-12,0]]as const)P.jersey(kit,x,z,r);
  for(let i=0;i<10;i++){P.bollard(kit,-40+i*9,6.2);P.cone(kit,-38+i*8.4,-6.4);}
  for(const[x,z]of[[-38,-26],[38,-26],[-38,26],[38,26],[0,28]]as const)P.lightPole(kit,x,z,0);
  // perimeter precast wall
  for(const s of[-1,1]){B(96,3.2,0.4,0,1.6,s*34,mats.wallPanel,0xd8d4cc);B(0.4,3.2,68,s*46,1.6,0,mats.wallPanel,0xd8d4cc);}
  // pipe rack: tanks → warehouse (x 9..28, z -27), T-supports every 4.75m
  for(let x=9.5;x<=28.5;x+=4.75){B(0.25,3.4,0.25,x,1.7,-27,mats.paint,0x6a7078);B(0.2,0.2,1.6,x,3.4,-27,mats.paint,0x6a7078);col.addBox(x,0,-27,0.25,3.4,0.25,'rack');}
  for(const[dz,r,c]of[[-0.45,0.18,0x9aa3ab],[0,0.13,0xc7a23a],[0.45,0.18,0x8a929a]]as const)batch.add(P.cyl(r,r,19.5,14),mats.metal,P.M(19,3.5+r,-27+dz,0,0,Math.PI/2),c);
  batch.add(P.cyl(0.18,0.18,3.4,14),mats.metal,P.M(28.9,1.9,-27.45),0x9aa3ab);
  // downpipes on warehouse corners
  for(const px of[-25.27,9.27])for(const pz of[-30.27,-13.73])batch.add(P.cyl(0.08,0.08,7.4,10),mats.metal,P.M(px,3.7,pz),0x8c9399);
  // static drum clusters (ribbed), one collision cylinder per cluster
  const drumCols=[0x2f5d8a,0x3f7a3a,0xb2412a,0x6b6f74,0xd9a21f];let di=0;
  for(const[cx,cz]of[[-20,-31.6],[16,-30.5],[43,-10],[-43,14],[12,30.5],[-21,-11]]as const){
    for(const[ox,oz]of[[0,0],[0.66,0.1],[0.3,0.62],[-0.4,0.5]]){const x=cx+ox,z=cz+oz,c=drumCols[(di++)%drumCols.length];
      batch.add(P.cyl(0.29,0.29,0.88,20),mats.rust,P.M(x,0.44,z),c);
      for(const y of[0.29,0.59])batch.add(P.cyl(0.3,0.3,0.035,20),mats.metal,P.M(x,y,z),0x555a5e);}
    col.addCyl(cx+0.15,cz+0.3,0.75,0,0.9,'drums');}
  for(const[x,z,ry]of[[-17,-31.4,0],[18.4,-30.6,0.4],[41,-12.5,1.2]]as const){const pm=P.M(x,0,z,ry);P.pallet(kit,pm);P.pallet(kit,P.mul(pm,P.M(0,0.145,0)));col.addBox(x,0,z,1.25,0.3,1.25,'pallet');}
  dynCrate(-12,-8);dynCrate(6,4,true);dynCrate(20,-14,true);dynCrate(-34,18);dynCrate(28,22);
}else{
  const road=new THREE.Mesh(metrePlane(96,9),mats.asphalt);road.rotation.x=-Math.PI/2;road.position.y=0.02;road.receiveShadow=true;scene.add(road);
  for(let x=-44;x<=44;x+=4)B(2.2,0.02,0.2,x,0.04,0,mats.marking,0xffffff);
  // sidewalks
  for(const s of[-1,1])B(96,0.12,2.4,0,0.06,s*5.7,mats.concrete,0xcac4b8);
  const walls=[0xf0e2c8,0xd8e4ee,0xf2d2c2,0xe2eed8,0xeee8da,0xdcc8e8];
  house(-32,-16,0,walls[0],0x8a4a3a);house(-12,-17,0,walls[1],0x4a5a6a);house(10,-16,0,walls[2],0x7a3a2e);house(32,-17,0,walls[3],0x5a4a3a);
  house(-26,17,Math.PI,walls[4],0x6a4a3a);house(-4,18,Math.PI,walls[5],0x3e4e5e);house(18,17,Math.PI,walls[0],0x8a5a2e);house(38,18,Math.PI,walls[1],0x5e3e3e);
  // fences + hedges
  for(let x=-42;x<=42;x+=2.1){if(Math.abs(x%22)>3){B(2,1.05,0.12,x,0.53,-9.5,mats.wood,0xe8e2d4);B(2,1.05,0.12,x,0.53,9.5,mats.wood,0xe8e2d4);}}
  col.addBox(0,0,-9.5,88,1.05,0.15,'fence');col.addBox(0,0,9.5,88,1.05,0.15,'fence');
  for(let i=0;i<22;i++)tree(-44+i*4.2+(i%3),i%2?13.5:-13,0.9+(i%4)*0.18);
  for(let i=0;i<14;i++)tree(-40+i*6.4,i%2?27:-27,1.2);
  // bus + truck
  const bus=(x:number,z:number,c:number)=>{B(10,2.9,2.6,x,1.75,z,mats.paint,c);B(9.6,0.9,2.66,x,2.35,z,mats.glass);for(const dx of[-3.4,3.4])for(const s of[-1,1])batch.add(P.cyl(0.52,0.52,0.35,24),mats.rubber,P.M(x+dx,0.52,z+s*1.25,0,Math.PI/2));col.addBox(x,0,z,10,3.2,2.6,'bus');minimapShapes.push({x,z,sx:10,sz:2.6,c:'#e8c33c'});};
  bus(-16,2.2,0xe8c33c);bus(22,-2.2,0xb84a3a);
  for(const[x,z]of[[-38,-24],[38,24],[-38,24],[38,-24]]as const)P.lightPole(kit,x,z,0);
  dynCrate(-8,-7);dynCrate(14,7,true);dynCrate(30,-7);dynCrate(-30,7,true);
  // grass tufts on lawns (skip road/sidewalk + anything solid), 3 blades each
  const gr=mulberry32(77),tuftC=[0x4f8a34,0x5f9a3c,0x6fa84a,0x3f7a2e];
  for(let n=0;n<520;n++){const x=-45+gr()*90,z=(gr()<.5?-1:1)*(7.4+gr()*26);
    if(col.blocked(x,z,0.15))continue;const c=tuftC[n%4];
    for(let k=0;k<3;k++){const a=gr()*6.28,h=0.18+gr()*0.2;batch.add(P.cyl(0,0.035,h,4),mats.foliage,P.M(x+Math.cos(a)*0.07,h/2,z+Math.sin(a)*0.07,a,(gr()-.5)*0.5,(gr()-.5)*0.5),c);}}
  // kerbside mailboxes
  for(const[x,s]of[[-32,-1],[-12,-1],[10,-1],[32,-1],[-26,1],[-4,1],[18,1],[38,1]]as const){
    B(0.08,1.05,0.08,x+2.2,0.53,s*7.3,mats.wood,0x5a4632);B(0.24,0.26,0.46,x+2.2,1.15,s*7.3,mats.paint,0x2e4a6e);}
}
batch.build(scene);
const triCount=Math.round(batch.tris);
// character (procedural soldier, animated limbs)
function soldier(color:number){
  const g=new THREE.Group();const M=(c:number,r=.8)=>new THREE.MeshStandardMaterial({color:c,roughness:r});
  const add=(geo:THREE.BufferGeometry,mat:THREE.Material,x:number,y:number,z:number)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;g.add(m);return m;};
  const uni=M(color),dark=M(0x2a2e33),skin=M(0xc89878,.65);
  add(new THREE.CapsuleGeometry(0.21,0.42,6,14),uni,0,1.18,0); // torso
  add(new THREE.BoxGeometry(0.42,0.5,0.16),dark,0,1.22,0.17); // vest front
  for(let i=0;i<3;i++)add(new THREE.BoxGeometry(0.1,0.16,0.06),M(0x4a5240),-0.13+i*0.13,1.08,0.27);
  add(new THREE.SphereGeometry(0.145,20,16),skin,0,1.66,0);
  add(new THREE.SphereGeometry(0.165,20,12,0,Math.PI*2,0,Math.PI*0.55),dark,0,1.7,0); // helmet
  add(new THREE.BoxGeometry(0.2,0.07,0.05),dark,0,1.66,0.14); // visor
  const limbs:THREE.Mesh[]=[];
  for(const s of[-1,1]){
    const arm=add(new THREE.CapsuleGeometry(0.075,0.42,5,10),uni,s*0.3,1.22,0.08);arm.rotation.x=-0.9;arm.rotation.z=s*0.25;limbs.push(arm);
    const leg=add(new THREE.CapsuleGeometry(0.095,0.55,5,10),dark,s*0.13,0.48,0);limbs.push(leg);
    add(new THREE.BoxGeometry(0.13,0.09,0.27),dark,s*0.13,0.05,0.05);
  }
  // held rifle
  const gun=new THREE.Group();const gm=M(0x1c1e20,.45);
  const gb=(sx:number,sy:number,sz:number,x:number,y:number,z:number)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),gm);m.position.set(x,y,z);gun.add(m);};
  gb(0.06,0.09,0.62,0,0,0);gb(0.045,0.045,0.34,0,0.02,0.46);gb(0.05,0.16,0.09,0,-0.13,0.02);gb(0.05,0.07,0.2,0,0.09,-0.05);
  gun.position.set(0.12,1.32,0.34);g.add(gun);
  (g as any).limbs=limbs;return g;
}
function makeMesh(name:string,color:number){
  const g=soldier(color);
  const c=document.createElement('canvas');c.width=256;c.height=48;const x=c.getContext('2d')!;
  x.font='bold 30px sans-serif';x.textAlign='center';x.fillStyle='rgba(0,0,0,.45)';x.fillRect(28,4,200,40);x.fillStyle='#fff';x.fillText(name,128,36);
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthTest:false}));
  sp.scale.set(1.7,0.32,1);sp.position.y=2.15;g.add(sp);scene.add(g);return g;
}
// weapons + viewmodels with gloved hands
type Weapon={name:string;dmg:number;rate:number;mag:number;reload:number;spread:number;zoom:number;auto:boolean;len:number;scope?:boolean};
const WEAPONS:Weapon[]=[
 {name:'VK-7 RIFLE',dmg:1,rate:0.115,mag:30,reload:1.4,spread:0.011,zoom:1.35,auto:true,len:0.85},
 {name:'KITE SMG',dmg:0.72,rate:0.07,mag:36,reload:1.15,spread:0.02,zoom:1.2,auto:true,len:0.62},
 {name:'LONGSHOT',dmg:3.4,rate:1.15,mag:5,reload:2.4,spread:0.0012,zoom:3.6,auto:false,len:1.12,scope:true}];
let wi=0;const W=()=>WEAPONS[wi];
const viewmodel=new THREE.Group();camera.add(viewmodel);scene.add(camera);
let flashLight=new THREE.PointLight(0xffb060,0,9);
// viewmodel placement: gun lower-right, stock exits the bottom-right corner; ADS shifts the sight line onto the crosshair
const VM={x:0.17,y:-0.165,z:-0.5,sight:0.083};
function buildViewmodel(){
  viewmodel.clear();const w=W();const L=w.len;
  const std=(color:number,roughness:number,metalness:number,env=1)=>new THREE.MeshStandardMaterial({color,roughness,metalness,envMapIntensity:env});
  const steel=std(0x6d747c,.32,.85,1.3),polymer=std(0x3a3f45,.6,.05),furn=std(0x9c8662,.68,0),optic=std(0x1d4a6e,.05,.9,1.6);
  const glove=std(0x454a42,.86,0),pad=std(0x2c302b,.7,0),sleeve=std(0x5f6d52,.95,0),cuff=std(0x4a5640,.9,0);
  const g=new THREE.Group();
  type O={rx?:number;ry?:number;rz?:number;s?:[number,number,number];p?:THREE.Object3D};
  const add=(geo:THREE.BufferGeometry,mat:THREE.Material,x:number,y:number,z:number,o:O={})=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);
    m.rotation.set(o.rx||0,o.ry||0,o.rz||0);if(o.s)m.scale.set(...o.s);(o.p||g).add(m);return m;};
  const BX=(sx:number,sy:number,sz:number)=>new THREE.BoxGeometry(sx,sy,sz);
  const CY=(r:number,h:number,seg=16)=>new THREE.CylinderGeometry(r,r,h,seg);
  const CP=(r:number,len:number)=>new THREE.CapsuleGeometry(r,len,4,10);
  const ball=new THREE.SphereGeometry(1,18,14);
  // capsule starting at a point and running along a direction (forearms)
  const limb=(mat:THREE.Material,r:number,len:number,from:THREE.Vector3,dir:THREE.Vector3,p:THREE.Object3D)=>{const d=dir.clone().normalize();
    const m=new THREE.Mesh(CP(r,len),mat);m.position.copy(from).addScaledVector(d,len/2);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d);p.add(m);return m;};
  // --- gun (barrel along -z, receiver centred at origin)
  add(BX(0.05,0.075,L*0.5),polymer,0,0,-L*0.12);                       // receiver
  add(BX(0.052,0.02,L*0.5),steel,0,0.042,-L*0.12);                     // top cover
  for(let i=0;i<7;i++)add(BX(0.056,0.012,0.014),steel,0,0.057,-L*0.34+i*0.04); // rail teeth
  add(BX(0.046,0.062,L*0.32),furn,0,-0.006,-L*0.52);                  // handguard
  for(let i=0;i<4;i++)add(BX(0.048,0.012,0.03),polymer,0,0.004,-L*0.42-i*0.055); // vent slots
  add(CY(0.0125,L*0.4),steel,0,0.014,-L*0.84,{rx:Math.PI/2});          // barrel
  add(CY(0.021,0.075),steel,0,0.014,-L*1.06,{rx:Math.PI/2});           // muzzle brake
  add(BX(0.034,0.15,0.062),polymer,0,-0.11,-L*0.2,{rx:0.16});          // magazine
  add(BX(0.03,0.11,0.048),polymer,0,-0.085,L*0.1,{rx:-0.3});           // pistol grip (raked back)
  add(BX(0.012,0.012,0.07),steel,0,-0.05,L*0.1-0.065);                 // trigger guard
  add(BX(0.04,0.065,L*0.28),furn,0,-0.012,L*0.3);                      // stock
  add(BX(0.042,0.04,0.02),pad,0,-0.012,L*0.45);                        // butt pad
  if(w.scope){add(CY(0.026,0.22,20),steel,0,0.098,-L*0.16,{rx:Math.PI/2});
    add(CY(0.032,0.045,20),steel,0,0.098,-L*0.16-0.12,{rx:Math.PI/2});
    add(CY(0.028,0.006,20),optic,0,0.098,-L*0.16-0.143,{rx:Math.PI/2});
    for(const dz of[-0.06,0.05])add(BX(0.03,0.04,0.02),steel,0,0.072,-L*0.16+dz);}
  else{add(BX(0.01,0.04,0.012),steel,0,0.075,-L*0.66);                 // front post
    add(BX(0.044,0.034,0.016),steel,0,0.07,-L*0.02);                   // rear aperture
    add(BX(0.012,0.012,0.018),polymer,0,0.093,-L*0.02);}
  // --- trigger hand in grip space (grip axis = y, front = -z); fingers wrap onto the near (-x) side
  const gh=new THREE.Group();gh.position.set(0,-0.085,L*0.1);gh.rotation.x=-0.3;g.add(gh);
  add(ball,glove,0.03,0,0.008,{s:[0.022,0.055,0.04],p:gh});             // back of hand
  add(BX(0.012,0.06,0.03),pad,0.05,0.005,0.006,{p:gh});                 // knuckle pad
  for(const[i,y]of[[0,-0.006],[1,-0.031],[2,-0.054]]as const){const r=0.0098-i*0.0007;
    add(CP(r,0.026),glove,0.006,y,-0.034,{rz:Math.PI/2,p:gh});           // across the front
    add(CP(r,0.02),glove,-0.022,y,-0.018,{rx:Math.PI/2,p:gh});}          // back along near side
  add(CP(0.0095,0.036),glove,-0.02,0.042,-0.05,{rx:Math.PI/2-0.25,p:gh}); // index by the trigger
  add(CP(0.011,0.036),glove,-0.024,0.05,0.002,{rx:Math.PI/2+0.35,p:gh});  // thumb along receiver
  add(CY(0.031,0.045),cuff,0.04,-0.06,0.035,{rx:-0.75,rz:-0.35,p:gh});
  limb(sleeve,0.034,0.34,new THREE.Vector3(0.045,-0.075,0.05),new THREE.Vector3(0.35,-0.62,0.7),gh);
  // --- support hand under the handguard, fingers curl up the near side
  const sh=new THREE.Group();sh.position.set(0,-0.006,-L*0.55);g.add(sh);
  add(ball,glove,0.002,-0.052,0.004,{s:[0.034,0.02,0.048],p:sh});       // palm
  for(const[i,z]of[[0,-0.033],[1,-0.012],[2,0.009],[3,0.029]]as const){const r=0.0096-(i===3?0.0015:0);
    add(CP(r,0.026),glove,-0.031,-0.028,z,{rz:-0.25,p:sh});             // finger up the side
    add(CP(r*0.95,0.012),glove,-0.026,0.002,z,{rz:0.5,p:sh});}          // tip curling over
  add(BX(0.03,0.012,0.09),pad,-0.034,-0.03,-0.002,{p:sh});              // knuckle strip
  add(CP(0.011,0.03),glove,0.032,-0.02,-0.018,{rx:Math.PI/2-0.3,p:sh});  // thumb (far side)
  add(CY(0.03,0.045),cuff,-0.008,-0.08,0.03,{rx:0.55,p:sh});
  limb(sleeve,0.033,0.42,new THREE.Vector3(-0.012,-0.09,0.04),new THREE.Vector3(-0.32,-0.72,0.6),sh);
  g.position.set(VM.x,VM.y,VM.z);g.rotation.set(0.012,0,0);viewmodel.add(g);
  VM.sight=w.scope?0.098:0.083;
  flashLight.position.set(VM.x,VM.y+0.02,VM.z-L*1.1);viewmodel.add(flashLight);
  $('weapon').textContent=w.name;
}
// entities
type Ent={id:string;name:string;pos:THREE.Vector3;yaw:number;hp:number;k:number;d:number;mesh?:THREE.Group;bot?:boolean;shootT?:number;path?:THREE.Vector3[];pathI?:number;repath?:number;walk?:number;lastSeen?:number};
const spawns=MAP==='industrial'?[[-40,26],[40,26],[-40,-12],[40,-26],[0,28],[24,26],[-24,26],[40,8]]:[[-42,0],[42,0],[-42,-7],[42,7],[0,7],[0,-7],[-22,7],[22,-7]];
const spawnPos=()=>{const s=spawns[Math.floor(Math.random()*spawns.length)];return new THREE.Vector3(s[0],0,s[1]);};
const me:Ent={id:'me',name:'ADITYA',pos:MAP==='suburb'?new THREE.Vector3(-42,0,2.6):new THREE.Vector3(-40,0,26),yaw:MAP==='suburb'?-1.4:-Math.PI/2,hp:100,k:0,d:0};
const others=new Map<string,Ent>();const bots:Ent[]=[];
['VIPER','GHOST','RAZOR','HAVOC','ONYX'].forEach((n,i)=>{const b:Ent={id:'bot'+i,name:n,pos:spawnPos(),yaw:0,hp:100,k:0,d:0,bot:true,shootT:2+i,repath:0,walk:0};b.mesh=makeMesh(n,0x8a3a2e);bots.push(b);});
// grid A* pathfinding
function findPath(a:THREE.Vector3,b:THREE.Vector3):THREE.Vector3[]{
  const cs=4,gx=(x:number)=>Math.round((x+46)/cs),gz=(z:number)=>Math.round((z+34)/cs);
  const Wd=24,Hd=18,key=(x:number,z:number)=>z*Wd+x;
  const blocked=(x:number,z:number)=>col.blocked(-46+x*cs,-34+z*cs,0.55);
  const s=[gx(a.x),gz(a.z)],t=[gx(b.x),gz(b.z)];
  const open=new Map<number,number>([[key(s[0],s[1]),0]]);const came=new Map<number,number>();const gs=new Map<number,number>([[key(s[0],s[1]),0]]);
  const h=(x:number,z:number)=>Math.hypot(x-t[0],z-t[1]);
  let guard=0;
  while(open.size&&guard++<600){
    let cur=-1,best=1e9;for(const[k,v]of open)if(v<best){best=v;cur=k;}
    open.delete(cur);const cx=cur%Wd,cz=(cur/Wd)|0;
    if(cx===t[0]&&cz===t[1]){const pts:THREE.Vector3[]=[];let k=cur;while(k!==undefined){pts.push(new THREE.Vector3(-46+(k%Wd)*cs,0,-34+((k/Wd)|0)*cs));k=came.get(k)!;if(pts.length>60)break;}return pts.reverse();}
    for(const[dx,dz]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]as const){
      const nx=cx+dx,nz=cz+dz;if(nx<0||nz<0||nx>=Wd||nz>=Hd||blocked(nx,nz))continue;
      const nk=key(nx,nz),ng=(gs.get(cur)??0)+Math.hypot(dx,dz);
      if(ng<(gs.get(nk)??1e9)){gs.set(nk,ng);came.set(nk,cur);open.set(nk,ng+h(nx,nz));}
    }
  }
  return [b.clone()];
}
// audio
let AC:AudioContext|null=null;
const beep=(f:number,d:number,t:OscillatorType,g=0.12,sl=0)=>{try{AC??=new AudioContext();const o=AC.createOscillator(),gn=AC.createGain();o.type=t;o.frequency.value=f;if(sl)o.frequency.exponentialRampToValueAtTime(Math.max(30,f+sl),AC.currentTime+d);gn.gain.setValueAtTime(g,AC.currentTime);gn.gain.exponentialRampToValueAtTime(.001,AC.currentTime+d);o.connect(gn).connect(AC.destination);o.start();o.stop(AC.currentTime+d);}catch{}};
const sShoot=()=>{beep(150,.13,'sawtooth',.18,-100);beep(850,.04,'square',.05,-550);};
// net
let peer:Peer|null=null,isHost=false,conns=new Map<string,DataConnection>(),hostConn:DataConnection|null=null,mode='menu',netStatus='solo';
const send=(m:Msg)=>{if(isHost)conns.forEach(c=>c.open&&c.send(m));else hostConn?.open&&hostConn.send(m);};
const nameOf=(id:string)=>id===me.id?me.name:others.get(id)?.name||bots.find(b=>b.id===id)?.name||id;
function feed(s:string){const f=$('feed');f.innerHTML=s+'<br/>'+f.innerHTML.split('<br/>').slice(0,5).join('<br/>');}
function onMsg(m:any,from?:DataConnection){
  if(!validMsg(m))return;
  if(isHost&&from)for(const id of relayTargets(true,from.peer,[...conns.keys()]))conns.get(id)?.send(m);
  if(m.t==='state'&&m.id!==me.id){let e=others.get(m.id);
    if(!e){e={id:m.id,name:m.name,pos:new THREE.Vector3(),yaw:0,hp:100,k:0,d:0,walk:0};e.mesh=makeMesh(m.name,0x2e5a8a);others.set(m.id,e);feed(m.name+' joined');}
    e.pos.set(m.p[0],m.p[1],m.p[2]);e.yaw=m.yaw;e.hp=m.hp;e.k=m.k;e.d=m.d;e.lastSeen=performance.now();}
  else if(m.t==='shoot'&&m.id!==me.id)tracer(new THREE.Vector3(...m.o),new THREE.Vector3(...m.dir),0xffcc88,60);
  else if(m.t==='hit'&&m.to===me.id)hurt(m.dmg,m.from);
  else if(m.t==='death'){feed(nameOf(m.killer)+' ▸ '+nameOf(m.victim));const e=others.get(m.victim);if(e)e.hp=0;}
  else if(m.t==='bots'&&!isHost)m.bots.forEach((sb:any)=>{const b=bots.find(x=>x.id===sb.id);if(b){b.pos.set(sb.p[0],sb.p[1],sb.p[2]);b.yaw=sb.yaw;b.hp=sb.hp;}});
}
function startNet(host:boolean,code:string){
  isHost=host;me.name=(($('name')as HTMLInputElement).value||'PLAYER').toUpperCase();
  me.id=host?'host-'+me.name:'p-'+Math.random().toString(36).slice(2,8);
  $('status').textContent=host?'Creating room '+code+'…':'Joining '+code+'…';
  peer=new Peer(host?roomPeerId(code):undefined as any,{debug:0});
  peer.on('open',()=>{if(host){netStatus='hosting '+code;begin();}
    else{hostConn=peer!.connect(roomPeerId(code),{reliable:true});
      hostConn.on('open',()=>{netStatus='joined '+code;send({t:'hello',id:me.id,name:me.name});begin();});
      hostConn.on('data',d=>onMsg(d));hostConn.on('error',()=>$('status').textContent='Room not found — host first or solo.');}});
  peer.on('connection',c=>{conns.set(c.peer,c);c.on('data',d=>onMsg(d,c));c.on('close',()=>conns.delete(c.peer));});
  peer.on('error',(e:any)=>$('status').textContent='Network: '+e.type+(e.type==='unavailable-id'?' — code taken, join instead.':''));
}
// gameplay
let pitch=0,vy=0,ammo=30,reloading=0,ads=false,firing=false,fireT=0,recoil=0,bob=0;
const keys=new Set<string>();let joyVec={x:0,y:0};
const isTouch=matchMedia('(pointer:coarse)').matches;
addEventListener('keydown',e=>{keys.add(e.code);if(e.code==='KeyR')reload();
  if(e.code==='Digit1'||e.code==='Digit2'||e.code==='Digit3'){wi=+e.code.slice(-1)-1;ammo=W().mag;buildViewmodel();}});
addEventListener('keyup',e=>keys.delete(e.code));
// requestPointerLock returns a promise that rejects without a user gesture / right after an exit — swallow it
function lockPointer(){try{const p=renderer.domElement.requestPointerLock() as unknown as Promise<void>|undefined;p?.catch?.(()=>{});}catch{}}
renderer.domElement.addEventListener('click',()=>{if(mode==='play'&&!isTouch)lockPointer();});
document.addEventListener('mousemove',e=>{if(document.pointerLockElement!==renderer.domElement)return;
  me.yaw-=e.movementX*0.0021;pitch=THREE.MathUtils.clamp(pitch-e.movementY*0.0021,-1.35,1.35);});
addEventListener('mousedown',e=>{if(mode==='play'&&document.pointerLockElement){if(e.button===0)firing=true;if(e.button===2)ads=true;}});
addEventListener('mouseup',e=>{if(e.button===0)firing=false;if(e.button===2)ads=false;});
addEventListener('contextmenu',e=>e.preventDefault());
function reload(){if(ammo<W().mag&&!reloading){reloading=W().reload;beep(480,.09,'square',.06);}}
const tracers:{l:THREE.Line;life:number}[]=[];
function tracer(o:THREE.Vector3,dir:THREE.Vector3,color=0xffdd99,maxD=90){
  const wallD=col.raycast(o,dir,maxD);const end=o.clone().add(dir.clone().multiplyScalar(wallD));
  const l=new THREE.Line(new THREE.BufferGeometry().setFromPoints([o,end]),new THREE.LineBasicMaterial({color,transparent:true,opacity:.9}));
  scene.add(l);tracers.push({l,life:.07});
  const n=12,a=new Float32Array(n*3);for(let i=0;i<n;i++)a.set([end.x,end.y,end.z],i*3);
  const pg=new THREE.BufferGeometry();pg.setAttribute('position',new THREE.BufferAttribute(a,3));
  const pts=new THREE.Points(pg,new THREE.PointsMaterial({color:0xffaa44,size:.08}));scene.add(pts);
  setTimeout(()=>{scene.remove(pts);pg.dispose();},150);
  return wallD;
}
function explode(p:THREE.Vector3){
  beep(70,.5,'sawtooth',.3,-40);
  const n=90,a=new Float32Array(n*3),v:THREE.Vector3[]=[];
  for(let i=0;i<n;i++){a.set([p.x,p.y,p.z],i*3);v.push(new THREE.Vector3().randomDirection().multiplyScalar(3+Math.random()*7));}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(a,3));
  const pts=new THREE.Points(g,new THREE.PointsMaterial({color:0xff7722,size:.22}));scene.add(pts);
  const t0=performance.now();const tick=()=>{const t=(performance.now()-t0)/700;if(t>1){scene.remove(pts);g.dispose();return;}
    const arr=g.attributes.position.array as Float32Array;v.forEach((vv,i)=>{arr[i*3]+=vv.x*.016;arr[i*3+1]+=(vv.y-=9*.016)*.016;arr[i*3+2]+=vv.z*.016;});
    g.attributes.position.needsUpdate=true;requestAnimationFrame(tick);};tick();
  if(me.pos.distanceTo(p)<6)hurt(28,'');
}
function shoot(){
  if(reloading)return;if(ammo<=0){reload();return;}
  ammo--;fireT=W().rate;recoil=Math.min(1,recoil+(W().scope?0.9:0.32));sShoot();flashLight.intensity=22;
  const dir=new THREE.Vector3();camera.getWorldDirection(dir);
  const sp=W().spread*(ads?0.25:1);dir.x+=(Math.random()-.5)*sp*2;dir.y+=(Math.random()-.5)*sp*2;dir.normalize();
  const origin=camera.position.clone();
  const wallD=tracer(origin.clone().add(dir.clone().multiplyScalar(1.1)),dir);
  send({t:'shoot',id:me.id,o:origin.toArray(),dir:dir.toArray()});
  // destructibles
  for(const d of destructibles){if(d.hp<=0)continue;const to=d.pos.clone().sub(origin);const dist=to.length();
    if(dist<wallD+1&&to.normalize().dot(dir)>Math.cos(Math.atan2(0.85,dist))){
      d.hp-=26*W().dmg;d.mesh.position.x+=(Math.random()-.5)*.05;
      if(d.hp<=0){scene.remove(d.mesh);if(d.box){d.box.maxY=0;d.box.minY=-10;}if(d.barrel)explode(d.pos);feed(me.name+' destroyed '+(d.barrel?'barrel':'crate'));
        setTimeout(()=>{d.hp=d.barrel?25:45;scene.add(d.mesh);if(d.box){d.box.maxY=d.barrel?.92:1.15;d.box.minY=0;}},12000);}
      return;}}
  const targets=[...(isHost||!peer?bots:[]),...others.values()];
  let best:{e:Ent;dist:number;head:boolean}|null=null;
  for(const e of targets){if(e.hp<=0)continue;
    for(const[hy,head]of[[1.66,true],[1.15,false]]as const){
      const c=e.pos.clone();c.y+=hy;const to=c.sub(origin);const dist=to.length();
      if(dist>wallD+0.6)continue;
      const ang=Math.acos(THREE.MathUtils.clamp(to.normalize().dot(dir),-1,1));
      if(ang<Math.atan2(head?0.22:0.48,dist)&&(!best||dist<best.dist))best={e,dist,head};}}
  if(best){const dmg=Math.round(damageFor(best.head,best.dist)*W().dmg);beep(1250,.06,'sine',.09);
    $('hit').textContent=best.head?'HEADSHOT '+dmg:'HIT '+dmg;$('hit').style.opacity='1';setTimeout(()=>$('hit').style.opacity='0',320);
    if(best.e.bot)damageBot(best.e,dmg);else send({t:'hit',from:me.id,to:best.e.id,dmg,head:best.head});}
}
function damageBot(b:Ent,dmg:number){b.hp-=dmg;if(b.hp<=0){b.d++;me.k++;feed(me.name+' ▸ '+b.name);send({t:'death',victim:b.id,killer:me.id});
  setTimeout(()=>{b.hp=100;b.pos.copy(spawnPos());b.path=undefined;},2500);}}
function hurt(dmg:number,from:string){if(me.hp<=0||mode!=='play')return;me.hp-=dmg;beep(210,.16,'triangle',.14,-110);
  $('dmg').style.opacity='1';setTimeout(()=>$('dmg').style.opacity='0',200);
  if(me.hp<=0){me.d++;const k=others.get(from)||bots.find(b=>b.id===from);if(k)k.k++;
    feed(nameOf(from)+' ▸ '+me.name);send({t:'death',victim:me.id,killer:from});
    setTimeout(()=>{me.hp=100;me.pos.copy(spawnPos());ammo=W().mag;},2200);}}
function updateBots(dt:number){
  if(peer&&!isHost)return;
  for(const b of bots){if(b.hp<=0)continue;
    const eye=b.pos.clone();eye.y+=1.55;const myEye=me.pos.clone();myEye.y+=1.4;
    const dist=b.pos.distanceTo(me.pos);const see=me.hp>0&&dist<55&&col.los(eye,myEye);
    b.repath=(b.repath||0)-dt;
    if(!see||dist>16){
      if(b.repath<=0||!b.path||(b.pathI??0)>=b.path.length){b.path=findPath(b.pos,me.pos);b.pathI=1;b.repath=4+Math.random()*3;}
      const wp=b.path[Math.min(b.pathI??1,b.path.length-1)];
      if(wp){const to=wp.clone().sub(b.pos);to.y=0;
        if(to.length()<1.6)b.pathI=(b.pathI??1)+1;
        else{b.yaw=Math.atan2(to.x,to.z);b.pos.add(to.normalize().multiplyScalar(dt*3.6));b.walk=(b.walk||0)+dt*9;}}
    }else{
      b.yaw=Math.atan2(me.pos.x-b.pos.x,me.pos.z-b.pos.z);
      const side=new THREE.Vector3(Math.cos(b.yaw),0,-Math.sin(b.yaw));
      b.pos.add(side.multiplyScalar(Math.sin(performance.now()/900+b.pos.x)*dt*2.2));b.walk=(b.walk||0)+dt*7;
    }
    col.resolve(b.pos,0.42,1.8);b.pos.y=col.groundAt(b.pos,0.42);
    b.shootT=(b.shootT||2)-dt;
    if(see&&b.shootT<=0&&dist<42){b.shootT=1.15+Math.random()*1.5;
      const dir=myEye.clone().sub(eye).normalize();dir.x+=(Math.random()-.5)*.085;dir.y+=(Math.random()-.5)*.045;dir.normalize();
      tracer(eye,dir,0xff8866,60);beep(135,.11,'sawtooth',Math.max(.015,.12-dist*.0025),-85);
      const wallD=col.raycast(eye,dir,60);
      if(wallD>=dist-1&&Math.random()<(dist<15?.4:.22))hurt(8+Math.random()*8,b.id);}
  }
}
// HUD minimap
function drawMap(){
  const c=$('map')as HTMLCanvasElement,x=c.getContext('2d')!;x.clearRect(0,0,120,120);
  x.fillStyle='rgba(10,16,22,.75)';x.fillRect(0,0,120,120);
  const sx=(v:number)=>(v+46)/92*120,sz=(v:number)=>(v+34)/68*120;
  x.fillStyle='#5a6a72';for(const s of minimapShapes)x.fillRect(sx(s.x-s.sx/2),sz(s.z-s.sz/2),s.sx/92*120,s.sz/68*120);
  const dot=(p:THREE.Vector3,col:string)=>{x.fillStyle=col;x.beginPath();x.arc(sx(p.x),sz(p.z),3.4,0,7);x.fill();};
  bots.forEach(b=>b.hp>0&&dot(b.pos,'#ff5544'));others.forEach(e=>e.hp>0&&dot(e.pos,'#44ccff'));dot(me.pos,'#ffffff');
}
function begin(){
  mode='play';$('menu').style.display='none';$('hud').style.display='block';
  if(isTouch)$('touch').style.display='block';else lockPointer();
  feed(MAP==='industrial'?'Dockyard — daylight':'Larkspur Lane — suburb');
}
$('host').onclick=()=>startNet(true,($('room')as HTMLInputElement).value||'ARENA1');
$('join').onclick=()=>startNet(false,($('room')as HTMLInputElement).value||'ARENA1');
$('solo').onclick=()=>{me.name=(($('name')as HTMLInputElement).value||'PLAYER').toUpperCase();begin();};
($('mapsel')as HTMLSelectElement).value=MAP;
($('mapsel')as HTMLSelectElement).onchange=e=>{location.search='?map='+(e.target as HTMLSelectElement).value;};
($('weaponsel')as HTMLSelectElement).onchange=e=>{wi=+(e.target as HTMLSelectElement).value;ammo=W().mag;buildViewmodel();};
($('quality')as HTMLSelectElement).onchange=e=>{const v=(e.target as HTMLSelectElement).value;
  gfx.auto=v==='auto';if(!gfx.auto)gfx.applyTier(v==='ultra'?2:v==='high'?1:0);};
// touch
const bindHold=(id:string,on:(d:boolean)=>void)=>{const el=$(id);
  el.addEventListener('touchstart',e=>{e.preventDefault();on(true);},{passive:false});
  el.addEventListener('touchend',e=>{e.preventDefault();on(false);},{passive:false});};
bindHold('fire',d=>firing=d);bindHold('ads',d=>ads=d);bindHold('rld',d=>d&&reload());
bindHold('jump',d=>{if(d&&me.pos.y<=col.groundAt(me.pos,.42)+0.02)vy=5.4;});
let joyId=-1,lookId=-1,lastLook={x:0,y:0};
addEventListener('touchstart',e=>{for(const t of e.changedTouches){
  if(t.clientX<innerWidth/2&&joyId<0)joyId=t.identifier;
  else if(lookId<0){lookId=t.identifier;lastLook={x:t.clientX,y:t.clientY};}}},{passive:true});
addEventListener('touchmove',e=>{for(const t of e.changedTouches){
  if(t.identifier===lookId){me.yaw-=(t.clientX-lastLook.x)*0.006;pitch=THREE.MathUtils.clamp(pitch-(t.clientY-lastLook.y)*0.006,-1.35,1.35);lastLook={x:t.clientX,y:t.clientY};}
  if(t.identifier===joyId){joyVec={x:THREE.MathUtils.clamp((t.clientX-80)/50,-1,1),y:THREE.MathUtils.clamp((80-(innerHeight-t.clientY-90))/50,-1,1)};}}},{passive:true});
addEventListener('touchend',e=>{for(const t of e.changedTouches){if(t.identifier===joyId){joyId=-1;joyVec={x:0,y:0};}if(t.identifier===lookId)lookId=-1;}});
buildViewmodel();
$('load').textContent='ready — '+triCount.toLocaleString()+' map tris · '+MAP;
// QA hooks
(window as any).__qa={start:()=>{me.name='QA';begin();},shoot,
  view:(x:number,z:number,yaw:number,p=0)=>{me.pos.set(x,0,z);me.yaw=yaw;pitch=p;bots.forEach(b=>b.pos.set(0,-50,0));},
  sun:()=>sunOff.toArray(),state:()=>({mode,hp:me.hp,ammo,bots:bots.length,map:MAP,tris:triCount,pos:me.pos.toArray()})};
if(params.get('qa')){me.name='QA';begin();if(MAP==='suburb'){me.pos.set(-42,0,2.6);me.yaw=-1.4;}else me.yaw=-0.7;pitch=-0.04;}
const _origin=new THREE.Vector3();
let last=performance.now(),netT=0,fpsAcc=0,fpsN=0,fps=60;
function loop(now:number){
  requestAnimationFrame(loop);const dt=Math.min(0.05,(now-last)/1000);last=now;
  fpsAcc+=dt;fpsN++;if(fpsAcc>0.5){fps=Math.round(fpsN/fpsAcc);fpsAcc=0;fpsN=0;}
  gfx.adapt(dt,now/1000);
  if(mode==='menu'){const t=now/1000;camera.position.set(Math.cos(t*0.07)*34,13+Math.sin(t*0.11)*3,Math.sin(t*0.07)*30);
    camera.lookAt(0,2,0);viewmodel.visible=false;}
  else{
    viewmodel.visible=!(ads&&W().scope);
    const sprint=keys.has('ShiftLeft')||keys.has('ShiftRight');
    const sp=(sprint?8.4:5.4)*(ads?0.55:1);
    const f=(keys.has('KeyW')?1:0)-(keys.has('KeyS')?1:0)+joyVec.y;
    const r=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0)+joyVec.x;
    const sin=Math.sin(me.yaw),cos=Math.cos(me.yaw);
    const mv=new THREE.Vector3(-sin*f+cos*r,0,-cos*f-sin*r);
    if(mv.lengthSq()>0){mv.normalize().multiplyScalar(sp*dt);me.pos.add(mv);bob+=dt*(sprint?11:8);}
    if(keys.has('Space')&&me.pos.y<=col.groundAt(me.pos,.42)+0.02)vy=5.4;
    vy-=14*dt;me.pos.y+=vy*dt;
    col.resolve(me.pos,0.42,1.8);
    const g=col.groundAt(me.pos,0.42);if(me.pos.y<g){me.pos.y=g;vy=0;}
    camera.position.set(me.pos.x,me.pos.y+1.62+Math.sin(bob)*0.028,me.pos.z);
    camera.rotation.order='YXZ';camera.rotation.y=me.yaw;camera.rotation.x=pitch+recoil*0.035;
    camera.fov=THREE.MathUtils.lerp(camera.fov,ads?74/W().zoom:(sprint&&f>0?79:74),dt*10);camera.updateProjectionMatrix();
    recoil=Math.max(0,recoil-dt*7);fireT-=dt;flashLight.intensity=Math.max(0,flashLight.intensity-dt*260);
    viewmodel.position.set(ads?-VM.x:Math.cos(bob*0.5)*0.004,ads?-(VM.y+VM.sight):Math.sin(bob)*0.004,(ads?0.07:0)+recoil*0.05);
    if(reloading){reloading-=dt;viewmodel.rotation.x=Math.sin((1-reloading/W().reload)*Math.PI)*0.7;
      if(reloading<=0){ammo=W().mag;viewmodel.rotation.x=0;}}
    if(firing&&fireT<=0&&(W().auto||true)){shoot();if(!W().auto)firing=false;}
    updateBots(dt);
    for(const e of[...bots,...others.values()]){if(!e.mesh)continue;
      e.mesh.visible=e.hp>0;e.mesh.position.copy(e.pos);e.mesh.rotation.y=e.yaw;
      const limbs=(e.mesh as any).limbs as THREE.Mesh[]|undefined;
      if(limbs){const w=Math.sin((e.walk=(e.walk||0)+dt*8));limbs[2].rotation.x=w*0.55;limbs[3].rotation.x=-w*0.55;}}
    netT-=dt;
    if(peer&&netT<=0){netT=0.06;send({t:'state',id:me.id,name:me.name,p:me.pos.toArray(),yaw:me.yaw,hp:me.hp,k:me.k,d:me.d});
      if(isHost)send({t:'bots',bots:bots.map(b=>({id:b.id,p:b.pos.toArray(),yaw:b.yaw,hp:b.hp}))});}
    $('stats').innerHTML='❤ '+Math.max(0,Math.round(me.hp))+' &nbsp; K '+me.k+' / D '+me.d+' &nbsp; '+fps+'fps '+netStatus;
    $('ammo').innerHTML=(reloading?'···':ammo)+'<span style="font-size:15px;opacity:.7"> / '+W().mag+'</span>';
    const rows=[me,...bots,...others.values()].sort((a,b)=>b.k-a.k).map(e=>e.name+' — '+e.k+'/'+e.d).join('<br/>');
    $('board').innerHTML='<b>'+(MAP==='industrial'?'DOCKYARD':'LARKSPUR')+'</b><br/>'+rows;
    drawMap();
  }
  for(let i=tracers.length-1;i>=0;i--){tracers[i].life-=dt;(tracers[i].l.material as THREE.Material).opacity=Math.max(0,tracers[i].life*12);
    if(tracers[i].life<=0){scene.remove(tracers[i].l);tracers.splice(i,1);}}
  const fc=mode==='menu'?_origin:me.pos;sun.position.copy(fc).add(sunOff);sun.target.position.copy(fc);
  gfx.render();
}
requestAnimationFrame(loop);
