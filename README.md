# Zhylu

**A team of six agents for the night a town's heating pipe breaks.** *Жылу* is Kazakh for warmth.

**Try it in one minute:** open https://asthhh.github.io/zhylu/, click any pipe on the map, and say yes or no when the team asks. No account and no key.

![The team asks before a valve turns](docs/1-ask.jpg)

## Why

On 27 November 2022 damaged heating pipes in Ekibastuz, Kazakhstan, let so much water out that [pressure fell and the boilers of the town's power plant stopped](https://www.gov.kz/memleket/entities/energo/press/news/details/466771?lang=ru), in deep frost. One broken street became a cold town. The first hour decides which of the two it is: where is the break, which valves cut it off, who loses heat, and who can get it from the other side?

## The team

```mermaid
flowchart LR
  G[Gauges, flow, tank] --> B
  R[Residents' messages RU KK EN] --> L[Listener] --> B
  B[(Shared board)] <--> O[Locator<br>which pipe?]
  B <--> P[Planner<br>plays every plan forward]
  P --> C{Checker<br>looks for a reason to refuse}
  C -- refused, with the reason --> B
  C -- allowed --> H{Person on duty}
  H -- yes --> D[Dispatcher<br>crews and remote valves]
  D -- stuck valve, nothing here, done --> B
  B --> A[Announcer<br>notices in 3 languages]
  M[Optional language model] -. reads .-> L
  M -. leads: try_plan, pick .-> P
  M -. rewrites .-> A
```

| Agent | What it does | File |
|---|---|---|
| Listener | turns a message into *steam / cold home / other* and an address | `js/agents/listener.js` |
| Locator | for each pipe asks the network model what every gauge would read if the break were there; keeps a probability for each pipe and updates it with steam reports and what crews see | `js/agents/locator.js` |
| Planner | scores "shut now", "shut wider" and "look first" by the cold they cause; later finds links that bring heat from the other main | `js/agents/planner.js` |
| Checker | has its own rules and its own water calculation; refuses plans and says why | `js/agents/checker.js` |
| Dispatcher | sends three crews, handles stuck valves, digs only when the pipe is found and dry | `js/team.js` |
| Announcer | tells each building what happened, when heat returns and how cold it may get | `js/agents/announcer.js` |

**State.** Agents never call each other. They read one board and post to it, so every decision can be read back.

**When things go wrong.** A valve does not turn: the planner draws a new cut without it. A link would feed the break: the checker stops it. A gauge lies: the locator uses a heavy-tailed error, so one gauge cannot decide. Half the town would go cold: a person must confirm, even on autopilot. The language model fails, or changes a number in a notice: the built-in version is used.

**Language model.** Optional, with your own key (Gemini or any OpenAI-style address, including a local one). It gets two tools, `try_plan` and `pick`. Its plans go through the same checker. The key stays in the tab. The results below are **without** a language model; the model path is tested with a scripted stand-in only.

## Does it help?

300 random accidents, the same for everyone (`npm run eval`, about 4 minutes, `eval/results.json`). "Crews alone" have the same drawing, gauges, messages and crews, but no network model: they find the break on foot, shut the valves around it and open the links the drawing allows.

| | Leak stopped, median | Water lost | Plant had to stop | Hours below 16 °C, all residents |
|---|---:|---:|---:|---:|
| **The team** | **20 min** | **44 t** | **0 of 300** | **13,445** |
| The team, no links | 20 min | 44 t | 0 of 300 | 18,227 |
| Crews alone, with links | 60 min | 193 t | 15 of 300 | 14,292 |
| Crews alone, repair only | 60 min | 193 t | 15 of 300 | 18,746 |

- The large gain is speed: the leak ends before the tank is empty.
- The gain in warm hours over skilled crews is small: 6%, 95% range 0 to 11%. The team was better on 159 nights, equal on 50 and worse on 91. Most of the cold comes from the hours of welding, which no planner shortens.
- First guess at the pipe: right on 78% of nights, among the first three on 97%. The locator said 82% on average, so its confidence is honest.
- Checker: stopped 232 of 232 spoiled plans that would have flooded the break or cost people heat, and let 426 of 476 good ones through.
- Built-in listener: right kind for 40 of 60 new hand-written messages, right address for 59. It was not tuned on them. This is the job where a language model should help most.

## What is not real

The town, its pipes and residents are invented. The model is steady flow in the supply pipes (Darcy–Weisbach) and one warmth number per building; return pipes, basement pumps and freezing inside houses are left out. The agents' drawing is wrong on purpose: pipe resistance differs by about 30%, demand by up to 15%, one manual valve in eight is stuck, and in 35% of accidents one gauge lies. One break at a time. When the tank runs dry the plant stops for only 90 minutes, which is kinder than reality. Settings were chosen on accidents 1001–1200, not on the 300 above. It advises a person and must not turn valves by itself.

## Run it

```
python3 -m http.server 8000   # then open http://localhost:8000
npm test                      # 16 tests
npm run eval
```

Plain JavaScript, no build and no dependencies. Fonts: Sofia Sans Condensed and Roboto Condensed (SIL Open Font License). Code: MIT.

Made by Asadulla Yarulin, Kazakhstan, December 2026.
