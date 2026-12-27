// Which pipe broke? For every pipe it asks the network model: if the break were here and lost this much water, what would each gauge read?
import { flows, PUMP } from '../hydraulics.js';
const heavy = (x, s) => -2 * Math.log(1 + (x / s) ** 2 / 3); // one lying gauge must not decide
export const S = { head: 2.1, main: .07, floor: 9 }; // how far the drawing and the real network usually disagree, set on accidents 1001–1200
export class Locator {
  constructor(town, history) { this.town = town; this.usual = history; this.net = town.net; this.pipes = town.net.pipes.map((p, i) => i).filter(i => !town.net.pipes[i].tie); this.seen = new Map(); this.looked = new Map(); this.steam = []; this.found = null; this.size = {}; this.p = {}; this.update(); }
  /** One set of readings. Later readings with the same valves replace earlier ones. */
  read(o) {
    if (!o.plant) return this; const key = [...o.shut].sort().join(), L = {}; this.leaking = o.topUp > 5;
    for (const i of this.pipes) {
      if (!this.leaking) { const f = flows(this.net, o.shut, [{ pipe: i, size: 25 }]); L[i] = f.leak > 5 ? -30 : 0; continue; }
      let size = this.size[i] || o.topUp / 7, f; for (let k = 0; k < 4; k++) { f = flows(this.net, o.shut, [{ pipe: i, size }]); if (f.leak < 1) break; const r = o.topUp / f.leak; if (Math.abs(r - 1) < .01) break; size *= Math.min(6, r ** (r > 1 ? 1.5 : 1.1)); size = Math.min(size, 400); }
      if (f.leak < 1) { L[i] = -30; continue; } this.size[i] = size; let l = heavy((f.leak - o.topUp) / o.topUp, .05); for (const n in o.heads) l += f.on[n] ? heavy((o.heads[n] - (this.usual?.heads[n] ?? this.town.normal.H[n])) - (f.H[n] - this.town.normal.H[n]), S.head) : heavy(o.heads[n], .8); const m = this.net.pipes.map((p, k) => k).filter(k => this.net.pipes[k].a === 0); m.forEach((k, j) => { const was = this.town.normal.Q[k]; l += heavy(((o.mains[j] - (this.usual?.mains[j] ?? was)) - (f.Q[k] - was)) / Math.max(40, o.topUp), S.main); }); L[i] = l;
    } this.seen.set(key, { v: L, top: Math.max(...this.pipes.map(i => L[i])) }); return this.update();
  }
  hear(m) { if (m.kind === 'steam' && m.node) { this.steam.push(m.node); this.update(); } return this; }
  look(pipe, found) { if (found) this.found = pipe; else this.looked.set(pipe, (this.looked.get(pipe) || 0) + 1); return this.update(); }
  update() {
    const l = {}; let top = -1e9; for (const i of this.pipes) { const p = this.net.pipes[i]; l[i] = Math.log(p.len * (p.main ? 1.4 : 1)) + (this.looked.get(i) || 0) * Math.log(.07); { // several readings share the same wrong drawing and the same lying gauge, so they count for less than separate proofs; and gauges alone never rule a pipe out
      let soft = 0, k = 0; for (const o of this.seen.values()) if (o.v[i] <= -30) l[i] -= 30; else { soft += Math.max(o.v[i] - o.top, -S.floor * 3); k++; } if (k) l[i] += Math.max(soft / Math.sqrt(k), -S.floor); } for (const n of this.steam.slice(0, 4)) l[i] += Math.log(.02 + (p.b === n ? .8 : 0) + (p.a === n ? .2 : 0)); if (this.found !== null) l[i] = i === this.found ? 0 : -1e3; top = Math.max(top, l[i]); }
    let s = 0; for (const i of this.pipes) s += this.p[i] = Math.exp(l[i] - top); for (const i of this.pipes) this.p[i] /= s; this.rank = [...this.pipes].sort((a, b) => this.p[b] - this.p[a]); return this;
  }
  get best() { return this.rank[0]; }
  guess(i) { return { pipe: i, size: this.size[i] || 25 }; }
}
