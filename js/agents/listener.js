// Reads what residents write, in Russian, Kazakh or English, and turns it into { kind, node }. Works offline by word stems; a language model can do the same job.
import { RU } from '../world.js';
const STREET = { Abay: /aba[yi]|аба[яйеюи]/i, Satpayev: /satpa|s[aä]tba|сатпа|с[әа]тба/i, Gagarin: /gagar|гагар/i, Auezov: /auez|ауэз|ау[еә]з|әуез/i, Kunayev: /kuna|q[ou]na|кунае|[қк]она/i };
const STEAM = /пар[^аеёиоуыэюя]|пар$|кипят|горяч\w* вод|вода.{0,12}(из|по|на) |провал|яма|бу шы|ыстық су|жол\S* .{0,14}(ойыл|шұңқыр)|steam|hot water|boiling|sank|sinkhole|geyser|фонтан|буланып|хлещет|затоп|қайна/i;
const COLD = /холод|ледян|мерз|мёрз|замерз|отоплен|тепл|градус|остыл|еле т[её]пл|батаре|жылу|суық|тоң|жылымай|no heat|cold|freez|radiator|heating|degrees|chilly/i;
const NOT = /тариф|счет|счёт|оплат|квитанц|tariff|bill|төлем|свет|лифт|сосед|көрші|жарық|light|lift|elevator|neighbou?r|парков|спасибо|рахмет|thank/i;
export function listen(text, net) {
  let node = null; for (const s in STREET) if (STREET[s].test(text)) { const n = [...text.replace(STREET[s], '#').matchAll(/(?:^|[^\d])(\d{1,2})(?![\d°])/g)].map(m => +m[1]), at = text.search(STREET[s]), after = text.slice(at).match(/\d{1,2}/); const want = after ? +after[0] : n[0]; if (want !== undefined) { let best = 1e9; net.nodes.forEach((x, i) => { if (i && x.name.startsWith(s)) { const d = Math.abs(+x.name.split(' ')[1] - want); if (d < best) { best = d; node = i; } } }); if (best > 4) node = null; } break; }
  const kind = STEAM.test(text) ? 'steam' : NOT.test(text) ? 'other' : COLD.test(text) ? 'cold' : 'other'; return { kind, node, by: 'rules' };
}
export const streets = Object.entries(RU).map(([a, b]) => `${a} (${b})`);
