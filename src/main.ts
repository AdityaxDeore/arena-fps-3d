import * as THREE from 'three';
import Peer, { DataConnection } from 'peerjs';
import { Gfx } from './core/renderer';
import { CollisionWorld } from './physics/collision';
import { Batcher } from './world/batch';
import { makeMats } from './world/materials';
import { loadTextures, loadDecals, setAnisotropy, hdriUrl } from './world/assets';
import { water as waterMat } from './world/weather';
import { loadSky } from './world/env';
import * as P from './world/props';
import { Props } from './world/models';
import { buildDockyard, MAP_HX, MAP_HZ, DIMS } from './world/map_dockyard';
import { measureHaze, installHaze, makeSkyDome } from './world/sky';
import { installInteriorAO, bakeContactAO, applyContactAO, groundDetail } from './world/shade';
import { loadGear, viewGun, Soldiers, Body, GunKey, Team, RIFLE_FIST } from './world/gear';
import { WEAPONS, WHEEL_ORDER, MODE_LABEL, clsOf, falloff, loadLoadout, saveLoadout, type Weapon } from './world/arsenal';
import { ArsenalUI, mountLoadout } from './ui/arsenal_ui';
import { beep, gunShot, gunSfx } from './core/audio';
import { FlameJet, FLAME_RANGE, FLAME_CONE } from './world/flame';
import { mulberry32 } from './core/rng';
import { buildCanyon } from './world/canyon';
import { FX, MuzzleFlash, surfaceOf } from './world/fx';
import { DroneFleet, SUN_RIM } from './world/drones';
import { Atmosphere } from './world/dust';
import { applyWear } from './world/wear';
import { prepRifle } from './world/rifle_hd';
import { TouchUI } from './ui/touch';
import { prefs, savePrefs, prefTier, isTouchDevice, QualityPref } from './core/quality';
import { roomPeerId, validMsg, relayTargets, relayable, damageFor, validDmg, PingTracker, SeqFilter, DeathDedupe, ClockSync, SnapBuffer, INTERP_MS, STATE_DT, PING_MS, Msg } from './net';
import './ui/ui.css';
const $=(id:string)=>document.getElementById(id)!;
/** thin progress bar + label on the start menu */
const setLoad=(f:number)=>{$('load').textContent='Loading '+Math.round(f*100)+'%';(($('bar').firstElementChild)as HTMLElement).style.transform='scaleX('+f+')';};
const params=new URLSearchParams(location.search);
const MAP=params.get('map')==='suburb'?'suburb':'industrial';
const scene=new THREE.Scene(); scene.fog=new THREE.Fog(0xcfe4f2,70,240);
const camera=new THREE.PerspectiveCamera(74,1,0.03,500);
const gfx=new Gfx(scene,camera); const renderer=gfx.renderer;
// CC0 HDRI sky (background + PMREM IBL) and PBR texture sets load together; procedural dome only if the HDRI fails
// CC0 hero gear (Poly Haven weapons + Quaternius soldier) loads alongside; it is required, there is no procedural fallback
const loadout0=loadLoadout();
const [tex,skyInfo,gear,decals]=await Promise.all([
  loadTextures(f=>setLoad(f)),
  loadSky(renderer,scene,hdriUrl('sky')).catch(()=>null),
  loadGear([WEAPONS[loadout0.primary].gear,WEAPONS[loadout0.secondary].gear]),loadDecals()]);
