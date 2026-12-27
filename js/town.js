// A made-up town with the parts that matter: one plant, two mains, streets, cross links that are normally shut, homes, a hospital.
import { rng } from './rng.js'; import { flows } from './hydraulics.js';
export const STREETS = ['Abay', 'Satpayev', 'Gagarin', 'Auezov', 'Kunayev'];
/** W: how many buildings long each street is. 8 is the town on the page; 16 and 24 are used to see how the team scales. */
export function makeTown(seed = 3, W = 8) {
  const R = rng(seed), HT = 5, nodes = [{ x: 40, y: 330, kind: 'plant', name: 'Plant', demand: 0, people: 0 }], at = (i, j) => 1 + j * W + i;
  for (let j = 0; j < HT; j++) for (let i = 0; i < W; i++) { const kind = j === 1 && i === 5 ? 'hospital' : (j === 3 && i === 2) || (j === 0 && i === 3) ? 'kindergarten' : j === 2 && i % 8 === 6 ? 'school' : 'homes', people = kind === 'homes' ? 20 * R.int(12, 46) : kind === 'hospital' ? 420 : kind === 'school' ? 0 : 160; nodes.push({ x: 150 + i * 112 + (R() - .5) * 26, y: 78 + j * 128 + (R() - .5) * 26, kind, people, demand: kind === 'homes' ? people * .034 : kind === 'hospital' ? 34 : 15, tau: 38 + R() * 26 }); }
  nodes.forEach((n, i) => { if (i) { const c = (i - 1) % W, r = Math.floor((i - 1) / W); n.name = `${STREETS[r]} ${2 + c * 6}`; } });
  const pipes = [], add = (a, b, o = {}) => { const p = { a, b, len: Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y) * 2.2, va: false, vb: false, motor: false, tie: false, main: false, ...o }; pipes.push(p); return pipes.length - 1; };
  add(0, at(0, 1), { main: true, va: true, vb: true, motor: true }); add(0, at(0, 3), { main: true, va: true, vb: true, motor: true });
  for (const j of [1, 3]) for (let i = 0; i < W - 1; i++) add(at(i, j), at(i + 1, j), { main: true, va: i % 2 === 0, vb: false, motor: i % 8 === 2 || i % 8 === 4 });
  for (let i = 0; i < W; i++) { add(at(i, 1), at(i, 0), { va: true, vb: false }); add(at(i, 3), at(i, 4), { va: true, vb: false }); if (i % 2) add(at(i, 1), at(i, 2), { va: true, vb: R() < .5 }); else add(at(i, 3), at(i, 2), { va: true, vb: R() < .5 }); }
  for (let i = 0; i < W - 1; i++) if (i % 2 === 0 || i % 8 === 5) add(at(i, 2), at(i + 1, 2), { tie: true, va: true, vb: true }); // links between the two mains, normally shut
  for (const j of [0, 4]) for (let i = 0; i < W - 1; i++) if ([1, 4, 6].includes(i % 8)) add(at(i, j), at(i + 1, j), { tie: true, va: true, vb: true });
  const shut = new Set(); pipes.forEach((p, i) => { if (p.tie) shut.add(i + ':a'); });
  // pipe sizes follow from the flow each one carries on a normal day; links can carry a street
  const load = pipes.map(() => 0), kids = new Map(); pipes.forEach((p, i) => { if (!p.tie) kids.set(p.a, [...(kids.get(p.a) || []), i]); }); const sum = n => (nodes[n].demand || 0) + (kids.get(n) || []).reduce((s, i) => s + (load[i] = sum(pipes[i].b)), 0); sum(0);
  pipes.forEach((p, i) => { const q = p.tie ? 95 : load[i] * 1.15 + 12; p.d = Math.round(Math.max(.1, .0188 * Math.sqrt(q / 1.35)) * 100) / 100; p.r = 2.1e-10 * p.len / p.d ** 5; });
  const net = { nodes, pipes }, normal = flows(net, shut); return { net, shut, normal, sensors: nodes.map((n, i) => i).filter(i => { if (!i) return false; const j = Math.floor((i - 1) / W), c = (i - 1) % W % 8; return [2, 5, 8, 9, 12, 15, 18, 21, 22, 24, 25, 28, 32, 34, 36, 39].includes(1 + j * 8 + c); }), W, HT, people: nodes.reduce((s, n) => s + n.people, 0) };
}
/** Where can the water in a pipe go without passing a shut valve? Valves in stuck count as open. Gives the valves that cut it off. */
export function cutAround(net, pipe, shut, stuck = new Set()) {
  const close = new Set(), pipes = new Set([pipe]), nodes = new Set(), q = [], by = new Map(); net.pipes.forEach((p, i) => { for (const n of [p.a, p.b]) by.set(n, [...(by.get(n) || []), i]); });
  const end = (i, e) => { const k = `${i}:${e}`, p = net.pipes[i]; if (shut.has(k)) return true; if (p['v' + e] && !stuck.has(k)) { close.add(k); return true; } return false; };
  for (const e of ['a', 'b']) if (!end(pipe, e)) q.push(net.pipes[pipe][e]); while (q.length) { const n = q.pop(); if (nodes.has(n)) continue; nodes.add(n); if (n === 0) return { close: null, pipes, nodes }; for (const i of by.get(n)) { if (pipes.has(i)) continue; const near = net.pipes[i].a === n ? 'a' : 'b', far = near === 'a' ? 'b' : 'a'; if (end(i, near)) continue; pipes.add(i); if (!end(i, far)) q.push(net.pipes[i][far]); } }
  return { close, pipes, nodes };
}
