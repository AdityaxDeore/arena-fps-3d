// Pure multiplayer protocol (unit-testable). Transport = PeerJS/WebRTC.
/** Netcode parameters (see README "Netcode"). */
export const STATE_HZ = 20, STATE_DT = 1 / STATE_HZ;
export const INTERP_MS = 100, EXTRAP_MS = 150, HIST_MS = 500, PING_MS = 1000, PING_STALE_MS = 4000;
export const MAX_HIT_DMG = 120, TELEPORT_M = 8, DEATH_DEDUPE_MS = 1500;
export type Msg =
  | { t: 'hello'; id: string; name: string; team?: 'A' | 'B' }
  | { t: 'state'; id: string; name: string; p: number[]; yaw: number; hp: number; k: number; d: number; team?: 'A' | 'B'; seq?: number; ts?: number; ping?: number }
  | { t: 'shoot'; id: string; o: number[]; dir: number[]; fl?: boolean; seq?: number; ts?: number }
  | { t: 'hit'; from: string; to: string; dmg: number; head: boolean }
  | { t: 'death'; victim: string; killer: string }
  | { t: 'bots'; bots: { id: string; p: number[]; yaw: number; hp: number }[]; seq?: number; ts?: number }
  | { t: 'ping'; id: string; ts: number }
  | { t: 'pong'; id: string; ts: number }
  | { t: 'bye'; id: string };
export const roomPeerId = (code: string) =>
  'arena-fps-3d-' + code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
const f3 = (a: any) => Array.isArray(a) && a.length === 3 && a.every((x) => Number.isFinite(x));
export const validMsg = (m: any): m is Msg => {
  if (!m || typeof m.t !== 'string') return false;
  switch (m.t) {
    case 'state': return f3(m.p) && Number.isFinite(m.yaw) && typeof m.id === 'string';
    case 'bots': return Array.isArray(m.bots) && m.bots.every((b: any) => f3(b.p) && Number.isFinite(b.yaw));
    case 'shoot': return f3(m.o) && f3(m.dir);
    case 'ping': case 'pong': return Number.isFinite(m.ts);
    case 'hello': case 'hit': case 'death': case 'bye': return true;
  }
  return false;
};
/** ping/pong are point-to-point: the host answers/consumes them and never forwards them. */
export const relayable = (m: Msg) => m.t !== 'ping' && m.t !== 'pong';
// Host relays a guest message to all other guests; guests send only to host.
export function relayTargets(isHost: boolean, senderId: string, peerIds: string[]): string[] {
  if (!isHost) return [];
  return peerIds.filter((id) => id !== senderId);
}
// Simulated two-peer sync used by tests: apply state msg to a roster.
export function applyState(roster: Map<string, any>, m: Msg) {
  if (m.t === 'state') roster.set(m.id, { name: m.name, p: m.p, yaw: m.yaw, hp: m.hp, k: m.k, d: m.d });
  if (m.t === 'death') { const r = roster.get(m.victim); if (r) r.hp = 0; }
  return roster;
}
export const damageFor = (head: boolean, dist: number) =>
  Math.round((head ? 68 : 26) * (dist > 35 ? 0.65 : dist > 20 ? 0.85 : 1));

/** hit msgs: weapon-plausible damage only (max single hit incl. headshot/grenade is < 120). */
export const validDmg = (d: any) => Number.isFinite(d) && d > 0 && d <= MAX_HIT_DMG;

/** Measured RTT: sender stamps performance.now(), receiver echoes it, RTT = now - ts. EMA alpha .25; jitter = EMA of |rtt - previous raw rtt|. */
export class PingTracker {
  rtt = 0; jitter = 0; n = 0; last = 0; private prev = 0;
  sample(rtt: number, now: number) {
    if (!(rtt >= 0) || rtt > 10000) return;
    if (this.n === 0) { this.rtt = rtt; this.jitter = 0; }
    else { this.rtt += 0.25 * (rtt - this.rtt); this.jitter += 0.25 * (Math.abs(rtt - this.prev) - this.jitter); }
    this.prev = rtt; this.n++; this.last = now;
  }
  fresh(now: number) { return this.n > 0 && now - this.last < PING_STALE_MS; }
}

/** Drops stale/out-of-order/duplicate messages per key (seq must strictly increase). Messages without seq pass. */
export class SeqFilter {
  private m = new Map<string, number>();
  accept(key: string, seq?: number) {
    if (typeof seq !== 'number') return true;
    const l = this.m.get(key);
    if (l !== undefined && seq <= l) return false;
    this.m.set(key, seq); return true;
  }
  clear(key: string) { this.m.delete(key); }
}

/** Death can arrive twice (local kill path + relayed msg): count a victim once per DEATH_DEDUPE_MS (< respawn time). */
export class DeathDedupe {
  private m = new Map<string, number>();
  accept(victim: string, now: number) {
    const l = this.m.get(victim);
    if (l !== undefined && now - l < DEATH_DEDUPE_MS) return false;
    this.m.set(victim, now); return true;
  }
}

/** Sender clocks differ from ours: offset = min(recv - ts) over the last 64 msgs (≈ clock skew + fastest one-way latency).
 *  Snapshot local time = ts + offset, so network jitter does not leak into interpolation timing. */
export class ClockSync {
  private d: number[] = [];
  offset = 0;
  add(recv: number, ts: number) {
    this.d.push(recv - ts); if (this.d.length > 64) this.d.shift();
    this.offset = Math.min(...this.d);
    return ts + this.offset;
  }
}

export const lerpYaw = (a: number, b: number, k: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

export type Snap = { t: number; x: number; y: number; z: number; yaw: number };
/** Snapshot history per remote entity (last HIST_MS). sample(t): lerp between bracketing snaps; past the newest, extrapolate
 *  with last velocity for at most EXTRAP_MS, then hold. Teleports (respawn) > TELEPORT_M reset the buffer instead of sliding. */
export class SnapBuffer {
  s: Snap[] = [];
  push(t: number, p: number[], yaw: number) {
    const l = this.s[this.s.length - 1];
    if (l && t <= l.t) return false;
    if (l && Math.hypot(p[0] - l.x, p[1] - l.y, p[2] - l.z) > TELEPORT_M) this.s.length = 0;
    this.s.push({ t, x: p[0], y: p[1], z: p[2], yaw });
    while (this.s.length > 2 && this.s[0].t < t - HIST_MS) this.s.shift();
    return true;
  }
  sample(t: number): Snap | null {
    const s = this.s, n = s.length;
    if (!n) return null;
    if (t <= s[0].t) return s[0];
    const l = s[n - 1];
    if (t >= l.t) {
      if (n < 2) return l;
      const p = s[n - 2], dt = l.t - p.t, e = Math.min(t - l.t, EXTRAP_MS);
      const k = dt > 0 ? e / dt : 0;
      return { t, x: l.x + (l.x - p.x) * k, y: l.y + (l.y - p.y) * k, z: l.z + (l.z - p.z) * k, yaw: l.yaw };
    }
    for (let i = n - 2; i >= 0; i--) if (s[i].t <= t) {
      const a = s[i], b = s[i + 1], k = (t - a.t) / (b.t - a.t);
      return { t, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, yaw: lerpYaw(a.yaw, b.yaw, k) };
    }
    return s[0];
  }
}
