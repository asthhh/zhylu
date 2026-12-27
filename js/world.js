// The accident itself. Agents never read the hidden part (this.secret): they see readings, messages and what crews tell them.
import { rng } from './rng.js'; import { flows, PUMP } from './hydraulics.js';
export const WARM = 20.5, COLD = 16, MAKEUP = 90, TANK = 420, STEP = 5; // °C, °C, t/h of top-up water, t in the tank, minutes
export const travel = (net, a, b) => 4 + Math.hypot(net.nodes[a].x - net.nodes[b].x, net.nodes[a].y - net.nodes[b].y) * 2.2 / 140;
export const repairHours = d => 5 + 14 * d; // the wider the pipe, the longer the dig and the weld
const SAY = {
  cold: ['батареи ледяные, {a}', '{a} жылу жоқ, балалар тоңып отыр', 'No heat at {a} since tonight', 'у нас {a}, отопления нет совсем', 'холодно дома!! {a}, что происходит', '{a} үйде батарея суық', 'radiators went cold, {a}', '{a}: 14 градусов в квартире, дети в куртках', 'когда дадут тепло? {a}'],
  steam: ['возле {a} из-под земли идёт пар и вода', '{a} жанында жолдан ыстық су ағып жатыр', 'steam coming out of the road near {a}', 'кипяток течёт по улице у дома {a}', '{a} маңында бу шығып жатыр, жол шұңқыр болды', 'the asphalt sank by {a}, hot water everywhere'],
  other: ['{a}, в подъезде не горит свет', '{a} лифт істемейді', 'What are the new tariffs? {a}', '{a}, шумят соседи сверху'] };
