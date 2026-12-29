// Tests the REAL protocol code in src/net.ts (Node 22+ strips types natively).
import assert from 'node:assert';
import { PingTracker, SeqFilter, SnapBuffer, ClockSync, DeathDedupe, lerpYaw, relayable, relayTargets, validMsg, validDmg, INTERP_MS, EXTRAP_MS, HIST_MS } from '../src/net.ts';
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

// ping/pong RTT math: pong echoes the sender's own ts, RTT = now - ts
{ const t = new PingTracker(); const ts = 1000; t.sample(1042 - ts, 1042); near(t.rtt, 42); near(t.jitter, 0);
  t.sample(80, 2100); near(t.rtt, 42 + 0.25 * (80 - 42)); near(t.jitter, 0.25 * 38); // EMA a=.25; jitter = EMA|r - prevRaw|
  t.sample(80, 3100); near(t.jitter, 0.75 * (0.25 * 38));
  assert.ok(t.fresh(3500)); assert.ok(!t.fresh(3100 + 4001));
  const bad = new PingTracker(); bad.sample(-5, 0); bad.sample(99999, 0); assert.equal(bad.n, 0); }

// seq: stale / duplicate / out-of-order dropped per key; no-seq passes
{ const f = new SeqFilter(); assert.ok(f.accept('a', 1)); assert.ok(f.accept('a', 3)); assert.ok(!f.accept('a', 3)); assert.ok(!f.accept('a', 2));
  assert.ok(f.accept('b', 1)); assert.ok(f.accept('a')); f.clear('a'); assert.ok(f.accept('a', 1)); }

// clock sync: offset = min(recv - ts); a late packet maps to ts + offset, so jitter does not move snapshot time
{ const c = new ClockSync(); near(c.add(1030, 1000), 1030); near(c.add(1100, 1050), 1080); near(c.offset, 30); }

// interpolation: midpoint, shortest-arc yaw, extrapolation cap, hold, stale drop, teleport reset
{ const b = new SnapBuffer(); b.push(1000, [0, 0, 0], 0); b.push(1050, [4, 0, 0], 1); // 4 m per 50 ms (steps > TELEPORT_M reset the buffer)
  let s = b.sample(1025); near(s.x, 2); near(s.yaw, 0.5);
  s = b.sample(1100); near(s.x, 8); // 50 ms past newest
  s = b.sample(1050 + EXTRAP_MS); near(s.x, 4 + 4 * (EXTRAP_MS / 50));
  s = b.sample(1050 + 5000); near(s.x, 4 + 4 * (EXTRAP_MS / 50)); // hold after cap
  assert.ok(!b.push(1050, [99, 0, 0], 0)); assert.ok(!b.push(900, [99, 0, 0], 0));
  const w = lerpYaw(3.0, -3.0, 0.5); assert.ok(Math.abs(Math.abs(w) - Math.PI) < 0.01, 'wraps through ±π, not through 0');
  near(lerpYaw(0.1, 0.3, 0.5), 0.2);
  const t = new SnapBuffer(); t.push(0, [0, 0, 0], 0); t.push(50, [30, 0, 0], 0); assert.equal(t.s.length, 1); }

// rewind lookup: history ~HIST_MS; sample(now - INTERP_MS) returns where the target WAS; far past clamps to buffer
{ const b = new SnapBuffer(); for (let i = 0; i <= 20; i++) b.push(i * 50, [i * 0.5, 0, 0], 0);
  assert.ok(b.s[0].t >= 1000 - HIST_MS - 50, 'history pruned'); assert.ok(b.s.length <= 12);
  near(b.sample(1000 - INTERP_MS).x, 9); // t=900 -> i=18 -> x=9
  assert.ok(b.sample(1000 - INTERP_MS).x < b.sample(1000).x); assert.equal(b.sample(-5000).t, b.s[0].t); }

// death dedupe: local kill path + relayed msg count once; next life counts again
{ const d = new DeathDedupe(); assert.ok(d.accept('v', 100)); assert.ok(!d.accept('v', 600)); assert.ok(d.accept('w', 600)); assert.ok(d.accept('v', 2400)); }

// relay: ping/pong never relayed; others are, never back to the sender
assert.ok(!relayable({ t: 'ping', id: 'g1', ts: 1 })); assert.ok(!relayable({ t: 'pong', id: 'g1', ts: 1 }));
assert.ok(relayable({ t: 'death', victim: 'a', killer: 'b' }));
assert.deepEqual(relayTargets(true, 'g1', ['g1', 'g2', 'g3']), ['g2', 'g3']); assert.deepEqual(relayTargets(false, 'g1', ['g2']), []);

// validation
assert.ok(validDmg(1) && validDmg(120) && !validDmg(0) && !validDmg(121) && !validDmg(NaN) && !validDmg(-4));
assert.ok(validMsg({ t: 'ping', id: 'x', ts: 5 })); assert.ok(!validMsg({ t: 'state', id: 'x', p: [NaN, 0, 0], yaw: 0 }));
assert.ok(!validMsg({ t: 'state', id: 'x', p: [0, 0], yaw: 0 })); assert.ok(!validMsg({ t: 'nope' }));
console.log('net-test2 PASS: ping/EMA/jitter, seq drop, clock sync, interpolation, extrapolation cap, rewind, death dedupe, relay, validation');
