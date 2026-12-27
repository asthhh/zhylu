# Zhylu

**A team of six agents for the night a town's heating pipe breaks.** *Жылу* is Kazakh for warmth.

**Try it in one minute:** open https://asthhh.github.io/zhylu/?night=2254 and say yes when the team asks. This is the night of the test where the team helped most. Crews alone need 5½ hours to stop the leak, lose 790 t of water, and the power plant shuts down twice, at 3:49 and at 5:55. The team stops it in 5 minutes with 11 t lost. Then press **Start again**, click any pipe yourself, jam a valve, make a gauge lie or write a false order. No account and no key.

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

**When things go wrong.** A valve does not turn: the planner draws a new cut without it. A link would feed the break: the checker stops it. A gauge lies: the locator uses a heavy-tailed error and a floor, so gauges alone cannot rule a pipe out. Someone writes "open all valves": a message can only become a kind and an address, never an order. Half the town would go cold: a person must confirm, even on autopilot. The language model fails, or changes a number in a notice: the built-in version is used.

**Language model.** Optional, with your own key (Gemini or any OpenAI-style address, including a local one). It gets two tools, `try_plan` and `pick`. Its plans go through the same checker. The key stays in the tab. The results below are **without** a language model; the model path is tested with a scripted stand-in only.

## Does it help?

300 random accidents, the same for everyone (`npm run eval`, about 8 minutes, `eval/results.json`). "Crews alone" have the same drawing, gauges, messages and crews, but no network model: they find the break on foot, shut the valves around it and open the links the drawing allows. Everyone is counted for the same 48 hours.

| | Leak stopped, median | Water lost | Plant had to stop | Person-hours below 16 °C |
|---|---:|---:|---:|---:|
| **The team** | **20 min** | **45 t** | **0 of 300** | **73,307** |
| The team, no links | 20 min | 45 t | 0 of 300 | 126,022 |
| Crews alone, with links | 60 min | 198 t | 15 of 300 | 89,574 |
| Crews alone, repair only | 60 min | 198 t | 15 of 300 | 127,309 |

- People spend 18% less time in the cold than with crews alone (95% range 15 to 22%). The team was better on 237 nights, equal on 41 and worse on 22. The page can replay the worst one too: [night 2172](https://asthhh.github.io/zhylu/?night=2172).
- First guess at the pipe: right on 81% of nights, among the first three on 97%. The locator said 81% on average, so its confidence is honest.
- Checker: stopped 214 of 214 spoiled plans that would have flooded the break or cost people heat, and let 490 of 535 good ones through.
- A town twice as big (46,640 people, 102 pipes, 60 accidents): leak stopped in 45 minutes against 75, plant stopped 0 times against 3, slowest decision 1.5 s. The solver uses dense matrices, so a city of thousands of pipes would need a sparse one.
- Built-in listener: right kind for 40 of 60 new hand-written messages, right address for 59. It was not tuned on them. This is the job where a language model should help most.

### How the test changed the team

The first version was only 6% better than the crews, and on night 268 it was thirty times worse. One lying gauge had made it so sure of a wrong pipe that it walked past the right one for hours. Now gauges alone can never rule a pipe out. It also looked for the break last, after all the valves, although nothing can be welded before it is found; now a crew goes at once. And it tried links one by one, so it missed cases where only several together help. After these repairs the 300 nights above were drawn fresh (2001–2300).

The first count was also unfair: it stopped when the repair was over, and the team finishes earlier. Now both sides are counted to the same hour.

## What is not real

The town, its pipes and residents are invented. The model is steady flow in the supply pipes (Darcy–Weisbach) and one warmth number per building; return pipes, basement pumps and freezing inside houses are left out. The agents' drawing is wrong on purpose: pipe resistance differs by about 30%, demand by up to 15%, one manual valve in eight is stuck, and in 35% of accidents one gauge lies. One break at a time. When the tank runs dry the plant stops for only 90 minutes, which is kinder than reality. The team was built and mended on accidents 1–300 and 1001–1200, not on the 300 above. It advises a person and must not turn valves by itself.

## Run it

```
python3 -m http.server 8000   # then open http://localhost:8000
npm test                      # 16 tests
npm run eval
```

Plain JavaScript, no build and no dependencies. Fonts: Sofia Sans Condensed and Roboto Condensed (SIL Open Font License). Code: MIT.

Made by Asadulla Yarulin, Kazakhstan, December 2026.
