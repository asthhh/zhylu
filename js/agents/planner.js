// Which valves? Every option is played forward on the network model and scored by how many people get cold and for how long.
import { flows, PUMP } from '../hydraulics.js'; import { cutAround } from '../town.js'; import { travel, repairHours, WARM, COLD, MAKEUP } from '../world.js';
export const K = { deg: .25, off: .03 };
export const WEIGHT = { homes: 1, hospital: 5, kindergarten: 2, school: 1, plant: 0 };
export function timetable(net, crews, valves, now) { // greedy: each valve goes to the crew that can turn it soonest
  const c = crews.map(x => ({ ...x, free: Math.max(x.free, now) })), out = [], left = [...valves];
  while (left.length) { let best = null; for (const v of left) { const [i, e] = v.split(':'), n = net.pipes[i][e]; if (net.pipes[i].motor) { best = { v, crew: 0, done: now + 2, n }; break; } for (const x of c) { const done = x.free + travel(net, x.at, n) + 12; if (!best || done < best.done) best = { v, crew: x.id, done, n }; } } left.splice(left.indexOf(best.v), 1); if (best.crew) { const x = c.find(x => x.id === best.crew); x.free = best.done; x.at = best.n; } out.push({ valve: best.v, crew: best.crew, done: best.done }); } return out;
}
/** People-hours below 16 °C, hospital counted five times, plus a little for every hour without heat. */
export function chill(net, temp, share, out, hours) { let cost = 0; const T = Float64Array.from(temp), dt = .5; for (let t = 0; t < hours; t += dt) { const h = Math.min(dt, hours - t); net.nodes.forEach((n, i) => { if (!i || !n.people) return; const eq = out + share[i] * (WARM - out); T[i] += (eq - T[i]) * (1 - Math.exp(-h / n.tau)); const w = n.people * WEIGHT[n.kind] * h; if (T[i] < COLD) cost += w * (1 + (COLD - T[i]) * K.deg); cost += w * K.off * (1 - share[i]); }); } return { cost, T }; }
export class Planner {
  constructor(town) { this.town = town; this.net = town.net; this.memo = new Map(); }
  flow(shut, g, pump = PUMP) { const k = [...shut].sort().join() + '|' + (g ? g.pipe + '/' + g.size.toFixed(1) : '') + pump; if (!this.memo.has(k)) this.memo.set(k, flows(this.net, shut, g ? [g] : [], pump)); return this.memo.get(k); }
  /** Play one option forward for one guess about the break. */
  forecast(s, close, open, g, wait = 0) {
    const jobs = timetable(this.net, s.crews, close, s.t), t1 = Math.max(s.t, ...jobs.map(j => j.done)) + wait, h1 = (t1 - s.t) / 60, before = this.flow(s.shut, g), after = new Set(s.shut); close.forEach(v => after.add(v)); open.forEach(v => after.delete(v));
    let f = this.flow(after, g), cost = 0, T = s.temp; const drain = before.leak - MAKEUP, dry = drain > 0 ? s.tank / drain : 99, stop = dry < h1; const a = chill(this.net, T, before.share, s.out, Math.min(h1, dry)); cost += a.cost; T = a.T; if (stop) { const b = chill(this.net, T, this.net.nodes.map(() => 0), s.out, h1 - dry + 1.5); cost += b.cost; T = b.T; }
    const missed = f.leak > 1; if (missed) { const b = chill(this.net, T, f.share, s.out, 1.6); cost += b.cost + 1500; T = b.T; f = { share: f.share.map((x, i) => Math.min(x, f.H[i] > 30 ? 1 : .3)) }; }
    if (open.length && close.length + open.length && !missed) { const mid = new Set(s.shut); close.forEach(v => mid.add(v)); const m = this.flow(mid, g), oj = timetable(this.net, s.crews.map(x => ({ ...x, free: Math.max(x.free, t1) })), open, t1), wait = oj.reduce((a, j) => a + j.done - t1, 0) / oj.length / 60, b = chill(this.net, T, m.share, s.out, wait); cost += b.cost; T = b.T; }
    const c = chill(this.net, T, f.share, s.out, repairHours(this.net.pipes[g.pipe].d) + .5); return { cost: cost + c.cost, missed, end: c.T, share: f.share, t1, jobs };
  }
  likely(loc, much = .95, max = 5) { const out = []; let s = 0; for (const i of loc.rank) { if (out.length >= max || s >= much || loc.p[i] < .02) break; out.push(i); s += loc.p[i]; } return out.length ? out : [loc.best]; }
  isolate(s, loc) {
    const can = this.likely(loc), opts = [], seen = new Set(); let set = new Set(), broad = false;
    for (let k = 0; k < can.length; k++) { const c = cutAround(this.net, can[k], s.shut, s.stuck); if (!c.close) { broad = true; continue; } set = new Set([...set, ...c.close]); const close = trim(this.net, s.shut, set, can.slice(0, k + 1)), key = [...close].sort().join(); if (seen.has(key) || !close.length) continue; seen.add(key); opts.push(this.score(s, loc, can, { kind: 'isolate', close, open: [], covers: can.slice(0, k + 1) })); }
    for (const k of can.slice(1)) { const c = cutAround(this.net, k, s.shut, s.stuck); if (c.close?.size) { const close = [...c.close], key = close.sort().join(); if (!seen.has(key)) { seen.add(key); opts.push(this.score(s, loc, can, { kind: 'isolate', close, open: [], covers: [k] })); } } }
    if (can.length > 1 && loc.p[can[0]] < .9) { const t = Math.min(...s.crews.map(c => Math.max(c.free, s.t) + travel(this.net, c.at, this.net.pipes[can[0]].b))) + 8 - s.t; let cost = 0, w = 0; can.forEach((g, k) => { const c = cutAround(this.net, g, s.shut, s.stuck); if (!c.close) return; cost += loc.p[g] * this.forecast(s, [...c.close], [], loc.guess(g), t * (1 + k * .8)).cost; w += loc.p[g]; }); if (w) opts.push({ kind: 'look', pipe: can[0], close: [], open: [], covers: [can[0]], cost: cost / w, people: 0, ready: s.t + t }); }
    return opts.sort((a, b) => a.cost - b.cost);
  }
  score(s, loc, can, o) { let cost = 0, w = 0, miss = 0, first; for (const g of can) { const f = this.forecast(s, o.close, o.open, loc.guess(g)); first ??= f; cost += loc.p[g] * f.cost; miss += f.missed ? loc.p[g] : 0; w += loc.p[g]; } const off = this.net.nodes.reduce((a, n, i) => a + (first.share[i] < .5 ? n.people : 0), 0); return { ...o, cost: cost / w, miss: miss / w, ready: first.t1, jobs: first.jobs, people: off }; }
  /** The break is dry. Which closed valves can open again so that the others get heat from the other side? */
  link(s, loc) {
    const all = this.likely(loc, .985, 8), can = all.slice(0, 3), none = this.score(s, loc, can, { kind: 'link', close: [], open: [] }), fence = new Set(); for (const g of all) for (const v of cutAround(this.net, g, s.shut, s.stuck).close || []) fence.add(v);
    const shut = [...fence], after = (close, open) => { const t = new Set([...s.shut, ...close]); open.forEach(x => t.delete(x)); return t; }, dry = (close, open) => { const t = after(close, open); return !all.some(g => fed(this.net, t, g)); }, links = [...s.shut].filter(v => !s.stuck.has(v) && dry(shut, [v]));
    let best = none; const better = (open, than, by) => { if (!dry(shut, open)) return than; const o = this.score(s, loc, can, { kind: 'link', close: shut, open }); return o.cost < than.cost * by ? o : than; };
    for (let k = 0; k < 6; k++) { let next = best; for (const v of links) if (!best.open.includes(v)) next = better([...best.open, v], next, next === best ? .97 : 1); if (next === best) break; best = next; }
    for (let k = 0; k < 2 && best.open.length; k++) { let next = best; for (const x of best.open) { const rest = best.open.filter(y => y !== x); if (rest.length) next = better(rest, next, .995); for (const v of links) if (!best.open.includes(v)) next = better([...rest, v], next, .995); } if (next === best) break; best = next; }
    // one link alone may bring too little to matter, so also start from all links together and take away what does not help
    const together = []; for (const v of links) if (dry(shut, [...together, v])) together.push(v); let many = together.length > 1 ? better(together, { ...none, cost: Infinity }, 1) : none; if (many.open.length > 1) { for (let k = 0; k < 8 && many.open.length > 1; k++) { let next = many; for (const x of many.open) next = better(many.open.filter(y => y !== x), next, next === many ? 1.002 : 1); if (next === many) break; many = next; } if (many.cost < best.cost && many.cost < none.cost * .97 - 5) best = many; }
    if (!best.open.length) return { ...none, before: none.people, was: none.cost };
    const need = shut.filter((v, i) => !dry(shut.filter(x => x !== v), best.open)), o = dry(need, best.open) ? this.score(s, loc, can, { kind: 'link', close: need, open: best.open }) : best; return { ...o, before: none.people, was: none.cost };
  }
}
/** Drop valves that are not needed once the others are shut. */
export function trim(net, shut, set, pipes) { const keep = [...set]; for (const v of [...set]) { const t = new Set([...shut, ...keep.filter(x => x !== v)]); if (pipes.every(p => !fed(net, t, p))) keep.splice(keep.indexOf(v), 1); } return keep; }
/** Can water from the plant reach the middle of this pipe? */
export function fed(net, shut, pipe) { const on = new Set([0]), st = [0]; let hit = false; while (st.length) { const n = st.pop(); net.pipes.forEach((p, i) => { for (const [e, f] of [['a', 'b'], ['b', 'a']]) if (p[e] === n && !shut.has(`${i}:${e}`)) { if (i === pipe) { hit = true; } if (!shut.has(`${i}:${f}`) && !on.has(p[f])) { on.add(p[f]); st.push(p[f]); } } }); } return hit; }
