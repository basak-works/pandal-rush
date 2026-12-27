# 🪔 Pandal Rush — Durga Puja Night

A complete, original, playable **festival browser game** built for the
**Coding in Christmas — Festival-Based Game Development Challenge**
(Unstop Igniters Club, SRM University-AP), Round 2, 27 December 2026.

**▶ Play it live:** https://basak-works.github.io/pandal-rush/
*(If the link is still deploying, open `index.html` locally — no build step, no dependencies.)*

![Gameplay](screenshots/gameplay.png)
![Title screen](screenshots/title.png)

## 🎉 Festival theme — Durga Puja, Kolkata

Durga Puja is West Bengal's grandest festival: five nights of glowing
*pandals* (temporary temples), street food, new clothes, dhak drums and
joyful crowds hopping from pandal to pandal. You play the **dhunuchi
keeper**, carrying the sacred smoking incense burner. Across the five
nights — **Shashthi → Saptami → Ashtami → Navami → Dashami** — you gather
sacred light, sweets and marigolds while dodging crowd surges, keeping the
flame alive until the farewell dawn of Dashami: *"Asche bochor abar hobe"*
(she will return next year). Each stage opens with a real festival fact.

## 🎮 How to play

| Action | Keyboard | Touch / Mouse |
|---|---|---|
| Move | `WASD` / Arrow keys | Drag on the game |
| Pause | `P` | Pause button |
| Mute | `M` | Sound button |
| Start / next stage | `Enter` / `Space` | Buttons |

- **Collect** 🪔 lamps (50 pts), 🍮 sweets (30) and 🌼 marigolds (20) to
  reach each night's goal.
- **Dhak-beat combo:** collect exactly on the drum beat (watch the beat bar
  at the bottom) to raise your multiplier up to **×8**. Missing the rhythm
  lets the combo fade.
- **Dodge the crowd:** bumping into a reveller costs a heart (you have 3,
  +1 restored each new night) and resets your combo.
- **Power-ups:** 🛡 Shield blocks one surge · 🧲 Magnet pulls offerings to
  you · ⏳ Slow-time calms the street.
- **Rain** falls on Ashtami/Navami nights, and the **Dashami crowd wave**
  is the final boss-like surge — 8 revellers at full speed.
- Win by completing all five nights; lose if your hearts run out.

## ✨ Features & mechanics

- 5 hand-tuned stages with rising crowd count, speed, rain and goals
- Rhythm mechanic synced to a synthesized **dhak drum** (WebAudio, no audio files)
- Combo multiplier, score, hearts, stage goals, pause, mute, restart
- Power-ups (shield / magnet / slow-time), particles, dhunuchi smoke trail,
  screen shake, floating score text, invulnerability blink
- Fully **code-drawn art** on HTML5 Canvas — pandal, string lights,
  marigold garlands, food stalls, moon, crowd characters. Zero image assets
- **Synthesized sound** — dhak beats, pentatonic collect chimes, hit thuds
- Responsive 16:9 stage, keyboard + touch + mouse, works on phones
- Festival facts between stages; title, stage, pause, win and game-over screens
- `?demo=1` autopilot mode (used for automated play-testing & screenshots)

## 🛠 Tech stack

- **HTML5 Canvas** + vanilla **JavaScript** (no frameworks, no build step)
- **CSS3** for layout/HUD/screens
- **WebAudio API** for all sound synthesis
- Hosted on **GitHub Pages**

## 🏗 Architecture / project structure

```
pandal-rush/
├── index.html          # page shell, HUD, title/stage/end screens
├── style.css           # layout, HUD pills, screens, buttons
├── game.js             # entire game engine (see below)
├── screenshots/        # title + gameplay captures
├── README.md
└── LICENSE             # MIT
```

`game.js` is organised in clear sections: stage/item data → WebAudio synth
(dhak/chime/thud) → setup & spawning → fixed-clamp update loop (movement
physics, beat tracking, collisions, power-ups, particles) → code-drawn
rendering → keyboard/pointer input. A read-only `window.__pandalRush` hook
exposes state for automated tests.

## 🚀 Install / setup / run

No installation needed.

```bash
git clone https://github.com/basak-works/pandal-rush.git
cd pandal-rush
# open index.html in any modern browser, or serve it:
python3 -m http.server 8000   # then visit http://localhost:8000
```

## ✅ Testing

- `node --check game.js` — syntax verified
- Headless Chrome play-test (CDP + `?demo=1` autopilot, 24 s): reached
  Navami, score 6010, hearts lost to crowd collisions, **zero console errors**
- Title/gameplay screenshots captured headlessly at 1100×780

## 🙏 Credits

- **Design, code, art & sound:** Rajesh Basak (solo entry)
- Built from scratch during the Round 2 window (27 Dec 2026, after the
  08:00 IST theme announcement), as required by the challenge rules
- AI assistance was used for coding support, as explicitly allowed by the
  organiser ("templates/assets/AI tools/internet allowed"); the game concept,
  festival theme and all in-game art/sound are original — no copyrighted
  assets, music or code libraries are included
- Emoji glyphs are rendered by the player's operating system

## 📄 License

MIT — see [LICENSE](LICENSE).