const sunOff=new THREE.Vector3(55,62,35);
// the M4 is the reference rifle: bake its edge data + swap its PBR materials before any viewmodel clones it
if(gear.guns.m4)prepRifle(gear.guns.m4,undefined,!isTouchDevice).catch(e=>console.warn('rifle',e));
if(skyInfo){
  // sun azimuth = the HDRI's sun (6° up in qwantani_sunset). The light itself is lifted to 21° so lanes are not one long
  // shadow and the 2-4 k shadow map is not stretched at grazing angles; the sky keeps the real low sun.
  const az=Math.atan2(skyInfo.sunDir.z,skyInfo.sunDir.x),el=Math.max(Math.asin(skyInfo.sunDir.y),THREE.MathUtils.degToRad(21));
  sunOff.set(Math.cos(el)*Math.cos(az),Math.sin(el),Math.cos(el)*Math.sin(az)).multiplyScalar(90);
  // sky dome at a controlled exposure + direction-dependent haze, both measured from the HDRI horizon band
  const hz=measureHaze(skyInfo.texture,skyInfo.sunDir);installHaze(hz);
  scene.background=null;scene.add(makeSkyDome(skyInfo.texture,hz));
  scene.environmentIntensity=0.78;
  (scene.fog as THREE.Fog).color.copy(hz.away);(scene.fog as THREE.Fog).near=15;(scene.fog as THREE.Fog).far=420;
  (window as any).__sky={sun:skyInfo.sunDir.toArray(),away:hz.away.toArray(),sunHaze:hz.sun.toArray()};
}else{
  const sky=new THREE.Mesh(new THREE.SphereGeometry(380,48,24),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,
  vertexShader:'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`varying vec3 v;void main(){vec3 d=normalize(v);float h=max(d.y,0.);
  vec3 c=mix(vec3(.86,.92,.97),vec3(.18,.42,.78),pow(h,.55));gl_FragColor=vec4(c,1.);}`}));
  scene.add(sky);
  const pmrem=new THREE.PMREMGenerator(renderer); scene.environment=pmrem.fromScene(new THREE.Scene().add(sky.clone()) as any,0.04).texture;
}
// warm dry-yard grade (no desert HDRI could be fetched this session): dust-warm haze, slightly lower fog start, amber sun
if(MAP==='industrial')installInteriorAO(DIMS.whX/2,DIMS.whZ/2,DIMS.whH,3,DIMS.door[0]/2);
// golden-hour sun: amber (HDRI sun texel ratio, desaturated toward white so albedo still reads); PCF soft (three r188
// removed PCFSoftShadowMap; PCFShadowMap + radius is its replacement). Tight 80 m box following the player.
const sun=new THREE.DirectionalLight(MAP==='industrial'?0xffd3a2:0xfff1de,3.35); sun.position.copy(sunOff); sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048); Object.assign(sun.shadow.camera,{left:-40,right:40,top:40,bottom:-40,near:1,far:200});
sun.shadow.bias=-0.00025; sun.shadow.normalBias=0.04; sun.shadow.radius=2.5; scene.add(sun,sun.target);
// pure-sky HDRIs have a dark lower hemisphere and there is no GI: a warm hemisphere fill stands in for sunlit-concrete bounce
// cool sky fill from above / warm sand bounce from below (shadows go cool, bounce-lit undersides go warm)
scene.add(new THREE.HemisphereLight(MAP==='industrial'?0xa9bdd8:0xc4d8ec,MAP==='industrial'?0xc09466:0xa89c8a,MAP==='industrial'?0.62:0.95));
const maxAniso=renderer.capabilities.getMaxAnisotropy();
gfx.onTier(t=>{sun.castShadow=!(isTouchDevice&&t===0);sun.shadow.mapSize.setScalar((isTouchDevice?[512,1024,2048]:[1024,2048,4096])[t]); if(sun.shadow.map){sun.shadow.map.dispose();(sun.shadow as any).map=null;}
  setAnisotropy(Math.min(maxAniso,(isTouchDevice?[2,4,8]:[4,8,16])[t]));});
// world build
const BX=MAP==='industrial'?MAP_HX:46,BZ=MAP==='industrial'?MAP_HZ:34; // playable half-extents (wall centres)
const col=new CollisionWorld(); col.bounds={minX:-BX,maxX:BX,minZ:-BZ,maxZ:BZ};
const mats=makeMats(tex,decals); if(MAP==='industrial')mats.ground.color.set(0xe4d0b0); const batch=new Batcher();
// sand-dusted yard slabs: the worn-concrete PBR set tinted toward dry sand (ambientCG Ground080 sand could not be downloaded)
const kit:P.Kit={b:batch,m:mats,col,rng:mulberry32(1337)};
const minimapShapes:{x:number;z:number;sx:number;sz:number;c:string}[]=[];
/** PlaneGeometry with UVs in metres (textures repeat at their real-world size) */
function metrePlane(w:number,h:number){const g=new THREE.PlaneGeometry(w,h),uv=g.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*w,uv.getY(i)*h);return g;}
function groundMat(){return MAP==='suburb'?new THREE.MeshStandardMaterial({color:0x6f9a4a,roughness:1}):mats.ground;}
const ground=new THREE.Mesh(metrePlane(480,440),groundMat());
ground.rotation.x=-Math.PI/2; ground.receiveShadow=true; scene.add(ground);
const B=(sx:number,sy:number,sz:number,x:number,y:number,z:number,mat:THREE.Material,c?:number,ry=0)=>batch.add(P.box(sx,sy,sz),mat,P.M(x,y,z,ry),c);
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
const destructibles:{mesh:THREE.Object3D;hp:number;pos:THREE.Vector3;barrel?:boolean;box?:any}[]=[];
// destructibles share the map's PBR materials: a framed timber crate, or a red ribbed fuel drum with a hazard band
const dynRng=mulberry32(4242),dynCol=new CollisionWorld();
function dynCrate(x:number,z:number,barrel=false){
  const mb=new Batcher(),g=new THREE.Group();
  if(barrel){mb.add(P.cyl(0.34,0.34,0.92,28),mats.paint,P.M(0,0.46,0),0xb8301c);
    for(const y of[0.04,0.31,0.61,0.9])mb.add(P.cyl(0.352,0.352,0.04,28),mats.metal,P.M(0,y,0),0x6a3a2a);
    mb.add(P.cyl(0.346,0.346,0.12,28,true),mats.hatch,P.M(0,0.76,0));
    mb.add(P.cyl(0.05,0.05,0.03,10),mats.metal,P.M(0.18,0.935,0.08),0x444444);}
  else P.crate({b:mb,m:mats,col:dynCol,rng:dynRng},0,0,1.15,1.15,1.15);
  mb.build(g);g.position.set(x,0,z);g.traverse(o=>{o.castShadow=o.receiveShadow=true;});scene.add(g);
  const bx=col.addBox(x,0,z,barrel?0.7:1.15,barrel?0.92:1.15,barrel?0.7:1.15,'destructible');
  destructibles.push({mesh:g,hp:barrel?25:45,pos:new THREE.Vector3(x,barrel?0.46:0.58,z),barrel,box:bx});
}
const props=new Props();
let mapSpawns:[number,number][]|null=null;let mapRoutes:[number,number][][]=[];
if(MAP==='industrial'){
  const out=buildDockyard(kit,props,scene,metrePlane);
  minimapShapes.push(...out.shapes);mapSpawns=out.spawns;mapRoutes=out.routes;
  for(const[x,z,barrel]of out.dyn)dynCrate(x,z,barrel);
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
// CC0 prop models stream in after the static batch; colliders already exist, so play is deterministic either way
await props.build(scene,renderer,f=>{$('load').textContent='loading props '+Math.round(f*100)+'%';}).catch(e=>console.warn('[props] load failed',e));
const triCount=Math.round(batch.tris+props.tris);
// characters: CC0 Quaternius SWAT, skinned + animated, team-tinted with a tiled fabric PBR detail layer
const soldiers=new Soldiers(gear,{fabric:tex.fabric,leather:tex.leather,polymer:tex.polymer});
// teams: A (blue, you + friendly bots) vs B (red). Soldier skins: friendly = slate/blue armband, hostile = olive/red armband
type TeamId='A'|'B';
const TC:Record<TeamId,string>={A:'#6fa8dc',B:'#d9694a'},TNAME:Record<TeamId,string>={A:'BLUE',B:'RED'};
const bodyTeam=(t:TeamId):Team=>t==='A'?'friendly':'hostile';
/** deterministic from the player id, so every peer agrees without a handshake: host is always A, guests split by id parity */
const teamOfId=(id:string):TeamId=>id.startsWith('host-')?'A':([...id].reduce((s,c)=>s+c.charCodeAt(0),0)%2?'B':'A');
const SCORE_LIMIT=30;
const teamScore:Record<TeamId,number>={A:0,B:0};
function makeBody(name:string,team:TeamId){
  const body=soldiers.spawn(bodyTeam(team));
  const c=document.createElement('canvas');c.width=256;c.height=48;const x=c.getContext('2d')!;
  x.font='bold 30px sans-serif';x.textAlign='center';x.fillStyle='rgba(0,0,0,.45)';x.fillRect(28,4,200,40);x.fillStyle=TC[team];x.fillText(name,128,36);
  // only teammates' tags show through walls; enemy tags are depth-tested (no wallhack)
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthTest:team!=='A'}));
  sp.scale.set(1.7,0.32,1);sp.position.y=2.15;body.root.add(sp);scene.add(body.root);return body;
}
// weapons: 20-gun arsenal (src/world/arsenal.ts). Fist sits at each model's origin; the rifle/pistol arms are re-seated onto it.
const RIFLE_HOLD:[number,number,number]=[0.13,-0.1,0.02],PISTOL_HOLD:[number,number,number]=[0.125,-0.105,-0.34];
let wi=loadout0.primary;const W=()=>WEAPONS[wi];
const ammoOf=WEAPONS.map(w=>w.mag);
const viewmodel=new THREE.Group();camera.add(viewmodel);scene.add(camera);
let flashLight=new THREE.PointLight(0xffb060,0,9);
// viewmodel placement: gun lower-right; ADS moves the viewmodel by −hold so the sight line sits on the crosshair
const VM={x:0,y:0,z:0,sight:0};
/** camera-space fist of the reference gun per hand class (M4 for rifles, Glock for pistols): every other gun is shifted so its fist lands in the same spot */
const fistRef:{rifle?:THREE.Vector3;pistol?:THREE.Vector3}={};
function buildViewmodel(){
  viewmodel.clear();const w=W(),src=gear.guns[w.gear];if(!src)return;
  const own=w.gear==='sniper'||w.gear==='m4'||w.gear==='pistol';
  const g=viewGun(src,w.sightDrop,w.gear==='sniper'?RIFLE_FIST:[0,0,0]);
  const hold=(w.pistol?PISTOL_HOLD:RIFLE_HOLD).slice() as [number,number,number];
  const slot=w.pistol?'pistol':'rifle';
  if(w.gear==='m4'||w.gear==='pistol')fistRef[slot]=g.fist.clone();
  const ref=fistRef[slot]??(slot==='rifle'&&gear.guns.m4?viewGun(gear.guns.m4,0.012,[0,0,0]).fist:undefined);
  if(!own&&ref&&w.gear!=='sniper'){hold[1]+=ref.y-g.fist.y;hold[2]+=ref.z-g.fist.z;}
  [VM.x,VM.y,VM.z]=hold;
  g.obj.position.set(VM.x,VM.y,VM.z);g.obj.rotation.set(0.012,-0.02,0);viewmodel.add(g.obj);
  // gloved CC0 first-person arms, posed onto this gun's grip + support points in Blender (blender/prep_arms.py)
  const armsKey=w.pistol?'pistol':'sniper';
  const rr=viewGun(gear.guns.sniper!,0.03,RIFLE_FIST).fist;
  viewmodel.add(soldiers.arms(armsKey,w.pistol||w.gear==='sniper'?undefined:g.fist.clone().sub(rr)));
  flashLight.position.set(VM.x,VM.y+0.01,VM.z-g.length-0.05);viewmodel.add(flashLight);
  hudWeapon();
}
function hudWeapon(){const w=W();$('w-name').textContent=w.name;
  $('w-meta').innerHTML='<span>'+clsOf(w.cls).label+'</span><span>'+MODE_LABEL[w.mode]+'</span>';}
// entities
type Ent={id:string;name:string;team:TeamId;pos:THREE.Vector3;yaw:number;hp:number;k:number;d:number;body?:Body;bot?:boolean;shootT?:number;path?:THREE.Vector3[];pathI?:number;repath?:number;walk?:number;lastSeen?:number;buf?:SnapBuffer;clk?:ClockSync;ping?:number;
  route?:[number,number][];routeI?:number;rbest?:number;stuck?:number;target?:Ent;seen?:boolean;tgtT?:number;burn?:number;burnAcc?:number;burner?:string};
const spawns=mapSpawns??[[-42,0],[42,0],[-42,-7],[42,7],[0,7],[0,-7],[-22,7],[22,-7]];
/** team A spawns on the west half, B on the east (map spawns sit behind full cover at both short ends) */
const spawnPos=(team:TeamId=Math.random()<0.5?'A':'B')=>{const pool=spawns.filter(s=>team==='A'?s[0]<0:s[0]>0),a=pool.length?pool:spawns;const s=a[Math.floor(Math.random()*a.length)];return new THREE.Vector3(s[0],0,s[1]);};
const me:Ent={id:'me',name:'ADITYA',team:'A',pos:MAP==='suburb'?new THREE.Vector3(-42,0,2.6):new THREE.Vector3(spawns[0][0],0,spawns[0][1]),yaw:MAP==='suburb'?-1.4:-Math.PI/2,hp:100,k:0,d:0};
const others=new Map<string,Ent>();const bots:Ent[]=[];
// 3v3 in solo: you + VIPER + GHOST (blue) against RAZOR + HAVOC + ONYX (red)
(['VIPER','GHOST','RAZOR','HAVOC','ONYX'] as const).forEach((n,i)=>{const team:TeamId=i<2?'A':'B';const b:Ent={id:'bot'+i,name:n,team,pos:spawnPos(team),yaw:0,hp:100,k:0,d:0,bot:true,shootT:2+i,repath:0,walk:0};b.body=makeBody(n,team);assignRoute(b);bots.push(b);});
/** give a bot one of the map's team-side routes (authored for the west team, mirrored for east) */
function assignRoute(b:Ent){if(!mapRoutes.length){return;}const r=mapRoutes[Math.floor(Math.random()*mapRoutes.length)];
  b.route=r.map(([x,z])=>[b.team==='A'?x:-x,z] as [number,number]);b.routeI=0;b.rbest=1e9;b.stuck=0;b.path=undefined;}
const entsAll=()=>[me,...bots,...others.values()];
const entOf=(id:string)=>entsAll().find(e=>e.id===id);
const flame=new FlameJet(scene);
const remoteFlame=new Map<string,{o:THREE.Vector3;dir:THREE.Vector3;t:number}>();
let shieldUntil=0,matchOver=0;
// grid A* pathfinding
function findPath(a:THREE.Vector3,b:THREE.Vector3):THREE.Vector3[]{
  const cs=2,gx=(x:number)=>Math.round((x+BX)/cs),gz=(z:number)=>Math.round((z+BZ)/cs);
  const Wd=BX+1,Hd=BZ+1,key=(x:number,z:number)=>z*Wd+x;
  const blocked=(x:number,z:number)=>col.blocked(-BX+x*cs,-BZ+z*cs,0.5);
  const s=[gx(a.x),gz(a.z)],t=[gx(b.x),gz(b.z)];
  const open=new Map<number,number>([[key(s[0],s[1]),0]]);const came=new Map<number,number>();const gs=new Map<number,number>([[key(s[0],s[1]),0]]);
  const h=(x:number,z:number)=>Math.hypot(x-t[0],z-t[1]);
  let guard=0;
  while(open.size&&guard++<2500){
    let cur=-1,best=1e9;for(const[k,v]of open)if(v<best){best=v;cur=k;}
    open.delete(cur);const cx=cur%Wd,cz=(cur/Wd)|0;
    if(cx===t[0]&&cz===t[1]){const pts:THREE.Vector3[]=[];let k=cur;while(k!==undefined){pts.push(new THREE.Vector3(-BX+(k%Wd)*cs,0,-BZ+((k/Wd)|0)*cs));k=came.get(k)!;if(pts.length>160)break;}return pts.reverse();}
    for(const[dx,dz]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]as const){
      const nx=cx+dx,nz=cz+dz;if(nx<0||nz<0||nx>=Wd||nz>=Hd||blocked(nx,nz))continue;
      const nk=key(nx,nz),ng=(gs.get(cur)??0)+Math.hypot(dx,dz);
      if(ng<(gs.get(nk)??1e9)){gs.set(nk,ng);came.set(nk,cur);open.set(nk,ng+h(nx,nz));}
    }
  }
  return [b.clone()];
}
// audio: src/core/audio.ts (shared context, synthesized guns)
// net
let peer:Peer|null=null,isHost=false,conns=new Map<string,DataConnection>(),hostConn:DataConnection|null=null,mode='menu',netStatus='solo';
const deaths=new DeathDedupe(),seqF=new SeqFilter(),pingOf=new Map<string,PingTracker>(),connPlayer=new Map<string,string>(),botClk=new ClockSync();
let sSeq=0,fSeq=0,bSeq=0;
/** guest: RTT to host (key 'host'); host: RTT per guest id. Measured from ping/pong, never estimated. */
const myPing=()=>{const t=pingOf.get('host');return t&&t.fresh(performance.now())?Math.round(t.rtt):undefined;};
const pingText=(e:Ent):string=>{if(e.bot)return '—';const id=e===me?me.id:e.id;if(id.startsWith('host-'))return 'HOST';
  const v=e===me?myPing():e.ping;return v===undefined?'—':String(Math.round(v));};
function sendPings(){if(!peer)return;const m:Msg={t:'ping',id:me.id,ts:performance.now()};if(isHost)conns.forEach(c=>c.open&&c.send(m));else hostConn?.open&&hostConn.send(m);}
function removeOther(id:string){const e=others.get(id);if(!e)return;e.body?.root.removeFromParent();others.delete(id);remoteFlame.delete(id);
  seqF.clear('s'+id);seqF.clear('f'+id);pingOf.delete(id);feed(nameTag(e,id)+' left');}
function ensureOther(id:string,name:string,team?:TeamId){let e=others.get(id);
  if(!e){const t:TeamId=team??teamOfId(id);e={id,name,team:t,pos:new THREE.Vector3(),yaw:0,hp:100,k:0,d:0,walk:0,buf:new SnapBuffer(),clk:new ClockSync()};e.body=makeBody(name,t);others.set(id,e);feed(tagOf(e)+' joined '+TNAME[t]);}
  e.lastSeen=performance.now();return e;}
/** position the shooter actually SEES: snapshot buffer at now-INTERP_MS (== what render draws). Buffer time is arrival-aligned
 *  (already includes one-way latency ≈ ping/2), so this is the standard "now - interp - ping/2" rewind. */
const _seen=new THREE.Vector3();
function seenPos(e:Ent){const s=e.buf?.sample(performance.now()-INTERP_MS);return s?_seen.set(s.x,s.y,s.z):e.pos;}
const send=(m:Msg)=>{if(isHost)conns.forEach(c=>c.open&&c.send(m));else hostConn?.open&&hostConn.send(m);};
const nameOf=(id:string)=>id===me.id?me.name:others.get(id)?.name||bots.find(b=>b.id===id)?.name||id;
/** killfeed row: plain note, or killer [gun] victim with team-coloured names. Rows fade out by CSS and are removed after 6 s. */
function feedRow(html:string,cls=''){const f=$('feed');const d=document.createElement('div');d.className='kf '+cls;d.innerHTML=html;f.appendChild(d);
  while(f.children.length>5)f.firstElementChild!.remove();setTimeout(()=>d.remove(),6100);}
const feed=(s:string)=>feedRow(s,'note');
const teamCls=(e?:Ent)=>e?(e.team==='A'?'a':'b'):'';
const nameTag=(e:Ent|undefined,fallback:string)=>'<b class="'+teamCls(e)+'">'+(e?e.name:fallback)+'</b>';
const tagOf=(e?:Ent,fallback='')=>nameTag(e,fallback);
/** one place for every kill: killfeed line (team-coloured names) + team score + match end. k/d counters stay with the caller */
function registerKill(killerId:string,victimId:string){
  if(!deaths.accept(victimId,performance.now()))return; // same death arriving via local path + relayed msg
  const k=entOf(killerId),v=entOf(victimId);
  // the gun is only known for our own kills (the net protocol carries none), so other rows show names only
  feedRow(nameTag(k,nameOf(killerId))+(killerId===me.id?'<span class="g">'+W().name+'</span>':'<span class="x">&rsaquo;</span>')+nameTag(v,nameOf(victimId)));
  if(k&&v&&k.team!==v.team&&!matchOver){teamScore[k.team]++;
    if(teamScore[k.team]>=SCORE_LIMIT){matchOver=7;feed('<b class="'+teamCls(k)+'">'+TNAME[k.team]+' wins</b> '+teamScore.A+' – '+teamScore.B);}}
}
let matchStart=performance.now();
function resetMatch(){matchStart=performance.now();teamScore.A=teamScore.B=0;for(const e of entsAll()){e.k=0;e.d=0;}matchOver=0;feed('New match — first to '+SCORE_LIMIT);}
function onMsg(m:any,from?:DataConnection){
  if(!validMsg(m))return;
  const now=performance.now();
  if(m.t==='ping'){const back=from??hostConn;back?.open&&back.send({t:'pong',id:me.id,ts:m.ts});return;} // point-to-point, never relayed
  if(m.t==='pong'){const key=isHost?m.id:'host';let t=pingOf.get(key);if(!t)pingOf.set(key,t=new PingTracker());t.sample(now-m.ts,now);return;}
  if(m.t==='hit'&&!validDmg(m.dmg))return;
  if(from&&(m.t==='hello'||m.t==='state'))connPlayer.set(from.peer,m.id);
  if(isHost&&from&&relayable(m))for(const id of relayTargets(true,from.peer,[...conns.keys()]))conns.get(id)?.send(m);
  if(m.t==='hello'&&m.id!==me.id)ensureOther(m.id,m.name,m.team);
  else if(m.t==='state'&&m.id!==me.id){if(!seqF.accept('s'+m.id,m.seq))return;
    const fresh=!others.has(m.id),e=ensureOther(m.id,m.name,m.team);
    e.buf!.push(m.ts===undefined?now:e.clk!.add(now,m.ts),m.p,m.yaw);if(fresh)e.pos.set(m.p[0],m.p[1],m.p[2]);
    e.yaw=fresh?m.yaw:e.yaw;e.hp=m.hp;e.k=m.k;e.d=m.d;e.ping=m.ping;if(m.team)e.team=m.team;}
  else if(m.t==='shoot'&&m.id!==me.id){if(!seqF.accept('f'+m.id,m.seq))return;const o=new THREE.Vector3(...m.o),d=new THREE.Vector3(...m.dir);
    if(m.fl)remoteFlame.set(m.id,{o,dir:d,t:0.2});else tracer(o,d,0xffcc88,60);others.get(m.id)?.body?.shot();}
  else if(m.t==='hit'){const s=entOf(m.from),bot=isHost?bots.find(b=>b.id===m.to):undefined;
    if(s&&s!==me&&(s.hp<=0||(bot?s.team===bot.team:s.team===me.team)))return; // no friendly fire, no dead shooters
    if(m.to===me.id)hurt(m.dmg,m.from);else if(bot&&s)damageBot(bot,m.dmg,s);} // host applies guest hits on host-simulated bots
  else if(m.t==='death'){registerKill(m.killer,m.victim);const e=entOf(m.victim);if(e&&e!==me)e.hp=0;}
  else if(m.t==='bye'&&m.id!==me.id)removeOther(m.id);
  else if(m.t==='bots'&&!isHost){if(!seqF.accept('bots',m.seq))return;const t=m.ts===undefined?now:botClk.add(now,m.ts);
    m.bots.forEach((sb:any)=>{const b=bots.find(x=>x.id===sb.id);if(b){b.buf??=new SnapBuffer();const first=!b.buf.s.length;b.buf.push(t,sb.p,sb.yaw);if(first){b.pos.set(sb.p[0],sb.p[1],sb.p[2]);b.yaw=sb.yaw;}b.hp=sb.hp;}});}
}
function lostPeer(c:DataConnection){conns.delete(c.peer);const id=connPlayer.get(c.peer);connPlayer.delete(c.peer);
  if(id){removeOther(id);send({t:'bye',id});}}
function startNet(host:boolean,code:string){
  isHost=host;me.name=(($('name')as HTMLInputElement).value||'PLAYER').toUpperCase();
  me.id=host?'host-'+me.name:'p-'+Math.random().toString(36).slice(2,8);me.team=teamOfId(me.id);me.pos.copy(spawnPos(me.team));
  $('status').textContent=host?'Creating room '+code+'…':'Joining '+code+'…';
  // optional self-hosted broker: ?peerhost=example.com&peerport=9000&peerpath=/&peersecure=1 (default: public PeerJS cloud)
  const ph=params.get('peerhost');
  peer=new Peer(host?roomPeerId(code):undefined as any,{debug:0,...(ph?{host:ph,port:Number(params.get('peerport')||9000),path:params.get('peerpath')||'/',secure:params.get('peersecure')==='1'}:{})});
  peer.on('open',()=>{if(host){netStatus='hosting '+code;begin();}
    else{hostConn=peer!.connect(roomPeerId(code),{reliable:true});
      hostConn.on('open',()=>{netStatus='joined '+code;send({t:'hello',id:me.id,name:me.name,team:me.team});sendPings();begin();});
      hostConn.on('data',d=>onMsg(d));hostConn.on('error',()=>$('status').textContent='Room not found — host first or solo.');
      hostConn.on('close',()=>{netStatus='host left';$('status').textContent='Host disconnected.';feed('Host disconnected');pingOf.clear();for(const id of[...others.keys()])removeOther(id);});}});
  peer.on('connection',c=>{conns.set(c.peer,c);c.on('data',d=>onMsg(d,c));c.on('close',()=>lostPeer(c));c.on('error',()=>lostPeer(c));});
  peer.on('error',(e:any)=>$('status').textContent='Network: '+e.type+(e.type==='unavailable-id'?' — code taken, join instead.':''));
}
// gameplay
let touchUI:TouchUI|null=null,touchSprint=false,crouch=false,eyeH=1.62;
let pitch=0,vy=0,ammo=WEAPONS[loadout0.primary].mag,reloading=0,ads=false,firing=false,fireT=0,recoil=0,bob=0;
const keys=new Set<string>();let joyVec={x:0,y:0};
const isTouch=matchMedia('(pointer:coarse)').matches;
/** loadout slots: primary, secondary, then the rest of the arsenal in master order (keys 1–9, 0) */
const loadout=loadout0;
const slotList=()=>[loadout.primary,loadout.secondary,...WEAPONS.map((_,i)=>i).filter(i=>i!==loadout.primary&&i!==loadout.secondary)];
let wantWi=-1;
/** gun GLBs stream on first use; returns once the model is cached */
const ensureGun=(i:number)=>gear.guns[WEAPONS[i].gear]?Promise.resolve():gear.loadGun(WEAPONS[i].gear).then(()=>{});
/** switch gun, keeping each weapon's own magazine; unloaded models show a LOADING state and equip when they arrive */
function selectWeapon(i:number){if(i<0||i>=WEAPONS.length)return;
  if(!gear.guns[WEAPONS[i].gear]){wantWi=i;$('weapon').textContent='LOADING '+WEAPONS[i].name+'…';ensureGun(i).then(()=>{if(wantWi===i){wantWi=-1;selectWeapon(i);}}).catch(()=>{$('weapon').textContent=W().name;});return;}
  if(i===wi){buildViewmodelIfEmpty();return;}
  ammoOf[wi]=ammo;wi=i;ammo=ammoOf[wi];reloading=0;viewmodel.rotation.x=0;buildViewmodel();touchUI?.setActive(i===loadout.primary?0:i===loadout.secondary?1:-1);}
function buildViewmodelIfEmpty(){if(!viewmodel.children.length)buildViewmodel();}
const arsenalUI=new ArsenalUI({onHover:i=>{void ensureGun(i);}});
mountLoadout($('loadout-host'),arsenalUI,loadout,l=>{saveLoadout(l);void ensureGun(l.secondary);if(mode==='menu')selectWeapon(l.primary);touchUI?.setSlots(WEAPONS[l.primary].name,WEAPONS[l.secondary].name);});
// Tab: scoreboard panel, two team columns (shared with the phone pause menu's MATCH tab)
const sb=$('sb');
const fmtT=(ms:number)=>{const t=Math.floor(ms/1000);return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');};
function sbHtml(){
  const col=(t:TeamId)=>{const rows=entsAll().filter(e=>e.team===t).sort((a,b)=>b.k-a.k||a.d-b.d);
    return '<div class="tm" style="--c:var(--team-'+(t==='A'?'a':'b')+')"><div class="th"><b>'+TNAME[t]+'</b><span>'+teamScore[t]+'</span></div><div class="ch"><span>PLAYER</span><span>K</span><span>D</span><span>PING</span></div>'
      +rows.map(e=>'<div class="r'+(e===me?' me':'')+(e.hp<=0?' dead':'')+'"><span>'+e.name+(e.bot?'<small>BOT</small>':'')+'</span><span>'+e.k+'</span><span>'+e.d+'</span><span>'+(peer||e===me?pingText(e):'—')+'</span></div>').join('')+'</div>';};
  return '<div class="sbp"><div class="hd"><span>'+(MAP==='industrial'?'Dockyard':'Larkspur')+' · Team deathmatch</span><span>First to '+SCORE_LIMIT+' · '+fmtT(performance.now()-matchStart)+'</span></div><div class="cols">'+col('A')+col('B')+'</div></div>';
}
addEventListener('keydown',e=>{keys.add(e.code);if(e.code==='Tab'){e.preventDefault();sb.style.display=mode==='play'?'block':'none';if(mode==='play')sb.innerHTML=sbHtml();}if(e.code==='KeyR')reload();
  if(e.code==='KeyQ'&&!e.repeat&&mode==='play'&&!arsenalUI.wheelOpen&&me.hp>0){firing=false;arsenalUI.openWheel(wi);}
  const slot=/^Digit[0-9]$/.test(e.code)?(+e.code.slice(-1)+9)%10:-1; // 1…9 → slots 0…8, 0 → slot 9
  if(slot>=0&&mode==='play')selectWeapon(slotList()[slot]);});
addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='Tab')sb.style.display='none';
  if(e.code==='KeyQ'&&arsenalUI.wheelOpen){const pick=arsenalUI.closeWheel();if(pick!==null)selectWeapon(pick);}});
// mouse wheel cycles the arsenal in wheel order (class-grouped)
addEventListener('wheel',e=>{if(mode!=='play'||!document.pointerLockElement||arsenalUI.wheelOpen)return;const k=WHEEL_ORDER.indexOf(wi),n=WHEEL_ORDER.length;selectWeapon(WHEEL_ORDER[(k+(e.deltaY>0?1:n-1))%n]);},{passive:true});
// requestPointerLock returns a promise that rejects without a user gesture / right after an exit — swallow it
function lockPointer(){try{const p=renderer.domElement.requestPointerLock() as unknown as Promise<void>|undefined;p?.catch?.(()=>{});}catch{}}
renderer.domElement.addEventListener('click',()=>{if(mode==='play'&&!isTouch)lockPointer();});
document.addEventListener('mousemove',e=>{if(document.pointerLockElement!==renderer.domElement)return;if(arsenalUI.wheelOpen){arsenalUI.moveWheel(e.movementX,e.movementY);return;}
  me.yaw-=e.movementX*0.0021*prefs.sens;pitch=THREE.MathUtils.clamp(pitch-e.movementY*0.0021*prefs.sens,-1.35,1.35);});
addEventListener('mousedown',e=>{if(mode==='play'&&document.pointerLockElement){if(e.button===0)firing=true;if(e.button===2)ads=true;}});
addEventListener('mouseup',e=>{if(e.button===0)firing=false;if(e.button===2)ads=false;});
addEventListener('contextmenu',e=>e.preventDefault());
function reload(){if(ammo<W().mag&&!reloading&&me.hp>0){reloading=W().reload;gunSfx.reload(W().cls,W().reload);}}
// v8: canyon ring, material FX, recon drones, dust/haze (phone tiers cap counts; LOD by distance)
const fx=new FX(scene,()=>0,isTouchDevice?{add:500,alpha:400}:{add:1400,alpha:1100});
const sunDirN=sunOff.clone().normalize();SUN_RIM.dir.value.copy(sunDirN);
const atmo=new Atmosphere(scene,sunDirN,sun.color);
const drones=new DroneFleet(scene,isTouchDevice?3:6,fx,()=>0);
if(MAP==='industrial'){
  applyWear(mats.container as THREE.MeshStandardMaterial,{mode:'box',key:'container',width:0.1,freq:9,edge:0.7,flat:0.08,bare:0x8a6a50,metal:1,dust:0.5,scuff:0.3,dustScale:6,streak:0.9,grime:0.8});
  // baked contact occlusion from every ground-standing collider, on every map material
  const cao=bakeContactAO(col.boxes,BX+6,BZ+6);
  for(const m of Object.values(mats))applyContactAO(m as THREE.Material,cao);
  // damp patches only where water plausibly collects: under the two yard hydrants and the hall's downpipes
  groundDetail(mats.ground,tex.crackRock,[[-36,8.9],[36,8.9],[12.8,8.8],[-12.8,-8.8]]);
  // sun shafts through the sun-side doors and the roof opening (the sun is east-south-east)
  const hxw=DIMS.whX/2,hzw=DIMS.whZ/2,dh=DIMS.door[1];
  atmo.shaft(new THREE.Vector3(hxw,dh/2,0),DIMS.door[0],dh,15,sunDirN,1.1);
  atmo.shaft(new THREE.Vector3(0,dh/2,hzw),DIMS.door[0],dh,15,sunDirN,1.1);
  atmo.shaft(new THREE.Vector3(0,DIMS.whH,0),6,6,20,sunDirN,0.8);
  gfx.onTier(t=>atmo.setCount([350,900,2000][t]));
  buildCanyon(scene,tex.crackRock,MAP_HX,MAP_HZ,isTouchDevice||gfx.tier===0,isTouchDevice?250:700).catch(e=>console.warn('canyon',e));
  drones.load(isTouchDevice||gfx.tier===0).catch(e=>console.warn('drones',e));
}else atmo.setCount(0);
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
function explode(p:THREE.Vector3,hurtSelf=true,big=false){
  if(big)gunSfx.boom(1);else beep(70,.5,'sawtooth',.3,-40);
  fx.explosion(p,big?1:0.7);
  const n=Math.round(90*gfx.particles),a=new Float32Array(n*3),v:THREE.Vector3[]=[];
  for(let i=0;i<n;i++){a.set([p.x,p.y,p.z],i*3);v.push(new THREE.Vector3().randomDirection().multiplyScalar(3+Math.random()*7));}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(a,3));
  const pts=new THREE.Points(g,new THREE.PointsMaterial({color:0xff7722,size:.22}));scene.add(pts);
  const t0=performance.now();const tick=()=>{const t=(performance.now()-t0)/700;if(t>1){scene.remove(pts);g.dispose();return;}
    const arr=g.attributes.position.array as Float32Array;v.forEach((vv,i)=>{arr[i*3]+=vv.x*.016;arr[i*3+1]+=(vv.y-=9*.016)*.016;arr[i*3+2]+=vv.z*.016;});
    g.attributes.position.needsUpdate=true;requestAnimationFrame(tick);};tick();
  if(hurtSelf&&me.pos.distanceTo(p)<6)hurt(28,'');
}
/** damage a destructible prop (crates/barrels); barrels chain-explode */
function hitDestructible(d:typeof destructibles[number],amount:number){
  d.hp-=amount;d.mesh.position.x+=(Math.random()-.5)*.05;
  if(d.hp<=0){scene.remove(d.mesh);if(d.box){d.box.maxY=0;d.box.minY=-10;}if(d.barrel)explode(d.pos);feed(me.name+' destroyed '+(d.barrel?'barrel':'crate'));
    setTimeout(()=>{d.hp=d.barrel?25:45;scene.add(d.mesh);if(d.box){d.box.maxY=d.barrel?.92:1.15;d.box.minY=0;}},12000);}}
const enemiesNow=()=>[...bots,...others.values()] // guests see host bots interpolated and may hit them via host.filter(e=>e.hp>0&&e.team!==me.team); // no friendly fire
function showHit(_dmg:number,head:boolean){beep(1250,.06,'sine',.09);const h=$('hitm');h.classList.remove('on');void h.offsetWidth;h.classList.toggle('head',head);h.classList.add('on');}
function applyDamage(e:Ent,dmg:number,head:boolean){if(e.bot&&(isHost||!peer))damageBot(e,dmg,me);else send({t:'hit',from:me.id,to:e.id,dmg,head});} // guest bot hits go to host, who owns bot hp
function shoot(){
  if(reloading)return;if(ammo<=0){reload();return;}
  const w=W();
  ammo--;fireT=w.rate;recoil=Math.min(1,recoil+w.recoil);if(!ads||w.jitter>0)me.yaw+=(Math.random()-.5)*w.jitter*(ads?0.4:1);
  gunShot(w.snd,1);flashLight.intensity=w.launcher?10:22;
  if(w.cycle)setTimeout(()=>w.cycle==='bolt'?gunSfx.bolt():gunSfx.pump(),Math.min(500,w.rate*500));
  if(w.launcher){fireGrenade();return;}
  const base=new THREE.Vector3();camera.getWorldDirection(base);
  const origin=camera.position.clone(),n=w.pellets??1,sp=w.spread*(ads?(w.pellets?0.6:0.25):1);
  const hits=new Map<Ent,{dmg:number;head:boolean}>(),targets=enemiesNow();
  for(let k=0;k<n;k++){
    const dir=base.clone();dir.x+=(Math.random()-.5)*sp*2;dir.y+=(Math.random()-.5)*sp*2;dir.normalize();
    const wallD=k<3?tracer(origin.clone().add(dir.clone().multiplyScalar(1.1)),dir):col.raycast(origin,dir,90);
    const tag=col.lastTag;
    if(k===0)send({t:'shoot',id:me.id,o:origin.toArray(),dir:dir.toArray(),seq:++fSeq,ts:performance.now()});
    let blocked=false;
    for(const d of destructibles){if(d.hp<=0)continue;const to=d.pos.clone().sub(origin),dist=to.length();
      if(dist<wallD+1&&to.normalize().dot(dir)>Math.cos(Math.atan2(0.85,dist))){hitDestructible(d,26*w.dmg);blocked=true;break;}}
    if(blocked)continue;
    const dh=drones.ready?drones.raycast(origin,dir,wallD):null;
    if(dh){drones.damage(dh.i,26*w.dmg,origin.clone().addScaledVector(dir,dh.t),dir);continue;}
    if(wallD<90&&k<4){const ip=origin.clone().addScaledVector(dir,wallD),up=tag==='ground';fx.impact(ip,up?new THREE.Vector3(0,1,0):dir.clone().negate(),surfaceOf(tag));}
    let best:{e:Ent;dist:number;head:boolean}|null=null;
    for(const e of targets){
      for(const[hy,head]of[[1.66,true],[1.15,false]]as const){
        const c=seenPos(e).clone();c.y+=hy;const to=c.sub(origin);const dist=to.length();
        if(dist>wallD+0.6)continue;
        const ang=Math.acos(THREE.MathUtils.clamp(to.normalize().dot(dir),-1,1));
        if(ang<Math.atan2(head?0.22:0.48,dist)&&(!best||dist<best.dist))best={e,dist,head};}}
    if(best){const dmg=Math.round(damageFor(best.head,best.dist)*w.dmg*falloff(w,best.dist)),h=hits.get(best.e);
      hits.set(best.e,{dmg:(h?.dmg??0)+dmg,head:(h?.head??false)||best.head});}
  }
  for(const[e,h]of hits){showHit(h.dmg,h.head);applyDamage(e,h.dmg,h.head);}
}
// grenade launcher: arcing 40 mm round, bursts on contact (wall / ground / enemy proximity) or after 3.5 s; splash falls off to 0 at 5.5 m
type Nade={m:THREE.Mesh;v:THREE.Vector3;life:number};
const nades:Nade[]=[];
const nadeGeo=new THREE.SphereGeometry(0.05,12,8),nadeMat=new THREE.MeshStandardMaterial({color:0x4a4a3a,roughness:0.5,metalness:0.7});
const NADE_R=5.5,NADE_MAX=95;
function fireGrenade(){
  const dir=new THREE.Vector3();camera.getWorldDirection(dir);
  const right=new THREE.Vector3().crossVectors(dir,camera.up).normalize();
  const m=new THREE.Mesh(nadeGeo,nadeMat);m.position.copy(camera.position).addScaledVector(dir,0.9).addScaledVector(right,0.12);m.position.y-=0.1;scene.add(m);
  nades.push({m,v:dir.clone().multiplyScalar(26).add(new THREE.Vector3(0,1.6,0)),life:3.5});
  send({t:'shoot',id:me.id,o:camera.position.toArray(),dir:dir.toArray(),seq:++fSeq,ts:performance.now()});
}
function nadeBurst(p:THREE.Vector3){
  explode(p,false,true);
  for(const e of enemiesNow()){const c=e.pos.clone();c.y+=1.0;const d=c.distanceTo(p);if(d>NADE_R)continue;
    if(d>1&&!col.los(p.clone().setY(p.y+0.3),c))continue; // walls shield splash
    const dmg=Math.round(NADE_MAX*(1-d/NADE_R));if(dmg<4)continue;showHit(dmg,false);applyDamage(e,dmg,false);}
  const dm=me.pos.distanceTo(p);if(dm<NADE_R*0.8)hurt(Math.round(NADE_MAX*0.35*(1-dm/(NADE_R*0.8))),'');
  for(const d of destructibles){if(d.hp<=0)continue;const dd=d.pos.distanceTo(p);if(dd<4)hitDestructible(d,70*(1-dd/4));}
}
function updateNades(dt:number){
  for(let i=nades.length-1;i>=0;i--){const n=nades[i];n.life-=dt;n.v.y-=12*dt;
    const step=n.v.length()*dt,dir=n.v.clone().normalize(),wd=col.raycast(n.m.position,dir,step+0.05);
    let burst=n.life<=0||wd<step||n.m.position.y+n.v.y*dt<0.06;
    if(!burst)for(const e of enemiesNow()){const c=e.pos.clone();c.y+=1.0;if(c.distanceTo(n.m.position)<1.0){burst=true;break;}}
    if(burst){const p=n.m.position.clone().addScaledVector(dir,Math.min(wd,step)).setY(Math.max(0.1,n.m.position.y));scene.remove(n.m);nades.splice(i,1);nadeBurst(p);}
    else n.m.position.addScaledVector(n.v,dt);}
}
/** `by` gets the kill; bots respawn on their own team's side after 2.5 s */
function damageBot(b:Ent,dmg:number,by:Ent){if(b.hp<=0)return;b.hp-=dmg;if(b.hp<=0){b.d++;by.k++;b.burn=0;registerKill(by.id,b.id);send({t:'death',victim:b.id,killer:by.id});
  setTimeout(()=>{b.hp=100;b.pos.copy(spawnPos(b.team));b.path=undefined;b.target=undefined;assignRoute(b);},2500);}}
function hurt(dmg:number,from:string){if(me.hp<=0||mode!=='play'||performance.now()<shieldUntil)return;me.hp-=dmg;beep(210,.16,'triangle',.14,-110);
  $('dmg').style.opacity='1';setTimeout(()=>$('dmg').style.opacity='0',200);
  if(me.hp<=0){me.d++;firing=false;const k=others.get(from)||bots.find(b=>b.id===from);if(k)k.k++;
    registerKill(from,me.id);send({t:'death',victim:me.id,killer:from});
    // respawn on our own side behind cover, 2 s of spawn protection, full loadout
    setTimeout(()=>{me.hp=100;me.pos.copy(spawnPos(me.team));vy=0;ammoOf.forEach((_,i)=>ammoOf[i]=WEAPONS[i].mag);ammo=ammoOf[wi];reloading=0;shieldUntil=performance.now()+2000;},2200);}}
// flamethrower: particles from the nozzle + a cone test against enemies; contact sets them burning (damage over time)
let flameSnd=0,flameNet=0;
function fireFlame(dt:number){
  if(reloading||me.hp<=0)return;if(ammo<=0){reload();return;}
  ammo=Math.max(0,ammo-dt*18);
  const dir=new THREE.Vector3();camera.getWorldDirection(dir);
  const right=new THREE.Vector3().crossVectors(dir,camera.up).normalize();
  const o=camera.position.clone().addScaledVector(dir,0.9).addScaledVector(right,0.14);o.y-=0.14;
  flame.emit(o,dir,dt);flashLight.intensity=14;
  flameSnd-=dt;if(flameSnd<=0){flameSnd=0.1;beep(90,.14,'sawtooth',.05,-20);}
  flameNet-=dt;if(flameNet<=0){flameNet=0.12;send({t:'shoot',id:me.id,o:o.toArray(),dir:dir.toArray(),fl:true,seq:++fSeq,ts:performance.now()});}
  const reach=Math.min(FLAME_RANGE,col.raycast(o,dir,FLAME_RANGE));
  for(const e of[...bots,...others.values()]){if(e.hp<=0||e.team===me.team)continue;
    const c=e.pos.clone();c.y+=1.1;const to=c.sub(o),dist=to.length();if(dist>reach+0.8)continue;
    if(Math.acos(THREE.MathUtils.clamp(to.normalize().dot(dir),-1,1))<FLAME_CONE+Math.atan2(0.45,dist)){e.burn=2.5;e.burner=me.id;}}
}
/** burning enemies take ~14 hp/s, applied in ≥4 hp ticks (network hits for remote players); embers rise off them */
function tickBurn(dt:number){
  for(const e of[...bots,...others.values()]){if(!e.burn||e.burn<=0)continue;
    e.burn-=dt;if(e.hp<=0){e.burn=0;continue;}
    if(e.body)flame.emit(e.pos.clone().setY(e.pos.y+0.9),new THREE.Vector3(0,1,0),dt*0.5,0.12,5);
    e.burnAcc=(e.burnAcc||0)+dt*14;
    if(e.burnAcc>=4){const dmg=Math.round(e.burnAcc);e.burnAcc=0;
      if(e.bot&&(isHost||!peer))damageBot(e,dmg,me);else send({t:'hit',from:me.id,to:e.id,dmg,head:false});}}
}
let qaFreeze=false;
function updateBots(dt:number){
  if((peer&&!isHost)||qaFreeze)return;
  for(const b of bots){if(b.hp<=0)continue;
    const eye=b.pos.clone();eye.y+=1.55;
    // target = nearest enemy-team entity, preferring ones in line of sight; re-evaluated 3×/s
    b.tgtT=(b.tgtT||0)-dt;
    if(b.tgtT<=0){b.tgtT=0.3+Math.random()*0.1;let best:Ent|undefined,bs=1e9,bseen=false;
      for(const e of entsAll()){if(e.team===b.team||e.hp<=0)continue;
        const d=b.pos.distanceTo(e.pos),ee=e.pos.clone();ee.y+=1.4;const vis=d<55&&col.los(eye,ee);
        if(d-(vis?1000:0)<bs){bs=d-(vis?1000:0);best=e;bseen=vis;}}
      b.target=best;b.seen=bseen;}
    const tgt=b.target;if(!tgt||tgt.hp<=0){b.target=undefined;continue;}
    const myEye=tgt.pos.clone();myEye.y+=1.4;
    const dist=b.pos.distanceTo(tgt.pos);const see=!!b.seen&&dist<55;
    b.repath=(b.repath||0)-dt;
    if(!see||dist>16){
      if(b.route&&(b.routeI??0)<b.route.length){
        const rp=b.route[b.routeI!],to=new THREE.Vector3(rp[0]-b.pos.x,0,rp[1]-b.pos.z),d=to.length();
        if(d<1.4){b.routeI!++;b.rbest=1e9;b.stuck=0;}
        else{b.yaw=Math.atan2(to.x,to.z);b.pos.add(to.normalize().multiplyScalar(dt*3.6));b.walk=(b.walk||0)+dt*9;
          if(d<b.rbest!-0.25){b.rbest=d;b.stuck=0;}else if((b.stuck=(b.stuck||0)+dt)>2.5)b.route=undefined;}
      }else{
      if(b.repath<=0||!b.path||(b.pathI??0)>=b.path.length){b.path=findPath(b.pos,tgt.pos);b.pathI=1;b.repath=4+Math.random()*3;}
      const wp=b.path[Math.min(b.pathI??1,b.path.length-1)];
      if(wp){const to=wp.clone().sub(b.pos);to.y=0;
        if(to.length()<1.6)b.pathI=(b.pathI??1)+1;
        else{b.yaw=Math.atan2(to.x,to.z);b.pos.add(to.normalize().multiplyScalar(dt*3.6));b.walk=(b.walk||0)+dt*9;}}
      }
    }else{
      b.yaw=Math.atan2(tgt.pos.x-b.pos.x,tgt.pos.z-b.pos.z);
      const side=new THREE.Vector3(Math.cos(b.yaw),0,-Math.sin(b.yaw));
      b.pos.add(side.multiplyScalar(Math.sin(performance.now()/900+b.pos.x)*dt*2.2));b.walk=(b.walk||0)+dt*7;
    }
    col.resolve(b.pos,0.42,1.8);b.pos.y=col.groundAt(b.pos,0.42);
    b.shootT=(b.shootT||2)-dt;
    if(see&&b.shootT<=0&&dist<42){b.shootT=1.15+Math.random()*1.5;
      const dir=myEye.clone().sub(eye).normalize();dir.x+=(Math.random()-.5)*.085;dir.y+=(Math.random()-.5)*.045;dir.normalize();
      tracer(eye,dir,b.team==='A'?0x9cc8ff:0xff8866,60);b.body?.shot();beep(135,.11,'sawtooth',Math.max(.015,.12-b.pos.distanceTo(me.pos)*.0025),-85);
      const wallD=col.raycast(eye,dir,60);
      if(wallD>=dist-1&&Math.random()<(dist<15?.4:.22)){const dmg=8+Math.random()*8;
        if(tgt===me)hurt(dmg,b.id);else if(tgt.bot)damageBot(tgt,Math.round(dmg),b);else send({t:'hit',from:b.id,to:tgt.id,dmg:Math.round(dmg),head:false});}}
  }
}
// HUD minimap: heading-up, player-centred 56 m window of the same layout data the map is built from (muted olive/charcoal)
const MM_SPAN=56;
/** map-colour → muted tone: keep the luminance, push it into the olive/charcoal range */
const mmTone=(hex:string)=>{const c=new THREE.Color(hex),l=c.r*0.3+c.g*0.55+c.b*0.15;const k=0.18+l*0.5;return 'rgb('+Math.round(70*k+30)+','+Math.round(76*k+32)+','+Math.round(56*k+26)+')';};
const mmCache=new Map<string,string>();
const tone=(h:string)=>{let t=mmCache.get(h);if(!t){t=mmTone(h);mmCache.set(h,t);}return t;};
function drawMap(){
  const c=$('map')as HTMLCanvasElement,x=c.getContext('2d')!,S=c.width;x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,S,S);
  x.fillStyle='rgba(18,21,18,.92)';x.fillRect(0,0,S,S);
  const k=S/MM_SPAN;
  x.save();x.translate(S/2,S/2);x.rotate(me.yaw);x.scale(k,k);x.translate(-me.pos.x,-me.pos.z);
  x.fillStyle='rgba(60,66,52,.55)';x.fillRect(-BX,-BZ,2*BX,2*BZ); // playable floor
  if(MAP==='industrial'){x.fillStyle='rgba(86,92,76,.45)';x.fillRect(-12,-8,24,16);} // warehouse floor under its walls
  for(const s of minimapShapes){x.fillStyle=tone(s.c);x.fillRect(s.x-s.sx/2,s.z-s.sz/2,Math.max(0.6,s.sx),Math.max(0.6,s.sz));}
  x.strokeStyle='rgba(205,189,146,.55)';x.lineWidth=1.2/k*2;x.strokeRect(-BX,-BZ,2*BX,2*BZ);
  for(const s of spawns){x.fillStyle=s[0]<0?'rgba(91,149,211,.28)':'rgba(217,87,63,.28)';x.fillRect(s[0]-1.2,s[1]-1.2,2.4,2.4);}
  // teammates always; enemies only while in your line of sight (no radar wallhack) — small red dots
  const meEye=me.pos.clone().setY(me.pos.y+1.5);
  for(const e of entsAll()){if(e===me||e.hp<=0)continue;if(e.team!==me.team&&!col.los(meEye,e.pos.clone().setY(e.pos.y+1.4)))continue;
    x.fillStyle=e.team==='A'?'#5b95d3':'#d9573f';x.beginPath();x.arc(e.pos.x,e.pos.z,1.35,0,7);x.fill();}
  x.restore();
  // you: white arrow, always pointing up
  x.fillStyle='#fff';x.strokeStyle='rgba(0,0,0,.6)';x.lineWidth=1;x.beginPath();x.moveTo(S/2,S/2-9);x.lineTo(S/2+6,S/2+7);x.lineTo(S/2,S/2+3);x.lineTo(S/2-6,S/2+7);x.closePath();x.fill();x.stroke();
  // compass tick N (world −z) rides the edge
  const a=me.yaw,nx=S/2+Math.sin(a)*(S/2-14),ny=S/2-Math.cos(a)*(S/2-14);
  x.fillStyle='#f26a1b';x.font='700 16px Bahnschrift,Arial Narrow,Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText('N',nx,ny);
}
function begin(){
  mode='play';matchStart=performance.now();$('menu').style.display='none';$('hud').style.display='block';
  if(isTouch)touchUI?.show(true);else lockPointer();
  feed(MAP==='industrial'?'Dockyard — daylight':'Larkspur Lane — suburb');
}
$('host').onclick=()=>startNet(true,($('room')as HTMLInputElement).value||'ARENA1');
$('join').onclick=()=>startNet(false,($('room')as HTMLInputElement).value||'ARENA1');
$('solo').onclick=()=>{me.name=(($('name')as HTMLInputElement).value||'PLAYER').toUpperCase();begin();};
/** segmented control: buttons are radios; returns a setter */
function segment(id:string,opts:[string,string][],value:string,onPick:(v:string)=>void){
  const el=$(id);el.innerHTML='';
  const set=(v:string)=>el.querySelectorAll('button').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.v===v)));
  for(const[v,label]of opts){const b=document.createElement('button');b.type='button';b.setAttribute('role','radio');b.dataset.v=v;b.textContent=label;b.onclick=()=>{set(v);onPick(v);};el.appendChild(b);}
  set(value);return set;}
segment('seg-map',[['industrial','Dockyard'],['suburb','Larkspur']],MAP,v=>{if(v!==MAP)location.search='?map='+v;});
// touch UI (phones only) + settings panel
touchUI=isTouch?new TouchUI({
  move:(x,y,sp)=>{joyVec={x,y:-y};touchSprint=sp&&y<-0.2;},
  look:(dx,dy)=>{if(mode!=='play')return;me.yaw-=dx*0.006*prefs.sens;pitch=THREE.MathUtils.clamp(pitch-dy*0.006*prefs.sens,-1.35,1.35);},
  fire:d=>{firing=d;},ads:on=>{ads=on;},adsOn:()=>ads,
  jump:()=>{if(me.pos.y<=col.groundAt(me.pos,.42)+0.02)vy=5.4;},
  crouch:()=>{crouch=!crouch;document.body.dataset.crouch=crouch?'1':'0';},
  reload:()=>reload(),cycle:()=>{firing=false;arsenalUI.openPicker(wi,selectWeapon,i=>void ensureGun(i));},swap:()=>selectWeapon(wi===loadout.primary?loadout.secondary:loadout.primary),
  pause:()=>toggleSettings(true),playing:()=>mode==='play'&&$('settings').style.display!=='flex'&&!arsenalUI.gridOpen}):null;
touchUI?.setSlots(WEAPONS[loadout.primary].name,WEAPONS[loadout.secondary].name);
const applyTouchStyle=()=>touchUI?.style(prefs.touchSize,prefs.touchOpacity);applyTouchStyle();
function setTab(t:string){document.querySelectorAll('#settings .tabs button').forEach(b=>b.setAttribute('aria-selected',String((b as HTMLElement).dataset.tab===t)));
  $('pane-match').hidden=t!=='match';$('pane-set').hidden=t!=='set';if(t==='match')$('pause-score').innerHTML=sbHtml();}
document.querySelectorAll('#settings .tabs button').forEach(b=>(b as HTMLElement).onclick=()=>setTab((b as HTMLElement).dataset.tab!));
function toggleSettings(on:boolean,tab=isTouch&&mode==='play'?'match':'set'){$('settings').style.display=on?'flex':'none';if(on)setTab(tab);if(on&&document.pointerLockElement)document.exitPointerLock();else if(!on&&mode==='play'&&!isTouch)lockPointer();}
function setQuality(v:QualityPref){prefs.quality=v;savePrefs();gfx.auto=v==='auto';const t=prefTier(v);if(t>=0)gfx.applyTier(t);}
const bindRange=(id:string,key:'sens'|'touchSize'|'touchOpacity',after?:()=>void)=>{const el=$(id)as HTMLInputElement;el.value=String(prefs[key]);el.oninput=()=>{prefs[key]=+el.value;savePrefs();after?.();};};
bindRange('s-sens','sens');bindRange('s-tsz','touchSize',applyTouchStyle);bindRange('s-top','touchOpacity',applyTouchStyle);
const sFps=$('s-fps')as HTMLInputElement;sFps.checked=prefs.fps;sFps.onchange=()=>{prefs.fps=sFps.checked;savePrefs();};
const qOpts:[string,string][]=[['auto','Auto'],['low','Low'],['med','Med'],['high','High']];
const qSet:((v:string)=>void)[]=[];
for(const id of['seg-q','seg-sq'])qSet.push(segment(id,qOpts,prefs.quality,v=>{setQuality(v as QualityPref);qSet.forEach(f=>f(v));}));
$('s-close').onclick=()=>toggleSettings(false);$('s-resume').onclick=()=>toggleSettings(false);$('open-settings').onclick=()=>toggleSettings(true);
if(isTouch)document.body.classList.add('touch');
const goFull=()=>{const d=document.documentElement as any;(d.requestFullscreen||d.webkitRequestFullscreen)?.call(d)?.then?.(()=>(screen.orientation as any)?.lock?.('landscape')?.catch?.(()=>{}))?.catch?.(()=>{});};
$('s-fs').onclick=goFull;$('menu-fs').onclick=goFull;
if(isTouch&&'serviceWorker' in navigator&&import.meta.env.PROD)navigator.serviceWorker.register(import.meta.env.BASE_URL+'sw.js?v='+__BUILD_ID__).catch(()=>{});
buildViewmodel();
$('load').textContent='Ready';$('loadr').textContent=triCount.toLocaleString()+' map tris';$('bar').classList.add('done');(($('bar').firstElementChild)as HTMLElement).style.transform='scaleX(1)';
declare const __BUILD_ID__:string;
// QA hooks
(window as any).__qa={start:()=>{me.name='QA';begin();},shoot,
  vmMats:()=>{const o:string[]=[];viewmodel.traverse(m=>{const x=m as THREE.Mesh;if(x.isMesh){const mt=x.material as THREE.MeshStandardMaterial;o.push(`${x.name}|${mt.type}|${mt.name}|${mt.color?.getHexString()}|edist:${!!x.geometry.attributes._edist}`);}});return o;},
  drone:(i:number)=>drones.pos(i)?.toArray(),dronePin:(i:number,p:[number,number,number]|null,yaw=0)=>drones.pin(i,p,yaw),droneAlive:()=>drones.alive,droneTris:()=>drones.tris,
  net:()=>({mode,isHost,netStatus,myPing:myPing()??null,me:{id:me.id,team:me.team,pos:me.pos.toArray(),hp:me.hp,k:me.k,d:me.d},others:[...others.values()].map(e=>({id:e.id,name:e.name,team:e.team,pos:e.pos.toArray(),hp:e.hp,ping:e.ping??null})),bots:bots.map(b=>({id:b.id,hp:b.hp,pos:b.pos.toArray()})),pingHud:document.getElementById('ping')?.textContent}),
  view:(x:number,z:number,yaw:number,p=0)=>{qaFreeze=true;me.pos.set(x,0,z);me.yaw=yaw;pitch=p;bots.forEach(b=>b.pos.set(0,-50,0));},
  live:()=>{qaFreeze=false;qaCamOv=null;},
  cam:(x:number,y:number,z:number,yaw:number,p=0,fov=60)=>{qaFreeze=true;qaCamOv=[x,y,z,yaw,p,fov];viewmodel.visible=false;me.pos.set(x,0,z);bots.forEach(b=>b.pos.set(0,-50,0));},
  /** top-down whole-map camera (screenshots) */
  top:(on=true)=>{qaTop=on;qaFreeze=on;viewmodel.visible=!on;},
  /** flood fill from every spawn at 1 m: free ground cells reachable vs. total, plus the ones that cannot be reached */
  reach:()=>{const R=0.45,seen=new Set<number>(),q:number[][]=[];const key=(x:number,z:number)=>(z+BZ)*200+(x+BX);
    for(const sp of spawns){q.push([Math.round(sp[0]),Math.round(sp[1])]);}
    while(q.length){const[x,z]=q.pop()!;if(x<-BX+1||x>BX-1||z<-BZ+1||z>BZ-1||seen.has(key(x,z)))continue;if(col.blocked(x,z,R))continue;seen.add(key(x,z));q.push([x+1,z],[x-1,z],[x,z+1],[x,z-1]);}
    let free=0;const lost:number[][]=[];for(let x=-BX+1;x<=BX-1;x++)for(let z=-BZ+1;z<=BZ-1;z++){if(!col.blocked(x,z,R)){free++;if(!seen.has(key(x,z)))lost.push([x,z]);}}
    return{free,reached:seen.size,unreachable:lost.length,sample:lost.slice(0,40)};},
  /** walk each authored route with the bots' own movement (resolve + groundAt) and report where it stalls */
  routes:()=>mapRoutes.map((r,i)=>{let topY=0;for(const team of ['A','B']){const p=new THREE.Vector3(team==='A'?r[0][0]:-r[0][0],0,r[0][1]);
    for(let w=1;w<r.length;w++){const tx=team==='A'?r[w][0]:-r[w][0],tz=r[w][1];let n=0;
      while(Math.hypot(tx-p.x,tz-p.z)>1.4&&n++<900){const to=new THREE.Vector3(tx-p.x,0,tz-p.z).normalize().multiplyScalar(0.12);p.add(to);col.resolve(p,0.42,1.8);p.y=col.groundAt(p,0.42);topY=Math.max(topY,p.y);}
      if(n>=900)return{route:i,team,stuckBefore:w,at:[+p.x.toFixed(1),+p.y.toFixed(1),+p.z.toFixed(1)],want:[tx,tz]};}}
    return{route:i,ok:true,topY:+topY.toFixed(2)};}),
  /** longest unobstructed straight sightline (eye height h) from free ground points, cast along ±x and ±z */
  sight:(h=1.6)=>{const best:any[]=[];const dirs=[[1,0],[-1,0],[0,1],[0,-1]];
    for(let x=-BX+1;x<=BX-1;x+=2)for(let z=-BZ+1;z<=BZ-1;z+=2){if(col.blocked(x,z,0.45))continue;
      for(const[dx,dz]of dirs){const d=Math.min(col.raycast(new THREE.Vector3(x,h,z),new THREE.Vector3(dx,0,dz),90),dx?BX-x*dx:BZ-z*dz);best.push([+Math.min(d,90).toFixed(1),x,z,dx,dz]);}}
    best.sort((p,q)=>q[0]-p[0]);const ov=best.filter(b=>b[0]>35);const by:Record<string,number>={};for(const o of ov){const k=(o[3]?'z='+o[2]:'x='+o[1]);by[k]=(by[k]||0)+1;}return{max:best[0],over35:ov.length,total:best.length,lines:by,top:best.slice(0,4)};},
  weapon:async(i:number)=>{wi=THREE.MathUtils.clamp(i,0,WEAPONS.length-1);await ensureGun(wi);ammo=ammoOf[wi]=W().mag;buildViewmodel();return W().name;},
  count:()=>WEAPONS.length,loaded:()=>Object.keys(gear.guns),wheel:(on:boolean)=>{on?arsenalUI.openWheel(wi):arsenalUI.closeWheel();},wheelHover:(dx:number,dy:number)=>arsenalUI.moveWheel(dx,dy),grid:(on:boolean)=>{on?arsenalUI.openPicker(wi,selectWeapon):arsenalUI.closeGrid();},loadoutUI:()=>arsenalUI.openLoadout(loadout,l=>saveLoadout(l)),pick:(i:number)=>selectWeapon(i),
  /** team-deathmatch snapshot for QA: scores, per-team rosters */
  tdm:()=>({score:{...teamScore},limit:SCORE_LIMIT,me:me.team,roster:entsAll().map(e=>[e.name,e.team,e.hp>0,e.k,e.d])}),
  kill:(i:number)=>{const b=bots[i];if(b)damageBot(b,999,me);},
  /** put bot i `d` m ahead of the camera (`side` m to the right), stepping closer until the spot is free and visible; it faces the camera */
  placeAhead:(i:number,d:number,side=0)=>{const b=bots[i];if(!b)return null;
    const f=new THREE.Vector3(-Math.sin(me.yaw),0,-Math.cos(me.yaw)),r=new THREE.Vector3(Math.cos(me.yaw),0,-Math.sin(me.yaw));
    const eye=me.pos.clone();eye.y+=1.62;
    for(let k=d;k>2;k-=0.5){const p=me.pos.clone().addScaledVector(f,k).addScaledVector(r,side);p.y=0;
      if(col.blocked(p.x,p.z,0.5))continue;const chest=p.clone();chest.y=1.3;if(!col.los(eye,chest))continue;
      b.pos.copy(p);b.yaw=Math.atan2(me.pos.x-p.x,me.pos.z-p.z);b.hp=100;return [+p.x.toFixed(2),+p.z.toFixed(2),+k.toFixed(1)];}
    return null;},
  /** gun model matrix in camera space per weapon: the `gm` input of blender/prep_arms.py */
  vm:()=>WEAPONS.filter(w=>gear.guns[w.gear]).map(w=>{const g=viewGun(gear.guns[w.gear]!,w.sightDrop);g.obj.position.set(...(w.pistol?PISTOL_HOLD:RIFLE_HOLD));g.obj.rotation.set(0.012,-0.02,0);g.obj.updateMatrixWorld(true);return [w.gear,g.gun.matrixWorld.elements.map(n=>+n.toFixed(5))];}),
  sun:()=>sunOff.toArray(),state:()=>({mode,hp:me.hp,ammo,weapon:W().name,gun:W().gear,bots:bots.length,map:MAP,tris:triCount,charTris:soldiers.tris,rig:soldiers.info,frameTris:renderer.info.render.triangles,pos:me.pos.toArray(),props:props.instances,propDraws:props.drawCalls,calls:renderer.info.render.calls,tier:gfx.tier,scale:gfx.scale,dpr:renderer.getPixelRatio(),shadow:sun.castShadow,post:gfx.usePost})};
if(params.get('qa')){me.name='QA';begin();if(MAP==='suburb'){me.pos.set(-42,0,2.6);me.yaw=-1.4;}else me.yaw=-Math.PI/2;pitch=-0.04;}
const _origin=new THREE.Vector3();
let qaTop=false;let qaCamOv:number[]|null=null;let last=performance.now(),netT=0,pingT=0,uiT=0,fpsAcc=0,fpsN=0,fps=60;
function loop(now:number){
  requestAnimationFrame(loop);
  // rAF timestamps can predate the performance.now() baseline: a negative dt would grow recoil/muzzle flash instead of decaying them
  const dt=Math.max(0,Math.min(0.05,(now-last)/1000));last=now;
  fpsAcc+=dt;fpsN++;if(fpsAcc>0.5){fps=Math.round(fpsN/fpsAcc);fpsAcc=0;fpsN=0;}
  gfx.adapt(dt,now/1000);
  if(mode==='menu'){const t=now/1000;camera.position.set(Math.cos(t*0.07)*34,13+Math.sin(t*0.11)*3,Math.sin(t*0.07)*30);
    camera.lookAt(0,2,0);viewmodel.visible=false;}
  else{
    viewmodel.visible=!qaTop&&!(ads&&W().scope);
    const sprint=keys.has('ShiftLeft')||keys.has('ShiftRight')||touchSprint;
    const crouching=crouch||keys.has('KeyC')||keys.has('ControlLeft');eyeH+=((crouching?1.12:1.62)-eyeH)*Math.min(1,dt*12);
    const alive=me.hp>0;
    const sp=(crouching?3.1:sprint?8.4:5.4)*(ads?0.55:1)*W().move;
    const f=alive?(keys.has('KeyW')?1:0)-(keys.has('KeyS')?1:0)+joyVec.y:0;
    const r=alive?(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0)+joyVec.x:0;
    const sin=Math.sin(me.yaw),cos=Math.cos(me.yaw);
    const mv=new THREE.Vector3(-sin*f+cos*r,0,-cos*f-sin*r);
    if(mv.lengthSq()>0){mv.normalize().multiplyScalar(sp*dt);me.pos.add(mv);bob+=dt*(sprint?11:8);}
    if(alive&&keys.has('Space')&&me.pos.y<=col.groundAt(me.pos,.42)+0.02)vy=5.4;
    vy-=14*dt;me.pos.y+=vy*dt;
    col.resolve(me.pos,0.42,crouching?1.3:1.8);
    const g=col.groundAt(me.pos,0.42);if(me.pos.y<g){me.pos.y=g;vy=0;}
    camera.position.set(me.pos.x,me.pos.y+eyeH+Math.sin(bob)*0.028,me.pos.z);
    camera.rotation.order='YXZ';camera.rotation.y=me.yaw;camera.rotation.x=pitch+recoil*0.035;
    camera.fov=THREE.MathUtils.lerp(camera.fov,ads?74/W().zoom:(sprint&&f>0?79:74),dt*10);camera.updateProjectionMatrix();
    recoil=Math.max(0,recoil-dt*W().rec);fireT-=dt;flashLight.intensity=Math.max(0,flashLight.intensity-dt*260);
    viewmodel.position.set(ads?-VM.x:Math.cos(bob*0.5)*0.004,ads?-(VM.y+VM.sight):Math.sin(bob)*0.004,(ads?0.07:0)+recoil*0.05*W().kick);
    if(reloading){reloading-=dt;viewmodel.rotation.x=Math.sin((1-reloading/W().reload)*Math.PI)*0.7;
      if(reloading<=0){ammo=W().mag;viewmodel.rotation.x=0;}}
    if(alive&&firing&&!arsenalUI.wheelOpen){if(W().flame)fireFlame(dt);else if(fireT<=0){shoot();if(W().mode!=='AUTO')firing=false;}}
    updateNades(dt);
    flame.update(dt);
    for(const[id,rf]of remoteFlame){rf.t-=dt;if(rf.t<=0)remoteFlame.delete(id);else flame.emit(rf.o,rf.dir,dt);}
    tickBurn(dt);
    if(matchOver>0){matchOver-=dt;if(matchOver<=0)resetMatch();}
    updateBots(dt);
    // death clip plays out (≈2 s) before the body hides until respawn
    if(peer){const rt=performance.now()-INTERP_MS;for(const e of[...others.values(),...(isHost?[]:bots)]){const sn=e.buf?.sample(rt);if(sn){e.pos.set(sn.x,sn.y,sn.z);e.yaw=sn.yaw;}}}
    for(const e of[...bots,...others.values()]){if(!e.body)continue;
      e.body.update(dt,e.pos,e.yaw,e.hp>0);e.body.root.visible=e.hp>0||e.body.deadFor<2.2;}
    netT-=dt;
    if(peer&&netT<=0){netT=STATE_DT;const ts=performance.now();send({t:'state',id:me.id,name:me.name,p:me.pos.toArray(),yaw:me.yaw,hp:me.hp,k:me.k,d:me.d,team:me.team,seq:++sSeq,ts,ping:isHost?0:myPing()});
      if(isHost)send({t:'bots',bots:bots.map(b=>({id:b.id,p:b.pos.toArray(),yaw:b.yaw,hp:b.hp})),seq:++bSeq,ts});}
    pingT-=dt*1000;if(pingT<=0){pingT=PING_MS;sendPings();}
    uiT-=dt;if(uiT<=0){uiT=0.5;const pe=$('ping'),pv=peer?(isHost?'HOST':myPing()):'SOLO',txt=typeof pv==='number'?pv+' ms':pv==null?'— ms':pv;
      if(pe.textContent!==txt)pe.textContent=txt;pe.className=typeof pv==='number'?(pv<60?'ok':pv<120?'mid':'bad'):'';
      if(peer&&mode==='play')for(const e of[...others.values()])if(performance.now()-(e.lastSeen||0)>8000)removeOther(e.id);}
    const hp=Math.max(0,Math.round(me.hp));$('hp-n').textContent=String(hp);$('vitals').classList.toggle('low',hp<30);
    const hb=$('hp-bar');if(!hb.firstChild)for(let i=0;i<10;i++)hb.appendChild(document.createElement('i'));
    hb.childNodes.forEach((n,i)=>(n as HTMLElement).classList.toggle('on',hp>i*10));
    $('kd').textContent='K '+me.k+' · D '+me.d;
    $('netline').textContent=(prefs.fps||params.has('debug')?fps+' fps · '+['low','med','high'][gfx.tier]+' · ×'+gfx.scale.toFixed(2)+' · ':'')+(peer?netStatus:''); // ping element already shows SOLO
    const am=$('ammo'),shown=reloading?'--':String(Math.ceil(ammo));
    if(am.dataset.v!==shown+'/'+W().mag){am.dataset.v=shown+'/'+W().mag;am.innerHTML='<b>'+shown+'</b><span>/ '+W().mag+(W().flame?' fuel':'')+'</span>';}
    am.classList.toggle('low',!reloading&&ammo<=W().mag*0.25);
    const rl=$('rld'),rt=reloading?'Reloading':(ammo<=W().mag*0.25&&me.hp>0?(isTouch?'Reload':'Reload  [R]'):'');
    if(rl.textContent!==rt){rl.textContent=rt;rl.classList.toggle('busy',!!reloading);}
    $('sc-a').textContent=String(teamScore.A);$('sc-b').textContent=String(teamScore.B);$('sc-t').textContent=fmtT(performance.now()-matchStart);$('sc-l').textContent='FIRST TO '+SCORE_LIMIT;
    const dn=me.hp<=0?'Down · respawning':'';if($('sc-note').textContent!==dn)$('sc-note').textContent=dn;
    if(sb.style.display==='block')sb.innerHTML=sbHtml();
    drawMap();
  }
  for(let i=tracers.length-1;i>=0;i--){tracers[i].life-=dt;(tracers[i].l.material as THREE.Material).opacity=Math.max(0,tracers[i].life*12);
    if(tracers[i].life<=0){scene.remove(tracers[i].l);tracers.splice(i,1);}}
  props.update(camera.position);fx.update(dt);drones.update(dt,camera.position);atmo.update(dt,camera.position);
  const fc=mode==='menu'?_origin:me.pos;sun.position.copy(fc).add(sunOff);sun.target.position.copy(fc);
  if(qaCamOv){camera.position.set(qaCamOv[0],qaCamOv[1],qaCamOv[2]);camera.rotation.set(qaCamOv[4],qaCamOv[3],0,'YXZ');camera.fov=qaCamOv[5]||60;camera.updateProjectionMatrix();}
  if(qaTop){camera.position.set(0,64,0.01);camera.rotation.set(-Math.PI/2,0,0);camera.fov=74;camera.updateProjectionMatrix();}
  gfx.render();
}
requestAnimationFrame(loop);
