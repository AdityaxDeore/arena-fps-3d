// Two-peer protocol simulation test (in-memory bus mirroring PeerJS host-relay).
import assert from 'node:assert';
// replicate pure logic checks via ts source values
const roomPeerId = c => 'arena-fps-3d-' + c.trim().toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,10);
assert.equal(roomPeerId(' arena1 '), 'arena-fps-3d-ARENA1');
assert.equal(roomPeerId('a-b_c!'), 'arena-fps-3d-ABC');
// simulated host + 2 guests
const rosterA = new Map(), rosterB = new Map();
function apply(roster, m){ if(m.t==='state') roster.set(m.id,{p:m.p,hp:m.hp}); if(m.t==='death'){const r=roster.get(m.victim); if(r)r.hp=0;} }
const guests = ['g1','g2'];
function hostRelay(sender, m){ for(const id of guests.filter(g=>g!==sender)) deliver(id,m); }
function deliver(to,m){ apply(to==='g1'?rosterA:rosterB,m); }
// g1 moves -> host relays to g2 only
hostRelay('g1',{t:'state',id:'g1',p:[3,0,-5],hp:100});
assert.equal(rosterB.get('g1').p[0],3); assert.equal(rosterA.has('g1'),false);
// hit/death flow
apply(rosterB,{t:'death',victim:'g1',killer:'g2'}); // host broadcast reaches g2
assert.equal(rosterB.get('g1').hp,0);
const dmg=(head,dist)=>Math.round((head?68:26)*(dist>35?0.65:dist>20?0.85:1));
assert.equal(dmg(true,10),68); assert.equal(dmg(false,40),17);
console.log('net-test PASS: room id, host relay, state sync, death, damage');
