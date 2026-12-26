// Steady flow of hot water in the supply pipes. Heads in metres of water, flows in tonnes an hour.
// A pipe may have a valve at end a, at end b, at both, or none. A leak sits in the middle of a pipe, between its valves.
export const PUMP = 62, RETURN = 22, NEED = 9; // head at the plant, head of the return line, drop a building needs for full flow
const EPS = .02;

/** net: { nodes: [{ demand }], pipes: [{ a, b, r }] }. shut: Set of 'pipe:a' or 'pipe:b'. leaks: [{ pipe, size }]. pump: head at node 0 or 0 when stopped. */
export function flows(net, shut, leaks = [], pump = PUMP, warm = null) {
  const N = net.nodes.length, L = leaks.length, M = N + L, links = [], leakAt = new Map(leaks.map((l, i) => [l.pipe, N + i]));
  net.pipes.forEach((p, i) => { const a = !shut.has(i + ':a'), b = !shut.has(i + ':b'), k = leakAt.get(i); if (k === undefined) { if (a && b) links.push([p.a, p.b, p.r, i]); } else { if (a) links.push([p.a, k, p.r / 2, i]); if (b) links.push([k, p.b, p.r / 2, i]); } });
  // what is joined to the plant; the rest has no pressure
  const near = Array.from({ length: M }, () => []); for (const [a, b] of links) { near[a].push(b); near[b].push(a); } const on = new Uint8Array(M), st = [0]; on[0] = pump > 0 ? 1 : 0; if (on[0]) while (st.length) for (const n of near[st.pop()]) if (!on[n]) { on[n] = 1; st.push(n); }
  const idx = new Int32Array(M).fill(-1), list = []; for (let i = 1; i < M; i++) if (on[i]) { idx[i] = list.length; list.push(i); } const n = list.length, H = new Float64Array(M); if (on[0]) H[0] = pump; for (const i of list) H[i] = warm && i < N && warm[i] > 1 ? warm[i] : pump - 8;
  const take = (i, h) => { if (i >= N) { const s = leaks[i - N].size, x = Math.max(h, 0); return [s * Math.sqrt(x + EPS), s / (2 * Math.sqrt(x + EPS))]; } const d = net.nodes[i].demand, x = (h - RETURN) / NEED; if (x <= 0) return [0, 1e-6]; if (x >= 1) return [d, 1e-6]; return [d * Math.sqrt(x), d / (2 * NEED * Math.sqrt(Math.max(x, .01)))]; };
  const flow = (dh, r) => { const s = Math.sqrt(r * (Math.abs(dh) + EPS)); return [dh / s, (1 - .5 * Math.abs(dh) / (Math.abs(dh) + EPS)) / s]; };
  const L2 = links.filter(l => on[l[0]]), A = new Float64Array(n * n), f = new Float64Array(n);
  const resid = H => { f.fill(0); for (const [a, b, r] of L2) { const q = flow(H[a] - H[b], r)[0]; if (idx[a] >= 0) f[idx[a]] -= q; if (idx[b] >= 0) f[idx[b]] += q; } let s = 0; for (const i of list) { f[idx[i]] -= take(i, H[i])[0]; s += f[idx[i]] ** 2; } return s; };
  let e = resid(H);
  for (let it = 0; it < 80 && e > 1e-6; it++) {
    A.fill(0); for (const [a, b, r] of L2) { const g = flow(H[a] - H[b], r)[1], i = idx[a], j = idx[b]; if (i >= 0) A[i * n + i] += g; if (j >= 0) A[j * n + j] += g; if (i >= 0 && j >= 0) { A[i * n + j] -= g; A[j * n + i] -= g; } } for (const i of list) A[idx[i] * n + idx[i]] += take(i, H[i])[1];
    // the heads are the lowest point of a convex energy, so search along the step for where the slope turns
    const d = chol(A, f, n); let slope = 0; for (let i = 0; i < n; i++) slope += f[i] * d[i]; let lo = 0, hi = 0, t = 1, G, w;
    for (let k = 0; k < 24; k++) { G = H.slice(); for (const i of list) G[i] += t * d[idx[i]]; w = resid(G); let s = 0; for (let i = 0; i < n; i++) s += f[i] * d[i]; if (Math.abs(s) <= .3 * slope || w < 1e-6) break; if (s > 0) { lo = t; if (!hi) { if (t >= 4) break; t *= 2; continue; } } else hi = t; t = (lo + hi) / 2; }
    H.set(G); e = w; resid(H);
  }
  // flow of a pipe is read where it starts, so a pipe with a break shows what enters it
  const Q = new Float64Array(net.pipes.length), seen = new Uint8Array(net.pipes.length), lost = []; for (const [a, b, r, i] of L2) if (!seen[i]) { Q[i] = flow(H[a] - H[b], r)[0]; seen[i] = 1; } leaks.forEach((l, i) => lost.push(on[N + i] ? take(N + i, H[N + i])[0] : 0));
  const share = net.nodes.map((x, i) => !i ? 1 : !x.demand ? 1 : on[i] ? take(i, H[i])[0] / x.demand : 0); return { H: H.slice(0, N), Q, lost, leak: lost.reduce((a, b) => a + b, 0), share, on: on.slice(0, N), error: Math.sqrt(e) };
}
function chol(A, f, n) { // symmetric positive matrix
  const L = Float64Array.from(A), x = Float64Array.from(f);
  for (let j = 0; j < n; j++) { let s = L[j * n + j]; for (let k = 0; k < j; k++) s -= L[j * n + k] ** 2; s = Math.sqrt(Math.max(s, 1e-12)); L[j * n + j] = s; for (let i = j + 1; i < n; i++) { let v = L[i * n + j]; for (let k = 0; k < j; k++) v -= L[i * n + k] * L[j * n + k]; L[i * n + j] = v / s; } }
  for (let i = 0; i < n; i++) { let v = x[i]; for (let k = 0; k < i; k++) v -= L[i * n + k] * x[k]; x[i] = v / L[i * n + i]; } for (let i = n - 1; i >= 0; i--) { let v = x[i]; for (let k = i + 1; k < n; k++) v -= L[k * n + i] * x[k]; x[i] = v / L[i * n + i]; } return x;
}
