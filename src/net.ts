// Pure multiplayer protocol (unit-testable). Transport = PeerJS/WebRTC.
export type Msg =
  | { t: 'hello'; id: string; name: string }
  | { t: 'state'; id: string; name: string; p: number[]; yaw: number; hp: number; k: number; d: number; team?: 'A' | 'B' }
  | { t: 'shoot'; id: string; o: number[]; dir: number[]; fl?: boolean }
  | { t: 'hit'; from: string; to: string; dmg: number; head: boolean }
  | { t: 'death'; victim: string; killer: string }
  | { t: 'bots'; bots: { id: string; p: number[]; yaw: number; hp: number }[] };
export const roomPeerId = (code: string) =>
  'arena-fps-3d-' + code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
export const validMsg = (m: any): m is Msg =>
  !!m && typeof m.t === 'string' && ['hello', 'state', 'shoot', 'hit', 'death', 'bots'].includes(m.t);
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