export class World {
  constructor(town, seed, o = {}) {
    const R = this.R = rng(seed * 7919 + 13), net = town.net; this.town = town; this.t = 0;
    // the drawing in the control room is never quite right: old pipes are rougher than drawn and homes take more or less water
    const u = o.wrongMap ?? 1; this.net = { nodes: net.nodes.map(n => ({ ...n, demand: n.demand * (1 + u * .3 * (R() - .5)) })), pipes: net.pipes.map(p => ({ ...p, r: p.r * Math.exp(u * .3 * R.gauss()) })) }; this.usual = flows(this.net, town.shut); this.out = o.out ?? -18 - R.int(0, 17); this.shut = new Set(town.shut); this.tank = TANK; this.plant = true; this.log = [];
    const can = net.pipes.map((p, i) => i).filter(i => !net.pipes[i].tie), w = can.map(i => net.pipes[i].len * (net.pipes[i].main ? 1.4 : 1)), pick = () => { let x = R() * w.reduce((a, b) => a + b, 0), k = 0; while ((x -= w[k]) > 0) k++; return can[k]; };
    const pipe = o.pipe ?? pick(), stuck = new Set(); net.pipes.forEach((p, i) => { for (const e of ['a', 'b']) if (p['v' + e] && !p.motor && R() < (o.stuck ?? .12)) stuck.add(i + ':' + e); });
    const broken = R() < (o.liar ?? .35) ? R.pick(town.sensors) : -1; this.secret = { pipe, size: o.size ?? 14 + R() * 40, stuck, broken, wrong: R.gauss() * 7, repaired: false };
    this.temp = net.nodes.map((n, i) => i ? WARM - .5 + R() : 0); this.crews = [0, 1, 2].map(i => ({ id: i + 1, at: [0, 12, 30][i], free: 0 })); this.messages = []; this.coldHours = 0; this.deepCold = 0; this.jobs = []; this.stops = []; this.dirty = true; this.water = 0; this.asked = new Set(); this.curve = []; this.solve();
  }
  leaks() { return this.secret.repaired ? [] : [{ pipe: this.secret.pipe, size: this.secret.size }]; }
  solve() { this.f = flows(this.net, this.shut, this.leaks(), this.plant ? PUMP : 0); this.dirty = false; }
  /** Yesterday's readings, before the break. */
  history() { const h = {}; for (const i of this.town.sensors) h[i] = this.usual.H[i] + this.R.gauss() * .2; return { heads: h, mains: this.usual.Q.length ? this.net.pipes.map((p, i) => i).filter(i => this.net.pipes[i].a === 0).map(i => this.usual.Q[i]) : [] }; }
  /** What the control room sees: heads at gauges (m) and the flow in the two mains (t/h). One gauge may be lying. */
  readings() { const R = this.R, s = this.secret, heads = {}; for (const i of this.town.sensors) heads[i] = i === s.broken ? this.usual.H[i] + s.wrong : this.f.H[i] * (this.f.on[i] ? 1 : 0) + R.gauss() * .4; const m = this.net.pipes.map((p, i) => i).filter(i => this.net.pipes[i].a === 0); return { t: this.t, heads, mains: m.map(i => Math.max(0, this.f.Q[i] * (1 + R.gauss() * .015))), topUp: Math.max(0, this.plant ? this.f.leak * (1 + R.gauss() * .03) + R.gauss() : 0), tank: this.tank, plant: this.plant, shut: new Set(this.shut) }; }
  /** Send a crew. job: { kind: 'valve', valve: '12:a', to: 'shut'|'open' } or { kind: 'look', pipe } or { kind: 'repair', pipe }. Returns when it will be done. */
  send(crew, job) { const c = this.crews[crew - 1], n = this.where(job), p = job.kind === 'valve' ? this.net.pipes[+job.valve.split(':')[0]] : null, remote = p?.motor; const start = Math.max(this.t, c.free), done = remote ? this.t + 2 : start + travel(this.net, c.at, n) + (job.kind === 'look' ? 8 : job.kind === 'repair' ? repairHours(this.net.pipes[job.pipe].d) * 60 : 12); if (!remote) { c.free = done; c.from = c.at; c.at = n; c.start = start; } const j = { ...job, crew: remote ? 0 : crew, done }; this.jobs.push(j); return j; }
  where(job) { if (job.kind !== 'valve') return this.net.pipes[job.pipe].b; const [i, e] = job.valve.split(':'); return this.net.pipes[i][e]; }
  /** Move the clock and return what crews reported. */
  advance(minutes) {
    const end = this.t + minutes, news = [];
    while (this.t < end - 1e-9) {
      const next = Math.min(end, this.t + STEP, ...this.jobs.map(j => Math.max(j.done, this.t))), dt = (next - this.t) / 60;
      this.tank = Math.min(TANK, this.tank + (MAKEUP - (this.plant ? this.f.leak : 0)) * dt); this.water += this.plant ? this.f.leak * dt : 0;
      this.net.nodes.forEach((n, i) => { if (!i) return; const eq = this.out + this.f.share[i] * (WARM - this.out); this.temp[i] += (eq - this.temp[i]) * dt / n.tau; if (this.temp[i] < COLD) this.coldHours += n.people * dt; if (this.temp[i] < COLD && n.kind === 'hospital') this.hospital = (this.hospital || 0) + dt; if (this.temp[i] < 8) this.deepCold += n.people * dt; });
      this.t = next; if (this.plant && this.tank <= 0) { this.plant = false; this.stopped = this.t; this.stops.push(this.t); this.dirty = true; news.push({ kind: 'plant', on: false }); } if (!this.plant && this.tank >= 120 && this.t - this.stopped > 90) { this.plant = true; this.dirty = true; news.push({ kind: 'plant', on: true }); }
      for (const j of this.jobs.filter(j => j.done <= this.t + 1e-9)) { this.jobs.splice(this.jobs.indexOf(j), 1); news.push(this.finish(j)); }
      if (this.dirty) this.solve(); this.talk(dt); this.curve.push([this.t, this.coldHours]);
    } return news;
  }
  finish(j) { if (j.kind === 'look') { const hit = j.pipe === this.secret.pipe && !this.secret.repaired && this.R() < .93; return { ...j, kind: 'looked', found: hit }; } if (j.kind === 'repair') { if (j.pipe !== this.secret.pipe || !this.dry()) return { ...j, kind: 'repaired', ok: false }; this.secret.repaired = true; this.dirty = true; return { ...j, kind: 'repaired', ok: true }; } if (this.secret.stuck.has(j.valve)) return { ...j, kind: 'valve', ok: false }; this.shut[j.to === 'shut' ? 'add' : 'delete'](j.valve); this.dirty = true; return { ...j, kind: 'valve', ok: true }; }
  /** The break is dry and the crew digs: true once no water reaches it. */
  dry() { return this.f.leak < .5; }
  talk(dt) { const R = this.R, say = (k, i) => this.messages.push({ t: this.t, text: this.fill(R.pick(SAY[k]), i), truth: { kind: k, node: i } }); this.net.nodes.forEach((n, i) => { if (!i || !n.people) return; if (this.f.share[i] < .6 && R() < n.people / 900 * dt * 1.6) say('cold', i); if (R() < dt * .012) say(R() < .5 ? 'cold' : 'other', i); }); if (this.f.leak > 1) { const p = this.net.pipes[this.secret.pipe]; if (R() < dt * 1.1) say('steam', R() < .8 || !p.a ? p.b : p.a); } }
fill(text, i) { const [s, k] = this.net.nodes[i].name.split(' '); return text.replace('{a}', `${/[а-яәғқңөұүһі]/i.test(text) ? RU[s] : s} ${k}`); }
}
export const RU = { Abay: 'Абая', Satpayev: 'Сатпаева', Gagarin: 'Гагарина', Auezov: 'Ауэзова', Kunayev: 'Кунаева' };
